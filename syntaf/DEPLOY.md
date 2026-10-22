# Syntaf — Deployment (Production)

Live: **https://hadits.alwafi.ac.id**

Shared hosting (cPanel/Hostinger, LiteSpeed), akun `u900275524`, SSH port `65002`.
Server: PHP 8.4.26 (LiteSpeed SAPI) dengan `pdo_sqlite`, `sqlite3`, FTS5, curl,
intl, bcmath; Composer 2.9.8; memori 3 GB; tanpa batas waktu eksekusi.

## Tata letak di server

| Server path | Isi | Web-accessible? |
| --- | --- | --- |
| `~/domains/alwafi.ac.id/public_html/hadits/` | docroot: SPA (`index.html`, `assets/`) + `index.php` shim + `.htaccess` | ✅ ya |
| `~/syntaf/` | aplikasi Laravel (tanpa docroot) | ❌ tidak |
| `~/syntaf-data/islami.db` | corpus read-only (**5.7 GB**, mode `444`) | ❌ tidak |
| `~/syntaf-data/database.sqlite` | DB user (login, bookmark, catatan, riwayat) | ❌ tidak |

Corpus dan DB user sengaja disimpan **di luar** `public_html` supaya tidak bisa
diunduh. Docroot hanya berisi berkas publik.

## Cara request dilayani

- `GET /` → `index.html` (SPA) langsung oleh LiteSpeed (`DirectoryIndex index.html`).
- `GET /api/...` → di-rewrite ke `index.php` → Laravel (`routes/api.php`).
- Berkas statis `/assets/*` dilayani langsung + `cache-control: max-age=604800`.
- CDN Hostinger **tidak** meng-cache API (`cache-control: no-cache, private`).
- `/assets/*` di-cache CDN 7 hari; karena nama berkas ber-hash (immutable) ini
  aman. Saat membuka lewat browser, aset lama bisa masih ter-cache CDN, jadi
  pakai cache-buster (`?v=...`) saat memverifikasi hasil deploy dari CLI.

## Konfigurasi

`.env` ada di `~/syntaf/.env` (mode `600`). Variabel penting:

```
APP_ENV=production
APP_DEBUG=false
APP_URL=https://hadits.alwafi.ac.id
DB_CONNECTION=sqlite
DB_DATABASE=/home/u900275524/syntaf-data/database.sqlite
CORPUS_DB_PATH=/home/u900275524/syntaf-data/islami.db
SESSION_DRIVER=database
CACHE_STORE=database
```

## Operasi rutin (via SSH)

```bash
cd ~/syntaf

# setelah mengubah .env / config / routes:
php artisan optimize:clear && php artisan optimize

# migrasi baru:
php artisan migrate --force
```

## Memperbarui frontend

Di mesin pengembangan:

```bash
cd syntaf/app && npm run build
chmod -R a+rX dist # penting: umask bisa membuat dist/ 700 → LiteSpeed 404
# unggah dist/ ke docroot:
tar cf - -C dist . | ssh -p 65002 u900275524@151.106.114.38 \
  'tar xf - -C ~/domains/alwafi.ac.id/public_html/hadits && \
   chmod -R a+rX ~/domains/alwafi.ac.id/public_html/hadits/assets && \
   chmod 644 ~/domains/alwafi.ac.id/public_html/hadits/index.html'
```

> **Jangan lupa permission.** `tar` menyimpan mode direktori. Jika `dist/` dibuat
> dengan umask ketat (mis. `700`), direktori `assets/` di server jadi `drwx------`
> dan LiteSpeed tidak dapat melayani berkas statis → request jatuh ke rewrite
> `index.php` → **404 dari Laravel**. Gejalanya: `index.html` baru (aset baru
> disebut) tapi `GET /assets/*` mengembalikan `404` dengan header
> `x-powered-by: PHP`. Perbaikan: `chmod -R a+rX` pada docroot/`assets`.

## Memperbarui backend

```bash
# dari syntaf/api (kecualikan vendor, .env, database/*.sqlite)
tar czf /tmp/api.tgz --exclude=vendor --exclude=.env \
  --exclude='database/*.sqlite' --exclude='bootstrap/cache/*.php' \
  --exclude='storage/framework/*/*' .
ssh -p 65002 u900275524@151.106.114.38 \
  'tar xzf - -C ~/syntaf && cd ~/syntaf && composer install --no-dev --optimize-autoloader && php artisan optimize'
```

## Memperbarui corpus

```bash
gzip -1 -c web/data/islami.db | ssh -p 65002 u900275524@151.106.114.38 \
  'gunzip -c > ~/syntaf-data/islami.db.new && mv ~/syntaf-data/islami.db.new ~/syntaf-data/islami.db && chmod 444 ~/syntaf-data/islami.db'
```

## Login & akun

**Tidak ada pendaftaran mandiri** — route `POST /api/auth/register` sudah dihapus
(404). Aplikasi juga **tidak bisa dibuka sebelum login**: seluruh antarmuka hanya
di-mount setelah sesi valid.

Akun dibuat oleh administrator lewat perintah artisan:

```bash
cd ~/syntaf
php artisan user:create admin@alwafi.ac.id --name="مشرف" --password="Rahasia123"
# atau tanpa --password agar diminta secara interaktif (tidak tampil di riwayat):
php artisan user:create admin@alwafi.ac.id --name="مشرف"
# email yang sudah ada akan diperbarui (nama + password + token).
```

Login memakai email + password (bearer token disimpan di browser).

## Catatan

- Corpus DB read-only (`444`); koneksi `corpus` di `config/database.php` hanya SELECT.
- Jangan letakkan `islami.db` / `database.sqlite` di dalam `public_html`.
- Kredensial SSH yang dipakai saat deploy sebaiknya **diganti** dan diganti dengan
  kunci SSH (password sempat tampil di transkrip).
