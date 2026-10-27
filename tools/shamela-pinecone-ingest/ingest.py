#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Shamela -> Pinecone embedding ingest (ADD / upsert, bukan query).

Membaca teks halaman dari shamela.db (Maktabah Syamilah), memecah jadi chunk,
meng-embed dengan Gemini (gemini-embedding-2, 1024 dim), lalu MENG- UPSERT ke
Pinecone. Progres disimpan di progress.sqlite sehingga aman dihentikan (Ctrl+C)
dan dilanjutkan lagi tanpa mengulang yang sudah selesai.

Contoh:
  # 1) Lihat perkiraan jumlah chunk/biaya (tanpa memanggil API apa pun)
  python3 ingest.py --estimate

  # 2) Uji embedding 3 halaman TANPA menulis ke Pinecone
  python3 ingest.py --max-pages 3 --no-upsert --namespace test_dry

  # 3) Ingest nyata (semua kitab) ke namespace 'shamela_full'
  python3 ingest.py --namespace shamela_full --concurrency 4 --rpm 60

  # 4) Hanya kitab tertentu (book_id Shamela), 5000 halaman pertama
  python3 ingest.py --books 71,23604 --max-pages 5000 --namespace shamela_full

  # 5) Lanjut setelah berhenti (default resume otomatis)
  python3 ingest.py --namespace shamela_full
