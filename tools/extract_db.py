#!/usr/bin/env python3
"""
Extractor untuk database proprietary "HadithDBCD" (Harf) -> SQLite.

Format yang sudah terbukti:
  Files/<Tabel>/<Field>/records.bin

  * field numerik (Type=3)  : array int32 little-endian, 1 nilai per baris
  * field boolean (Type=11) : 1 byte per baris
  * field teks (Type 202/203):
        [blob teks][2 x int32 per baris = (start,end) ke dalam blob]
        teks = cp1256

  Sebagian field teks besar disimpan dgn kompresi kata proprietary
  (kamus di <Tabel>/Dic/Tokens.bin). Field seperti ini ditandai
  'compressed' dan dibiarkan NULL.
"""
import os, sys, struct, json, sqlite3, re

ROOT = "/home/userland/islami/_appdata/Files"
DB   = "/home/userland/islami/web/data/islami.db"

# ---------- catalog helpers ----------
def read_text(path):
    with open(path, "rb") as f:
        return f.read().decode("cp1256", errors="replace")

def parse_tables():
    cat = read_text(os.path.join(ROOT, "Catalog.xml"))
    return re.findall(r'<Table [^>]*Name="([^"]+)"', cat)

def parse_fields(table):
    p = os.path.join(ROOT, table, "Catalog.xml")
    if not os.path.exists(p):
        return []
    cat = read_text(p)
    out = []
    for m in re.finditer(r"<Field\b([^>]*)/>", cat):
        attrs = dict(re.findall(r'(\w+)="([^"]*)"', m.group(1)))
        out.append({
            "name": attrs.get("Name"),
            "type": int(attrs.get("Type", "0")),
            "size": int(attrs.get("DefinedSize", "0")),
        })
    return [f for f in out if f["name"]]

def rows_of(table):
    p = os.path.join(ROOT, table, "ID", "records.bin")
    if os.path.exists(p):
        return os.path.getsize(p) // 4
    # fallback: field numerik apa pun
    tdir = os.path.join(ROOT, table)
    for d in sorted(os.listdir(tdir)):
        p = os.path.join(tdir, d, "records.bin")
        if os.path.exists(p):
            sz = os.path.getsize(p)
            if sz % 4 == 0 and sz > 0:
                return sz // 4
    return 0

# ---------- value readers ----------
def read_numeric(path, rows):
    d = open(path, "rb").read()
    if len(d) == rows * 4:
        return list(struct.unpack("<%di" % rows, d))
    if len(d) == rows * 2:
        return list(struct.unpack("<%dh" % rows, d))
    return [None] * rows

def read_bool(path, rows):
    d = open(path, "rb").read()
    if len(d) == rows:
        return list(d)
    if len(d) == rows * 2:
        return [d[i] for i in range(0, len(d), 2)]
    return [None] * rows

def read_text_field(path, rows, sample_only=False):
    """return (values|None, status)"""
    size = os.path.getsize(path)
    if rows == 0 or size < rows * 8:
        return None, "short"
    d = open(path, "rb").read()
    blob = d[: size - rows * 8]
    try:
        bounds = struct.unpack("<%dI" % (rows * 2), d[size - rows * 8:])
    except struct.error:
        return None, "bad-index"
    if bounds[-1] > len(blob):
        return None, "bad-index"

    # deteksi teks vs compressed (sampling)
    idx = list(range(0, rows, max(1, rows // 40)))[:40]
    bad = 0
    for i in idx:
        s, e = bounds[2 * i], bounds[2 * i + 1]
        chunk = blob[s:e]
        if not chunk:
            continue
        printable = sum(1 for b in chunk if 32 <= b <= 255 or b in (9, 10, 13))
        if printable / len(chunk) < 0.95 or chunk[:1] == b"\x04":
            bad += 1
    if bad > len(idx) * 0.2:
        return None, "compressed"

    if sample_only and len(blob) > 80 * 1024 * 1024:
        return None, "too-large"

    vals = []
    for i in range(rows):
        s, e = bounds[2 * i], bounds[2 * i + 1]
        vals.append(blob[s:e].decode("cp1256", errors="replace"))
    return vals, "ok"

# ---------- main ----------
def main():
    os.makedirs(os.path.dirname(DB), exist_ok=True)
    if os.path.exists(DB):
        os.remove(DB)
    con = sqlite3.connect(DB)
    con.execute("PRAGMA journal_mode=OFF")
    con.execute("PRAGMA synchronous=OFF")
    con.execute("""CREATE TABLE _fields(table_name TEXT, field TEXT,
                    type INT, status TEXT, rows INT)""")

    tables = parse_tables()
    report = {}
    for t in tables:
        tdir = os.path.join(ROOT, t)
        if not os.path.isdir(tdir):
            report[t] = {"rows": 0, "missing": True}
            continue
        rows = rows_of(t)
        fields = parse_fields(t)
        if rows == 0 or not fields:
            report[t] = {"rows": rows, "fields": 0}
            continue

        cols, meta = [], []
        data = {}
        for f in fields:
            fp = os.path.join(tdir, f["name"], "records.bin")
            status, vals = "missing", None
            if os.path.exists(fp):
                try:
                    if f["type"] == 3:
                        vals = read_numeric(fp, rows); status = "ok"
                    elif f["type"] == 11:
                        vals = read_bool(fp, rows); status = "ok"
                    else:
                        vals, status = read_text_field(fp, rows)
                except Exception as e:
                    status = "error:%s" % e
            cols.append(f["name"]); meta.append((f["name"], f["type"], status)); data[f["name"]] = vals or [None] * rows

        q = 'CREATE TABLE "%s" (%s)' % (t, ",".join('"%s"' % c for c in cols))
        con.execute(q)
        ph = ",".join("?" * len(cols))
        con.executemany('INSERT INTO "%s" VALUES (%s)' % (t, ph),
                        ([data[c][i] for c in cols] for i in range(rows)))
        con.executemany("INSERT INTO _fields VALUES (?,?,?,?,?)",
                        [(t, n, ty, st, rows) for n, ty, st in meta])
        con.commit()
        report[t] = {"rows": rows,
                     "plain": sum(1 for _, _, s in meta if s == "ok"),
                     "compressed": sum(1 for _, _, s in meta if s == "compressed")}
        print("OK %-28s rows=%-7d fields=%-3d plain=%-3d compressed=%d"
              % (t, rows, len(cols), report[t]["plain"], report[t]["compressed"]), flush=True)

    con.execute("CREATE INDEX ix_booktoc_main ON BookTOC_Hadith(MainID)")
    con.execute("CREATE INDEX ix_booktoc_parent ON BookTOC_Hadith(ParentID)")
    con.commit()
    con.close()
    json.dump(report, open("/home/userland/islami/web/data/report.json", "w"),
              ensure_ascii=False, indent=1)
    print("\nDB:", DB, os.path.getsize(DB) // (1024 * 1024), "MB")

if __name__ == "__main__":
    main()
