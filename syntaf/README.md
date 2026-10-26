# أهل الحديث — جامع السنة النبوية

A full re-implementation of the «جامع السنة النبوية» desktop program as a modern
web application: a **Laravel API** (PHP) reading the decoded corpus, and a
**React + TypeScript** single-page frontend with a fresh UI inspired by
**macOS Tahoe** (translucent "liquid glass" surfaces, aurora background). The
layout is **full-bleed by default** — the app fills the whole browser viewport,
edge to edge (not the browser's own fullscreen mode). A title-bar button toggles
the alternative floating-window look. All features of the original webapp are
preserved, plus **login** and **bookmarks / notes / reading history**
persistence.

**عربي:** نسخة كاملة من البرنامج بواجهة خلفية Laravel وواجهة أمامية React + TypeScript،
بتصميم جديد مستوحى من macOS Tahoe، مع تسجيل دخول وحفظ المفضلة والملاحظات وسجل القراءة،
مع الحفاظ على جميع وظائف النسخة الأصلية.

---

## Requirements

| Tool | Version |
| --- | --- |
| PHP | ≥ 8.2 (tested 8.4) with `pdo_sqlite` |
| Composer | 2.x |
| Node.js | ≥ 20 (tested 24) |
| Corpus DB | `../web/data/islami.db` (read-only, ~3.8 GB) |

The corpus database is produced by the extraction work in `../web` and is opened
**read-only** by the API (`corpus` connection). Auth and user data live in a
separate writable SQLite file (`api/database/database.sqlite`).

## Quick start

```bash
cd /home/userland/islami/syntaf
./start.sh
```

Then open <http://127.0.0.1:5173>.

By default the servers bind to **`0.0.0.0`**, so they are also reachable from
other devices on the same network using the machine's IP, e.g.
<http://192.168.48.75:5173>. Set `HOST=127.0.0.1` to restrict access to the
local machine only:

```bash
HOST=127.0.0.1 ./start.sh      # loopback only
HOST=0.0.0.0   ./start.sh      # LAN (default)
```

### Login

There is no external auth provider — Syntaf ships its own email + password
login with bearer tokens (stored in the browser). **Self-registration is
disabled** (the `register` route was removed): accounts are created by an
administrator with the `user:create` Artisan command — see `DEPLOY.md`.

A pre-seeded demo account is available:

| Email               | Password    |
| ------------------- | ----------- |
| `demo@syntaf.test` | `syntaf123`|

`start.sh` installs nothing — run the one-time setup first:

```bash
# backend
cd api
composer install
cp .env.example .env          # if .env is missing
php artisan key:generate
php artisan migrate

# frontend
cd ../app
npm install
```

The API defaults to port **8090** and the frontend to **5173** (Vite proxies
`/api` to the API). Override with `API_PORT` / `APP_PORT` / `HOST`.

### Production build

```bash
cd app && npm run build         # emits app/dist
# serve app/dist with any static server and point it at the API
```

## Architecture

```
syntaf/
├── api/        Laravel 13 — JSON API over the read-only corpus
│   ├── app/Http/Controllers/Api/
│   │   ├── AuthController.php        login / me / logout
│   │   ├── UserDataController.php    bookmarks / notes / history / settings
│   │   └── CorpusController.php      every corpus endpoint
│   ├── app/Services/CorpusService.php  ← port of web/server.js SQL layer
│   ├── app/Http/Middleware/ApiToken.php   Bearer-token auth
│   ├── config/database.php            `corpus` connection
│   └── routes/api.php
└── app/        Vite + React + TypeScript
    └── src/
        ├── store.tsx        app state, navigation, modals, services
        ├── auth.tsx         auth context (token in localStorage)
        ├── api.ts           typed fetch client
        ├── render.ts        hadith-markup renderer (HadithXSL emulation)
        ├── links.ts         delegated click handling for inline links
        ├── index.css        macOS-Tahoe glass theme
        └── components/      Window, MenuBar, Toolbar, Sidebar, Reader,
                             ServiceDock, Modals
```

### API endpoints

All corpus endpoints are under `/api/corpus/*`:

| Endpoint | Purpose |
| --- | --- |
| `GET stats`, `GET statsfull` | counts |
| `GET books`, `GET services` | book lists (hadith books / service books) |
| `GET book/{id}/children?parent=` | hadith book tree |
| `GET service/{id}/children?parent=` | service book tree |
| `GET item/{id}`, `GET service/item/{id}` | one hadith / one service text |
| `GET chapter/{id}?kind=hadith\|service` | a chapter and its items |
| `GET search?q=&scope=` | full-text search |
| `GET hadith/{id}/services` | all services for a hadith |
| `GET rawy/{id}`, `GET rawy/link/{link}?name=` | narrator biography |
| `GET rawysearch?q=` | narrator search |
| `GET alam/{id}?name=` | biographical entry |
| `GET gharib/{link}` | strange-word explanation |
| `GET ayah/{id}` | Qur'an verse + tafsir / qira'at |
| `GET page/{id}` | printed-page view |
| `GET books/{id}/definitions`, `GET definitions` | edition info |
| `GET subject/{id}` | subject's hadiths |
| `GET compare?book=&others=&mode=` | book comparison (common / unique) |

Auth: `POST /api/auth/login`, `GET /api/auth/me`,
`POST /api/auth/logout`. User data (Bearer token): `/api/me/bookmarks`,
`/api/me/notes`, `/api/me/history`, `/api/me/settings`.

## Feature parity

Preserved from the original: menubar, toolbar, book/service tree with lazy
loading, chapter and single-hadith reading, faithful markup rendering
(diacritics toggle, numbering, page/part, footnotes, poetry, Qur'an, inline
links for narrators / strange words / verses / biographical names), the
services dock (takhrij, judgements, isnads, parallel matns, shawāhid, subjects,
composite matns), narrator biographies, strange-word lexicon lookup, Qur'an
verse lookup with tafsir and readings, printed-page view, edition information,
book definitions, statistics, subject lists, book comparison, deep links
(`#hadith=ID`, `#service=ID`), and settings.

Added: user accounts, bookmarks, notes, reading history, and the redesigned
macOS-Tahoe UI.

## Hadith AI (شرح الحديث)

A side panel in the hadith reader explains the open hadith, grounded in the
local corpus: matn, takhrij books, scholar judgments, isnads, and parallel
narrations. Modes: `syarh` (deep explanation), `takhrij`, `gharib`, `faedah`;
answers default to Indonesian and can be switched to Arabic. Generated text is
cached in `ai_explanations` per `(hadith, mode, lang)`.

Endpoints (Bearer auth, 20 requests/minute):

* `GET  /api/ai/hadith/{id}?mode=&lang=` — read cache only
* `POST /api/ai/hadith/{id}` — `{ mode, lang, fresh }` — generate/return cache

Configuration (`api/.env`), any OpenAI-compatible endpoint:

```
AI_BASE_URL=https://api.parasail.io/v1
AI_API_KEY=...
AI_MODEL=deepseek-ai/DeepSeek-V4.1-Flash
AI_TIMEOUT=240
AI_MAX_TOKENS=5000
AI_REASONING_EFFORT=none   # none = fast; low/medium = deeper but slower
```

## Notes on fidelity

* The corpus DB is the **only** source of text; nothing is fabricated. If a
  link target cannot be resolved, a friendly empty state is shown.
* Search ranking uses SQLite FTS5 (`unicode61 remove_diacritics 2`), as in the
  original.
* Parallel matns are computed from normalised `matn_fts` similarity with labels
  `بلفظه` / `بمثله` / `بنحوه` / `بمعناه` by score.
* Chapter SEARCH uses the `(ParentID)` index for the recursive tree walk, which
  is dramatically faster than the `(BookID, ParentID)` index on large books
  (0.05 s vs ~26 s for the root of فتح الباري).

## See also

* `../web/CARA-PAKAI.md` — the original Node/SQLite webapp.
* `../web/data/islami.db` — the decoded corpus (read-only).
