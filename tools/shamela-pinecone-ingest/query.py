#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Uji pencarian: teks Arab -> embedding Gemini -> query Pinecone -> tampilkan
teks asli dari shamela.db.

Ini adalah kebalikan dari ingest.py (yang menulis). Dipakai untuk membuktikan
vektor yang di-upsert benar-benar bisa ditemukan kembali.

Contoh:
  python3 query.py "ما حكم صلاة الجماعة"
  python3 query.py --namespace test_syafii --book 2186 --top-k 5 "شرط الوضوء"
"""

import argparse
import json
import os
import re
import sqlite3
import time
import sys

try:
    import requests
except ImportError:  # pragma: no cover
    print("Butuh paket 'requests'.", file=sys.stderr)
    raise SystemExit(2)

EMBED_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:embedContent"
EMBED_MODEL = "models/gemini-embedding-2"
DIM = 1024


def keys_from_rag_engine(path):
    src = open(path, encoding="utf-8", errors="replace").read()
    gem = []
    m = re.search(r"geminiApiKeys\s*=\s*\[(.*?)\];", src, re.S)
    if m:
        gem = re.findall(r"['\"]([^'\"]{20,})['\"]", m.group(1))
    host = key = ""
    m = re.search(r"pineconeHost\s*=\s*['\"]([^'\"]+)['\"]", src)
    if m:
        host = m.group(1)
    m = re.search(r"pineconeApiKey\s*=\s*['\"]([^'\"]+)['\"]", src)
    if m:
        key = m.group(1)
    return gem, host, key


def read_keys_file(path):
    keys = []
    with open(path, encoding="utf-8", errors="replace") as fh:
        for line in fh:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            keys += [p.strip() for p in line.split(",") if p.strip()]
    return keys


def embed(text, keys, retries=6):
    body = {
        "model": EMBED_MODEL,
        "content": {"parts": [{"text": text}]},
        "outputDimensionality": DIM,
    }
    last = ""
    for attempt in range(retries):
        key = keys[attempt % len(keys)]
        r = requests.post(EMBED_URL, headers={"Content-Type": "application/json", "x-goog-api-key": key},
                          data=json.dumps(body).encode("utf-8"), timeout=60)
        if r.status_code == 200:
            return r.json()["embedding"]["values"]
        last = "HTTP %d: %s" % (r.status_code, r.text[:200])
        if r.status_code in (429, 500, 503):
            time.sleep(min(30, 5 * (attempt + 1)))
            continue
        break
    raise SystemExit("Embed gagal: %s" % last)


def main():
    ap = argparse.ArgumentParser(description="Uji query Pinecone -> teks Shamela.")
    ap.add_argument("query", help="Teks pertanyaan (Arab)")
    ap.add_argument("--namespace", default="test_syafii")
    ap.add_argument("--top-k", type=int, default=5)
    ap.add_argument("--db", default=os.path.expanduser("~/syntaf-data/shamela.db"))
    ap.add_argument("--rag-engine", default=os.path.expanduser(
        "~/domains/al-wafi.sch.id/public_html/chat/php/RAGEngine.php"))
    ap.add_argument("--gemini-keys-file", default=os.path.expanduser("~/syntaf-data/rag-ingest/gemini_keys.txt"))
    ap.add_argument("--host", default="")
    ap.add_argument("--key", default="")
    args = ap.parse_args()

    gem, host, pkey = [], "", ""
    if os.path.exists(args.rag_engine):
        gem, host, pkey = keys_from_rag_engine(args.rag_engine)
    if os.path.exists(args.gemini_keys_file):
        fk = read_keys_file(args.gemini_keys_file)
        if fk:
            gem = fk
    if args.host:
        host = args.host
    if args.key:
        pkey = args.key
    if not gem or not host or not pkey:
        raise SystemExit("Kredensial tidak lengkap.")

    vec = embed(args.query, gem)

    r = requests.post(
        host.rstrip("/") + "/query",
        headers={"Api-Key": pkey, "Content-Type": "application/json", "X-Pinecone-Api-Version": "2025-10"},
        data=json.dumps({
            "vector": vec,
            "topK": args.top_k,
            "namespace": args.namespace,
            "includeMetadata": True,
            "includeValues": False,
        }).encode("utf-8"),
        timeout=60,
    )
    if r.status_code != 200:
        raise SystemExit("Query gagal HTTP %d: %s" % (r.status_code, r.text[:300]))
    matches = r.json().get("matches") or []
    if not matches:
        raise SystemExit("Tidak ada hasil (namespace kosong?).")

    con = sqlite3.connect("file:%s?mode=ro" % args.db, uri=True, timeout=30)
    print("Query      : %s" % args.query)
    print("Namespace  : %s | hasil: %d\n" % (args.namespace, len(matches)))
    for rank, m in enumerate(matches, 1):
        md = m.get("metadata") or {}
        pid = str(md.get("pid") or m["id"].rsplit("_", 1)[0])
        row = con.execute("SELECT book, page, body FROM page WHERE id=?", (pid,)).fetchone()
        name = con.execute("SELECT name FROM book WHERE book_id=?", (md.get("book_id"),)).fetchone()
        print("--- #%d skor=%.4f | id=%s" % (rank, m.get("score", 0), m["id"]))
        if name:
            print("    kitab : %s (book %s)" % (name[0].strip(), md.get("book_id")))
        if row:
            body = re.sub(r"\s+", " ", row[2] or "")
            print("    halaman: %s" % row[1])
            print("    teks  : %s..." % body[:400])
        else:
            print("    (teks tidak ditemukan di DB lokal untuk %s)" % pid)
        print()
    con.close()


if __name__ == "__main__":
    main()
