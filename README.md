# جامع السنة النبوية — Port Web

Port ke web dari program Windows «جامع خادم الحرمين الشريفين / جامع السنة النبوية».

Repo ini memuat **dua** aplikasi web:

| Folder | Isi |
|---|---|
| `web/` | Versi **asli/identik** dengan program Windows (Node `node:sqlite` + HTML/CSS/JS biasa). Nama aplikasi sengaja tidak diubah. |
| `syntaf/` | Versi **redesign** (Laravel API + React/TypeScript), dengan login & penyimpanan (bookmark/catatan/riwayat) dan UI ala macOS Tahoe. Fiturnya sama. |
| `tools/` | Skrip Python untuk mengekstrak & membangun corpus dari data asli. |

## Data corpus (tidak ada di git)

File corpus `web/data/islami.db` berukuran **±5,7 GB** sehingga **tidak** disertakan di
repo ini. Untuk menjalankan aplikasi, sediakan file tersebut secara terpisah
(atau bangun ulang lewat skrip di `tools/`), lalu letakkan di:

```
web/data/islami.db
```

## Menjalankan cepat

```bash
# Aplikasi asli (identik Windows) — default port 8080
cd web && ./start.sh

# Redesign: Laravel API (:8090) + React/Vite (:5173)
cd syntaf && ./start.sh
```

Detail instalasi, akun, dan deployment ada di `syntaf/README.md`,
`syntaf/DEPLOY.md`, dan `web/CARA-PAKAI.md`.
