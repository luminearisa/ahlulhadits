# جامع السنة النبوية — Port Web

Port ke web dari program Windows «جامع خادم الحرمين الشريفين / جامع السنة النبوية».

Repo ini memuat dua aplikasi web dan satu aplikasi Android:

| Folder | Isi |
|---|---|
| `web/` | Versi **asli/identik** dengan program Windows (Node `node:sqlite` + HTML/CSS/JS biasa). Nama aplikasi sengaja tidak diubah. |
| `syntaf/` | Versi **redesign** (Laravel API + React/TypeScript), dengan login & penyimpanan (bookmark/catatan/riwayat) dan UI ala macOS Tahoe. Fiturnya sama. |
| `mobile/` | Aplikasi **Android** «أهل الحديث» (React Native + Expo) memakai backend yang sama (`hadits.alwafi.ac.id`). Semua fitur ada: pencarian, تخريج/أحكام/أسانيد/متون/شواهد, تراجم الرواة, الآيات, الغريب, المقارنة, المفضلة/الملاحظات/السجل. |
| `tools/` | Skrip Python untuk mengekstrak & membangun corpus dari data asli. |

APK dibangun otomatis lewat GitHub Actions (`.github/workflows/android-apk.yml`) dan
diterbitkan sebagai Release `apk-latest`. Detail ada di `mobile/README.md`.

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
