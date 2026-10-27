# Shamela → Pinecone ingest (menambah embedding, bukan query)

Skrip ini **menambahkan (upsert)** embedding halaman Maktabah Syamilah ke
Pinecone — kebalikan dari `chat/php/RAGEngine.php` yang hanya *mencari*.

Tidak ada dependensi baru: pakai `requests`, `sqlite3`, `urllib` standar
(`requests` sudah terpasang di Hostinger).

## Kontrak yang harus konsisten dengan sisi pencarian

| Item | Nilai |
|---|---|
| Endpoint embed | `POST .../models/gemini-embedding-2:batchEmbedContents` |
| Endpoint tulis | `POST {PINECONE_HOST}/vectors/upsert` |
| Header Pinecone | `Api-Key`, `X-Pinecone-Api-Version: 2025-10` |
| Dimensi | **1024** (float32) |
| ID vektor | `"{page_id}_{chunk}"` (mis. `71-12090_0`) |
| Metadata | `{pid, book_id, page, chunk, chars}` |
| Namespace | default `shamela_full` (terpisah dari `chat` yang pakai default) |

## Cara pakai

```bash
cd ~/syntaf-data/rag-ingest

# 0) Cek key mana yang masih hidup (penting!)
python3 ingest.py --check-keys

# 1) Perkiraan jumlah chunk / token / biaya (tanpa panggil API)
python3 ingest.py --estimate

# 2) Uji 3 halaman, embed saja, JANGAN tulis ke Pinecone
python3 ingest.py --max-pages 3 --no-upsert --namespace test_dry

# 3) Ingest nyata semua kitab
python3 ingest.py --namespace shamela_full --rpm 60 --embed-batch 50

# 4) Kitab tertentu saja
python3 ingest.py --books 71,23604 --namespace shamela_full

# 5) Lanjut setelah berhenti (default resume otomatis)
python3 ingest.py --namespace shamela_full
```

Kredensial diambil otomatis dari
`~/domains/al-wafi.sch.id/public_html/chat/php/RAGEngine.php`
(7 Gemini key + host/key Pinecone). Bisa juga ditimpa:
`--gemini-keys k1,k2 --pinecone-host ... --pinecone-key ...`.

## Sifat penting

- **Resumable**: progres per halaman disimpan di `progress_<namespace>.sqlite`
  (tabel `done` + `last_rowid`). Tekan `Ctrl+C`, jalankan lagi, lanjut dari
  posisi terakhir. `--restart` untuk mulai dari awal.
- **Rotasi key + cooldown**: kena HTTP 429 → key itu diistirahatkan 60 detik,
  key lain lanjut. Retry dengan backoff untuk 5xx/network.
- **Rate limit**: `--rpm` (request embed per menit) membatasi laju.
- **Idempotent**: `upsert` menimpa ID yang sama, jadi menjalankan ulang tidak
  menggandakan vektor.
- **Aman**: `--estimate` dan `--no-upsert` tidak menyentuh Pinecone.

## Status (diperiksa 27 Okt 2026)

- **Gemini key: hanya 1 dari 7 yang aktif.** Sisanya `suspended` (403) atau
  service account-nya dihapus (401). Jalankan `--check-keys`; skrip otomatis
  membuang key mati.
- **Sudah diuji tulis ke Pinecone** (namespace uji `test_write`, 2 vektor,
  lalu dihapus lagi) → jalur upsert terbukti bekerja.
- Uji `--estimate`: 7.358.148 halaman → ±7,3 juta chunk, ±3,3 miliar token.

## Skala & biaya (perkiraan) — PENTING

Basis data penuh: **7.358.148 halaman / 8.425 kitab / ±8,37 miliar karakter**.

| Metrik | Perkiraan |
|---|---|
| Vektor (chunk 1200, overlap 200) | **±7,4 juta** |
| Ukuran di Pinecone (1024 dim) | **±30 GB** |
| Token embedding | ±3,3 miliar |
| Biaya embed @ $0.15/1M token | **±500 USD** (sekali jalan) |

Artinya:
- **Index gratis (2 GB) tidak cukup** — perlu Pinecone berbayar (serverless,
  bayar per storage + write unit).
- **Kuota gratis Gemini tidak cukup**; jalankan bertahap (mis. per kitab) dan
  pantau limit. Skrip otomatis menghormati 429.
- Perkiraan kasar: dengan 7 key dan rate wajar, ini pekerjaan **berhari-hari**,
  bukan sekali duduk.

## Saran aman

1. Jalankan `--estimate` dulu.
2. Uji `--max-pages 3 --no-upsert`.
3. Mulai dari satu kitab kecil (`--books <id>`), cek hasilnya lewat query.
4. Baru jalankan penuh, namespace terpisah (`shamela_full`) agar tidak
   mengganggu index `chat` yang sekarang.