"""

import argparse
import hashlib
import json
import os
import re
import sqlite3
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from typing import Dict, List, Optional, Tuple

try:
    import requests
except ImportError:  # pragma: no cover
    print("Butuh paket 'requests'. Jalankan: pip install --user requests", file=sys.stderr)
    raise SystemExit(2)

GEMINI_BATCH_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:batchEmbedContents"
EMBED_MODEL = "models/gemini-embedding-2"
DIM = 1024

WHITESPACE_RE = re.compile(r"[ \t\u00a0]+")
MULTINEWLINE_RE = re.compile(r"\n{3,}")


# --------------------------------------------------------------------------- #
# Sumber kredensial: ambil otomatis dari RAGEngine.php milik aplikasi chat.
# --------------------------------------------------------------------------- #
def keys_from_rag_engine(path: str) -> Tuple[List[str], str, str]:
    """Kembalikan (gemini_keys, pinecone_host, pinecone_key) dari RAGEngine.php."""
    src = open(path, encoding="utf-8", errors="replace").read()

    gem = []
    m = re.search(r"geminiApiKeys\s*=\s*\[(.*?)\];", src, re.S)
    if m:
        gem = re.findall(r"['\"]([^'\"]{20,})['\"]", m.group(1))

    host = ""
    m = re.search(r"pineconeHost\s*=\s*['\"]([^'\"]+)['\"]", src)
    if m:
        host = m.group(1)

    pkey = ""
    m = re.search(r"pineconeApiKey\s*=\s*['\"]([^'\"]+)['\"]", src)
    if m:
        pkey = m.group(1)

    return gem, host, pkey


# --------------------------------------------------------------------------- #
# Key pool dengan rotasi + cooldown (aman untuk multi-thread).
# --------------------------------------------------------------------------- #
class KeyPool:
    def __init__(self, keys: List[str]):
        if not keys:
            raise SystemExit("Tidak ada Gemini API key.")
        self.keys = [k.strip() for k in keys if k and k.strip()]
        self.cooldown_until = [0.0] * len(self.keys)
        self.disabled = set()
        self._i = 0
        self._lock = threading.Lock()

    def acquire(self) -> Tuple[int, str]:
        """Ambil key berikutnya yang tidak cooldown/disabled. Raise bila semua mati."""
        while True:
            now = time.time()
            with self._lock:
                if len(self.disabled) >= len(self.keys):
                    raise RuntimeError("Semua Gemini API key tidak valid/suspended.")
                n = len(self.keys)
                for _ in range(n):
                    i = self._i % n
                    self._i += 1
                    if i not in self.disabled and self.cooldown_until[i] <= now:
                        return i, self.keys[i]
                wait = min([self.cooldown_until[i] for i in range(n) if i not in self.disabled] or [now + 5])
            time.sleep(max(0.2, wait - now))

    def penalize(self, idx: int, seconds: float) -> None:
        with self._lock:
            self.cooldown_until[idx] = max(self.cooldown_until[idx], time.time() + seconds)

    def disable(self, idx: int, reason: str) -> None:
        with self._lock:
            if idx not in self.disabled:
                self.disabled.add(idx)
                k = self.keys[idx]
                print("  x key dinonaktifkan (%s): %s...%s" % (reason, k[:6], k[-4:]), file=sys.stderr)

    @property
    def active(self) -> int:
        return len(self.keys) - len(self.disabled)


# --------------------------------------------------------------------------- #
# Rate limiter sederhana (per proses).
# --------------------------------------------------------------------------- #
class RateLimiter:
    def __init__(self, rpm: int):
        self.interval = 60.0 / rpm if rpm > 0 else 0.0
        self._lock = threading.Lock()
        self._next = 0.0

    def wait(self) -> None:
        if self.interval <= 0:
            return
        with self._lock:
            now = time.time()
            if now < self._next:
                sleep = self._next - now
            else:
                sleep = 0.0
            self._next = max(now, self._next) + self.interval
        if sleep > 0:
            time.sleep(sleep)


# --------------------------------------------------------------------------- #
# Progress store (resume).
# --------------------------------------------------------------------------- #
class Progress:
    def __init__(self, path: str):
        self.db = sqlite3.connect(path, timeout=60, check_same_thread=False)
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.execute("CREATE TABLE IF NOT EXISTS done(page_id TEXT PRIMARY KEY, chunks INTEGER, ts REAL)")
        self.db.execute("CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT)")
        self.db.commit()
        self._lock = threading.Lock()

    def last_rowid(self) -> int:
        with self._lock:
            row = self.db.execute("SELECT v FROM meta WHERE k='last_rowid'").fetchone()
        return int(row[0]) if row else 0

    def set_last_rowid(self, rowid: int) -> None:
        with self._lock:
            self.db.execute("INSERT INTO meta(k,v) VALUES('last_rowid',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", (str(rowid),))
            self.db.commit()

    def is_done(self, page_id: str) -> bool:
        with self._lock:
            row = self.db.execute("SELECT 1 FROM done WHERE page_id=?", (page_id,)).fetchone()
        return row is not None

    def mark_done(self, page_id: str, chunks: int) -> None:
        with self._lock:
            self.db.execute("INSERT OR REPLACE INTO done(page_id, chunks, ts) VALUES(?,?,?)", (page_id, chunks, time.time()))
            self.db.commit()

    def count(self) -> int:
        with self._lock:
            return self.db.execute("SELECT count(*) FROM done").fetchone()[0]


# --------------------------------------------------------------------------- #
# Chunking.
# --------------------------------------------------------------------------- #
def normalize(text: str) -> str:
    text = text.replace("\r", "\n")
    text = WHITESPACE_RE.sub(" ", text)
    text = MULTINEWLINE_RE.sub("\n\n", text)
    return text.strip()


def chunk_text(text: str, size: int, overlap: int) -> List[str]:
    if len(text) <= size:
        return [text]
    step = max(1, size - overlap)
    chunks = []
    i = 0
    while i < len(text):
        piece = text[i:i + size].strip()
        if piece:
            chunks.append(piece)
        if i + size >= len(text):
            break
        i += step
    return chunks


# --------------------------------------------------------------------------- #
# Gemini embedding (batchEmbedContents).
# --------------------------------------------------------------------------- #
class GeminiUnavailable(RuntimeError):
    """Kuota habis / layanan Gemini tidak tersedia. Jalankan ulang nanti."""


class GeminiEmbedder:
    def __init__(self, pool: KeyPool, limiter: RateLimiter, batch: int, retries: int = 3, fake: bool = False):
        self.pool = pool
        self.limiter = limiter
        self.batch = batch
        self.retries = retries
        self.fake = fake
        self.stats = {"requests": 0, "items": 0, "errors": 0}

    def embed(self, texts: List[str]) -> List[Optional[List[float]]]:
        """Kembalikan list vektor sejajar dengan texts (None bila item gagal permanen).

        Melempar GeminiUnavailable bila kuota habis / gangguan sementara, supaya
        pemanggil berhenti tanpa menandai halaman selesai.
        """
        if self.fake:
            return [self._fake_vec(t) for t in texts]
        out: List[Optional[List[float]]] = [None] * len(texts)
        for start in range(0, len(texts), self.batch):
            part = texts[start:start + self.batch]
            vecs = self._embed_batch(part)
            for j, v in enumerate(vecs):
                out[start + j] = v
        return out

    @staticmethod
    def _fake_vec(text: str) -> List[float]:
        """Vektor palsu deterministik untuk uji alur tanpa memakai kuota."""
        h = hashlib.sha256(text.encode("utf-8")).digest()
        return [((h[i % len(h)] / 255.0) - 0.5) for i in range(DIM)]

    def _embed_batch(self, texts: List[str]) -> List[Optional[List[float]]]:
        body = {
            "requests": [
                {
                    "model": EMBED_MODEL,
                    "content": {"parts": [{"text": t}]},
                    "outputDimensionality": DIM,
                }
                for t in texts
            ]
        }
        last_err = ""
        attempts = 0
        while attempts < self.retries:
            try:
                idx, key = self.pool.acquire()
            except RuntimeError as e:
                raise SystemExit(str(e))
            self.limiter.wait()
            try:
                r = requests.post(
                    GEMINI_BATCH_URL,
                    headers={"Content-Type": "application/json", "x-goog-api-key": key},
                    data=json.dumps(body).encode("utf-8"),
                    timeout=120,
                )
            except Exception as e:  # network
                last_err = "%s: %s" % (type(e).__name__, e)
                self.pool.penalize(idx, 10)
                attempts += 1
                time.sleep(min(30, 2 ** attempts))
                continue

            self.stats["requests"] += 1
            if r.status_code == 200:
                data = r.json()
                emb = data.get("embeddings") or []
                res: List[Optional[List[float]]] = []
                for e in emb:
                    v = (e or {}).get("values")
                    res.append(v if v else None)
                if len(res) == len(texts):
                    self.stats["items"] += len(res)
                    return res
                last_err = "jumlah embeddings tidak cocok: %d vs %d" % (len(res), len(texts))
                attempts += 1
                time.sleep(2)
                continue

            if r.status_code in (401, 403):
                # key mati/suspended -> buang, coba key lain tanpa menghitung attempt
                self.pool.disable(idx, "HTTP %d" % r.status_code)
                last_err = "HTTP %d" % r.status_code
                continue

            if r.status_code == 429:
                body_txt = r.text or ""
                if "per day" in body_txt or "per_day" in body_txt or "PerDay" in body_txt:
                    self.stats["errors"] += 1
                    raise GeminiUnavailable("kuota harian Gemini habis (reset sekitar tengah malam PT)")
                last_err = "HTTP 429 (rate limit)"
                self.pool.penalize(idx, 60)
                attempts += 1
                if attempts < self.retries:
                    time.sleep(min(30, 2 ** attempts))
                continue

            if 500 <= r.status_code < 600:
                last_err = "HTTP %d" % r.status_code
                self.pool.penalize(idx, 20)
                attempts += 1
                time.sleep(min(30, 2 ** attempts))
                continue

            # 4xx lain: biasanya payload/item rusak -> jangan retry seluruh batch
            last_err = "HTTP %d: %s" % (r.status_code, r.text[:240])
            self.stats["errors"] += 1
            print("  ! embed ditolak (%d item): %s" % (len(texts), last_err), file=sys.stderr)
            return [None] * len(texts)

        # retry habis -> anggap layanan/kuota tidak tersedia, jangan tandai halaman selesai
        self.stats["errors"] += 1
        raise GeminiUnavailable("%s (setelah %d percobaan)" % (last_err, self.retries))


# --------------------------------------------------------------------------- #
# Pinecone upsert.
# --------------------------------------------------------------------------- #
class Pinecone:
    def __init__(self, host: str, key: str, namespace: str, batch: int, retries: int = 5):
        self.host = host.rstrip("/")
        self.key = key
        self.namespace = namespace
        self.batch = batch
        self.retries = retries
        self.stats = {"upserts": 0, "vectors": 0}

    def upsert(self, vectors: List[Dict]) -> int:
        ok = 0
        for start in range(0, len(vectors), self.batch):
            part = vectors[start:start + self.batch]
            if self._upsert_batch(part):
                ok += len(part)
                self.stats["upserts"] += 1
                self.stats["vectors"] += len(part)
        return ok

    def _upsert_batch(self, vectors: List[Dict]) -> bool:
        payload = {"vectors": vectors, "namespace": self.namespace}
        last = ""
        for attempt in range(self.retries):
            try:
                r = requests.post(
                    self.host + "/vectors/upsert",
                    headers={
                        "Api-Key": self.key,
                        "Content-Type": "application/json",
                        "X-Pinecone-Api-Version": "2025-10",
                    },
                    data=json.dumps(payload).encode("utf-8"),
                    timeout=120,
                )
                if r.status_code in (200, 201):
                    return True
                last = "HTTP %d: %s" % (r.status_code, r.text[:240])
                if 400 <= r.status_code < 500 and r.status_code != 429:
                    break
            except Exception as e:
                last = "%s: %s" % (type(e).__name__, e)
            time.sleep(min(60, 2 ** attempt))
        print("  ! upsert gagal: %s" % last, file=sys.stderr)
        return False


# --------------------------------------------------------------------------- #
# Utilitas.
# --------------------------------------------------------------------------- #
def human(n: float) -> str:
    for unit in ["", "K", "M", "B", "T"]:
        if abs(n) < 1000:
            return "%.1f%s" % (n, unit)
        n /= 1000.0
    return "%.1fP" % n


def eta(done: int, total: int, t0: float) -> str:
    if done <= 0:
        return "--:--"
    el = time.time() - t0
    remain = el / done * (total - done)
    return str(timedelta(seconds=int(remain)))


def estimate(db_path: str, books: Optional[List[int]], size: int, overlap: int) -> None:
    con = sqlite3.connect(db_path)
    where = "body IS NOT NULL AND length(body) > 0"
    args: List = []
    if books:
        where += " AND book IN (%s)" % ",".join("?" * len(books))
        args = list(books)
    n, total_chars, maxlen = con.execute(
        "SELECT count(*), coalesce(sum(length(body)),0), coalesce(max(length(body)),0) FROM page WHERE " + where,
        args,
    ).fetchone()
    con.close()
    # perkiraan chunk: halaman <= size -> 1, sisanya ceil((L-number)/(size-overlap))
    avg = total_chars / n if n else 0
    if avg <= size:
        approx_chunks = n
    else:
        approx_chunks = int(n * (1 + max(0, (avg - size)) / max(1, (size - overlap))))
    tokens = total_chars / 2.5            # estimasi kasar tokenizer Arab
    gb = approx_chunks * DIM * 4 / 1e9    # float32
    print("SKEMA: chunk_size=%d overlap=%d" % (size, overlap))
    print("Halaman berisi teks : %s" % human(n))
    print("Total karakter      : %s (rata-rata %d, terpanjang %d)" % (human(total_chars), int(avg), maxlen))
    print("Perkiraan chunk     : %s" % human(approx_chunks))
    print("Perkiraan token     : %s" % human(tokens))
    print("Estimasi biaya embed: ~$%.0f @ $0.15 / 1M token" % (tokens / 1e6 * 0.15))
    print("Ukuran vektor       : ~%.1f GB (1024 dim float32)" % gb)


# --------------------------------------------------------------------------- #
# Ingest utama.
# --------------------------------------------------------------------------- #
def check_keys(keys: List[str]) -> None:
    """Uji tiap Gemini key dengan 1 embed kecil; tampilkan status (key disamarkan)."""
    url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:embedContent"
    body = json.dumps({
        "model": EMBED_MODEL,
        "content": {"parts": [{"text": "اختبار"}]},
        "outputDimensionality": DIM,
    }).encode("utf-8")
    ok = 0
    for i, k in enumerate(keys):
        label = "%s...%s" % (k[:6], k[-4:])
        try:
            r = requests.post(url, headers={"Content-Type": "application/json", "x-goog-api-key": k}, data=body, timeout=30)
            if r.status_code == 200:
                v = ((r.json().get("embedding") or {}).get("values")) or []
                print("  [%d] %s  OK  dim=%d" % (i, label, len(v)))
                ok += 1
            else:
                msg = r.text
                m = re.search(r'"message":\s*"([^"]{0,110})', msg)
                print("  [%d] %s  GAGAL  HTTP %d  %s" % (i, label, r.status_code, m.group(1) if m else msg[:100]))
        except Exception as e:
            print("  [%d] %s  ERROR  %s" % (i, label, str(e)[:100]))
    print("Key aktif: %d / %d" % (ok, len(keys)))


def keys_from_file(path: str) -> List[str]:
    """Baca daftar key dari file teks: satu key per baris atau dipisah koma.

    Baris kosong dan baris berawalan '#' diabaikan.
    """
    keys: List[str] = []
    with open(path, encoding="utf-8", errors="replace") as fh:
        for line in fh:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            for part in line.split(","):
                part = part.strip()
                if part:
                    keys.append(part)
    return keys


def run(args: argparse.Namespace) -> None:
    gem_keys, host, pkey = [], "", ""
    if args.rag_engine and os.path.exists(args.rag_engine):
        gem_keys, host, pkey = keys_from_rag_engine(args.rag_engine)

    if args.gemini_keys_file and os.path.exists(args.gemini_keys_file):
        file_keys = keys_from_file(args.gemini_keys_file)
        if file_keys:
            gem_keys = file_keys
    if args.gemini_keys:
        gem_keys = [k for k in args.gemini_keys.split(",") if k.strip()]
    if args.pinecone_host:
        host = args.pinecone_host
    if args.pinecone_key:
        pkey = args.pinecone_key

    if not gem_keys:
        raise SystemExit("Tidak ada Gemini key (isi --gemini-keys-file, --gemini-keys, atau --rag-engine).")

    # buang duplikat, pertahankan urutan
    seen = set()
    gem_keys = [k for k in gem_keys if not (k in seen or seen.add(k))]

    if args.check_keys:
        check_keys(gem_keys)
        return

    pool = KeyPool(gem_keys)
    limiter = RateLimiter(args.rpm)
    embedder = GeminiEmbedder(pool, limiter, args.embed_batch, fake=args.fake_embed)

    books = [int(x) for x in args.books.split(",")] if args.books else None

    if args.estimate:
        estimate(args.db, books, args.chunk_size, args.chunk_overlap)
        return

    if not args.no_upsert and (not host or not pkey):
        raise SystemExit("Host/Key Pinecone tidak ditemukan. Isi --pinecone-host/--pinecone-key atau --rag-engine.")

    progress = Progress(args.progress or os.path.expanduser(
        "~/syntaf-data/rag-ingest/progress_%s.sqlite" % re.sub(r"[^A-Za-z0-9_.-]", "_", args.namespace)))
    pc = None if args.no_upsert else Pinecone(host, pkey, args.namespace, args.upsert_batch)

    con = sqlite3.connect(args.db, timeout=60)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA query_only=ON")

    where = "body IS NOT NULL AND length(body) >= ?"
    params: List = [args.min_chars]
    if books:
        where += " AND book IN (%s)" % ",".join("?" * len(books))
        params += books

    start_rowid = 0 if (args.restart or args.full_scan) else progress.last_rowid()
    print("Namespace: %s | mulai rowid: %d | resume: %s%s"
          % (args.namespace, start_rowid, not args.restart,
             " | full-scan" if args.full_scan else ""))
    if not args.no_upsert:
        print("PERINGATAN: ini menulis vektor ke Pinecone (namespace '%s')." % args.namespace)

    processed_pages = 0
    processed_chunks = 0
    upserted = 0
    skipped = 0
    failed_pages = 0
    t0 = time.time()
    last_report = 0.0
    cur_rowid = start_rowid

    def handle_group(group) -> Tuple[int, int, int, List[str]]:
        """Worker: embed + upsert sekumpulan halaman dalam SATU request.

        Menggabungkan chunk dari banyak halaman sekaligus supaya kuota Gemini
        (dibatasi per *request*, bukan per chunk) terpakai efisien.
        -> (halaman_selesai, jumlah_chunk, vektor_di_upsert, daftar_pid_ditolak)
        """
        items = []  # (row, pid, chunks)
        for row in group:
            pid = str(row["id"] or ("%s-%s" % (row["book"], row["page"])))
            if progress.is_done(pid):
                continue
            body = normalize(row["body"] or "")
            if len(body) < args.min_chars:
                progress.mark_done(pid, 0)
                continue
            items.append((row, pid, chunk_text(body, args.chunk_size, args.chunk_overlap)))

        if not items:
            return 0, 0, 0, []

        texts = [c for _, _, ch in items for c in ch]
        vecs = embedder.embed(texts)

        vectors = []
        rejected: List[str] = []
        pos = 0
        for row, pid, chunks in items:
            page_vecs = vecs[pos:pos + len(chunks)]
            pos += len(chunks)
            n_ok = 0
            for i, (txt, vec) in enumerate(zip(chunks, page_vecs)):
                if not vec:
                    continue
                n_ok += 1
                vectors.append({
                    "id": "%s_%d" % (pid, i),
                    "values": vec,
                    "metadata": {
                        "pid": pid,
                        "book_id": str(row["book"]),
                        "page": int(row["page"] or 0),
                        "chunk": i,
                        "chars": len(txt),
                    },
                })
            if n_ok == len(chunks):
                progress.mark_done(pid, len(chunks))
            else:
                rejected.append(pid)

        n_up = pc.upsert(vectors) if (pc is not None and vectors) else 0
        return len(items) - len(rejected), len(texts), n_up, rejected

    stop = False
    workers = max(1, int(args.concurrency or 1))

    def report(force: bool = False) -> None:
        nonlocal last_report
        now = time.time()
        if not force and now - last_report < 15:
            return
        last_report = now
        rate = processed_pages / max(1e-9, now - t0)
        print(
            "[%s] halaman=%d chunk=%d upsert=%d ditolak=%d | %.1f hal/s | ETA %s"
            % (
                time.strftime("%H:%M:%S"),
                processed_pages,
                processed_chunks,
                upserted,
                failed_pages,
                rate,
                eta(processed_pages, args.expected_pages or processed_pages, t0),
            ),
            flush=True,
        )

    def build_groups(rows):
        """Kelompokkan halaman supaya 1 grup kira-kira memenuhi kuota 1 request."""
        groups, cur, acc = [], [], 0
        for row in rows:
            L = len(row["body"] or "")
            est = 1 if L <= args.chunk_size else 1 + (L - args.chunk_size) // max(
                1, args.chunk_size - args.chunk_overlap)
            if cur and acc + est > args.embed_batch:
                groups.append(cur)
                cur, acc = [], 0
            cur.append(row)
            acc += est
        if cur:
            groups.append(cur)
        return groups

    try:
        with ThreadPoolExecutor(max_workers=workers) as ex:
            print("Worker paralel: %d | rpm: %d | chunk/request: %d"
                  % (workers, args.rpm, args.embed_batch))
            while not stop:
                rows = con.execute(
                    "SELECT rowid AS rid, id, book, page, body FROM page WHERE rowid > ? AND %s ORDER BY rowid LIMIT ?"
                    % where,
                    [cur_rowid] + params + [args.page_batch],
                ).fetchall()
                if not rows:
                    break

                groups = build_groups(rows)
                futures = [(g, ex.submit(handle_group, g)) for g in groups]
                batch_failed = False
                for group, fut in futures:
                    try:
                        n_pages, n_chunks, n_up, rejected = fut.result()
                    except GeminiUnavailable as e:
                        print("\n!! Gemini tidak tersedia: %s" % e, file=sys.stderr)
                        print("!! Berhenti aman. Progres tersimpan; jalankan lagi nanti.", file=sys.stderr)
                        batch_failed = True
                        stop = True
                        for _, pending in futures:
                            pending.cancel()
                        break
                    processed_pages += n_pages
                    processed_chunks += n_chunks
                    upserted += n_up
                    if rejected:
                        failed_pages += len(rejected)
                        for pid in rejected:
                            print("  ! halaman %s ditolak Gemini (4xx), dilewati" % pid, file=sys.stderr)
                    cur_rowid = max(cur_rowid, group[-1]["rid"])
                    report()
                    if args.max_pages and processed_pages >= args.max_pages:
                        stop = True
                        break

                if not batch_failed:
                    progress.set_last_rowid(cur_rowid)
                else:
                    break
                report()
    except KeyboardInterrupt:
        print("\nDihentikan pengguna. Progres tersimpan.", file=sys.stderr)

    con.close()
    print(
        "SELESAI. halaman=%d chunk=%d vektor_upsert=%d gagal=%d total_done=%d"
        % (processed_pages, processed_chunks, upserted, failed_pages, progress.count())
    )
    print("Gemini:", embedder.stats)
    if pc is not None:
        print("Pinecone:", pc.stats)


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="Ingest embedding Shamela -> Pinecone (upsert).")
    p.add_argument("--db", default=os.path.expanduser("~/syntaf-data/shamela.db"))
    p.add_argument("--rag-engine", default=os.path.expanduser(
        "~/domains/al-wafi.sch.id/public_html/chat/php/RAGEngine.php"),
        help="Ambil Gemini keys + Pinecone host/key dari file ini")
    p.add_argument("--gemini-keys", default="", help="Daftar key dipisah koma (menimpa --rag-engine)")
    p.add_argument("--gemini-keys-file", default=os.path.expanduser("~/syntaf-data/rag-ingest/gemini_keys.txt"),
                   help="File daftar key (satu per baris / dipisah koma; menimpa --rag-engine)")
    p.add_argument("--pinecone-host", default="")
    p.add_argument("--pinecone-key", default="")
    p.add_argument("--namespace", default="shamela_full")
    p.add_argument("--progress", default="", help="File progress (default: progress_<namespace>.sqlite)")
    p.add_argument("--books", default="", help="Filter book_id Shamela, mis. 71,23604")
    p.add_argument("--chunk-size", type=int, default=1200)
    p.add_argument("--chunk-overlap", type=int, default=200)
    p.add_argument("--min-chars", type=int, default=40)
    p.add_argument("--embed-batch", type=int, default=50)
    p.add_argument("--upsert-batch", type=int, default=100)
    p.add_argument("--page-batch", type=int, default=200)
    p.add_argument("--concurrency", type=int, default=4, help="Jumlah worker paralel (default 4)")
    p.add_argument("--rpm", type=int, default=60, help="Batas request embed per menit")
    p.add_argument("--max-pages", type=int, default=0)
    p.add_argument("--expected-pages", type=int, default=0, help="Untuk ETA")
    p.add_argument("--estimate", action="store_true", help="Hanya perkiraan, tanpa API")
    p.add_argument("--check-keys", action="store_true", help="Uji semua Gemini key lalu keluar")
    p.add_argument("--no-upsert", action="store_true", help="Embed tapi jangan tulis ke Pinecone")
    p.add_argument("--restart", action="store_true", help="Abaikan progress, mulai dari awal")
    p.add_argument("--full-scan", action="store_true",
                   help="Pindai dari baris pertama tapi tetap lewati halaman yang sudah selesai "
                        "(untuk memperbaiki halaman yang terlewat)")
    p.add_argument("--fake-embed", action="store_true",
                   help="Uji alur tanpa memanggil Gemini (vektor palsu, tidak memakai kuota)")
    return p


if __name__ == "__main__":
    os.makedirs(os.path.expanduser("~/syntaf-data/rag-ingest"), exist_ok=True)
    try:
        run(build_parser().parse_args())
    except KeyboardInterrupt:
        print("\nDihentikan. Jalankan lagi tanpa --restart untuk melanjutkan.")
