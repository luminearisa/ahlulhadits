#!/usr/bin/env python3
"""Extract Harf record-store to SQLite, decoding token bitstreams (v3).

Text fields are either plain cp1256 (blob + (start,end) index) or token
bitstreams: [2 bits size-sel][1 bit flag][8+8*sel bits token id] ... + uint32
token count.  Token text comes from <table>/Dic/Tokens.bin, types from
<TokenType.bin>.  Decoding is done by tools/tokdec (C).
"""
import os, sys, re, json, struct, sqlite3, subprocess, collections

ROOT = "/home/userland/islami/_appdata/Files"
DB   = "/home/userland/islami/web/data/islami.db"
TMP  = "/tmp/opencode/toktmp"
TOKDEC = "/home/userland/islami/tools/tokdec"
W = {3: 4, 2: 2, 11: 1, 17: 1, 20: 8}
TEXT_TYPES = (200, 202, 203)

def cat(path):
    return open(path, "rb").read().decode("cp1256", "replace")

def parse_table(t):
    p = os.path.join(ROOT, t, "Catalog.xml")
    s = cat(p)
    fs = []
    for m in re.finditer(r"<Field\b([^>]*)/>", s):
        a = dict(re.findall(r'(\w+)="([^"]*)"', m.group(1)))
        fs.append((a.get("Name"), int(a.get("Type", "0"))))
    return [(n, ty) for n, ty in fs if n]

def field_size(t, f):
    p = os.path.join(ROOT, t, f, "records.bin")
    return os.path.getsize(p) if os.path.exists(p) else -1

def decide_rows(t, fields):
    cand = collections.Counter()
    for f, ty in fields:
        sz = field_size(t, f)
        if ty in W and sz > 0 and sz % W[ty] == 0:
            cand[sz // W[ty]] += 1
    if not cand:
        return 0
    # prefer a candidate consistent with all numeric fields
    best = None
    for rows, c in cand.most_common():
        if rows <= 0:
            continue
        ok = True
        for f, ty in fields:
            sz = field_size(t, f)
            if sz < 0:
                continue
            if ty in W and sz != rows * W[ty]:
                ok = False; break
            if ty in TEXT_TYPES and sz < rows * 8:
                ok = False; break
        if ok:
            best = rows; break
    return best or cand.most_common(1)[0][0]

def ntokens(t):
    p = os.path.join(ROOT, t, "Dic", "TokenType.bin")
    return os.path.getsize(p) + 1 if os.path.exists(p) else 0

def token_field_check(t, f, rows, NT):
    """sample records; True if the bitstream structure is valid"""
    if NT <= 0:
        return False
    path = os.path.join(ROOT, t, f, "records.bin")
    sz = os.path.getsize(path)
    if sz < rows * 8:
        return False
    d = open(path, "rb").read()
    b = struct.unpack("<%dI" % (rows * 2), d[sz - rows * 8:])
    idx = list(range(0, rows, max(1, rows // 37)))[:38]
    ok = bad = 0
    for i in idx:
        s, e = b[2 * i], b[2 * i + 1]
        L = e - s
        if L < 4 or e > sz:
            continue
        if L > sz:
            bad += 1; continue
        cnt = struct.unpack_from("<I", d, e - 4)[0]
        if cnt == 0:
            ok += 1; continue
        if cnt > (L - 4) * 8 // 11 + 1:
            bad += 1; continue
        bit = 0; good = True
        for _ in range(cnt):
            off = s + (bit >> 3)
            if off + 4 > e:
                good = False; break
            w = struct.unpack_from("<I", d, off)[0] >> (bit & 7)
            sel = w & 3
            val = (w >> 3) & ((1 << (8 + 8 * sel)) - 1)
            if val >= NT:
                good = False; break
            bit += 11 + 8 * sel
        if not good or (L - 4) * 8 - bit >= 8:
            bad += 1
        else:
            ok += 1
    return ok >= 3 and bad <= max(1, (ok + bad) // 10)

def decode_token_field(t, f, rows, out):
    subprocess.run([TOKDEC, os.path.join(ROOT, t), f, str(rows), out], check=True)

class TokReader:
    def __init__(self, path):
        self.f = open(path, "rb")
    def next(self):
        h = self.f.read(4)
        if len(h) < 4:
            return ""
        n = struct.unpack("<I", h)[0]
        return self.f.read(n).decode("cp1256", "replace")
    def close(self):
        self.f.close()

def main():
    os.makedirs(TMP, exist_ok=True)
    global DB
    only = sys.argv[1:] 
    if only:
        DB = "/tmp/opencode/test.db"
    if os.path.exists(DB):
        os.remove(DB)
    con = sqlite3.connect(DB)
    con.execute("PRAGMA journal_mode=OFF")
    con.execute("PRAGMA synchronous=OFF")
    con.execute("PRAGMA cache_size=-200000")
    con.execute("""CREATE TABLE _fields(table_name TEXT, field TEXT, type INT,
                    mode TEXT, rows INT, decoded INT)""")

    tables = sorted(d for d in os.listdir(ROOT) if os.path.isdir(os.path.join(ROOT, d)))
    if only:
        tables = [t for t in tables if t in only]
    report = {}
    for t in tables:
        if not os.path.exists(os.path.join(ROOT, t, "Catalog.xml")):
            continue
        fields = parse_table(t)
        rows = decide_rows(t, fields)
        if rows <= 0 or not fields:
            report[t] = {"rows": rows}
            print("SKIP", t, rows, flush=True)
            continue
        NT = ntokens(t)
        cols = [f for f, _ in fields]
        con.execute('CREATE TABLE "%s" (%s)' % (t, ",".join('"%s"' % c for c in cols)))

        readers = []      # (col, kind, obj, width/type)
        metas = []
        tmps = []
        for f, ty in fields:
            fp = os.path.join(ROOT, t, f, "records.bin")
            sz = field_size(t, f)
            mode = "null"
            if sz < 0:
                kind, obj = "null", None
            elif ty in W:
                d = open(fp, "rb").read()
                if ty == 3:   obj = list(struct.unpack("<%di" % rows, d))
                elif ty == 2: obj = list(struct.unpack("<%dh" % rows, d))
                elif ty == 20: obj = list(struct.unpack("<%dq" % rows, d))
                else:        obj = list(d[:rows])
                kind = "int"; mode = "numeric"
            elif sz >= rows * 8:
                if token_field_check(t, f, rows, NT):
                    out = os.path.join(TMP, "%s__%s.bin" % (t, f))
                    decode_token_field(t, f, rows, out)
                    tmps.append(out)
                    obj = TokReader(out); kind = "tok"; mode = "token"
                else:
                    d = open(fp, "rb").read()
                    blob = d[:sz - rows * 8]
                    b = struct.unpack("<%dI" % (rows * 2), d[sz - rows * 8:])
                    obj = (blob, b); kind = "plain"; mode = "plain"
            elif sz == rows * 4:
                obj = list(struct.unpack("<%di" % rows, open(fp, "rb").read()))
                kind = "int"; mode = "int32"
            else:
                kind, obj = "null", None
            readers.append((kind, obj))
            metas.append((f, ty, mode))

        def val(kind, obj, i, cache={}):
            if kind == "null": return None
            if kind == "int": return obj[i]
            if kind == "tok": return obj.next()
            blob, b = obj
            s, e = b[2 * i], b[2 * i + 1]
            return blob[s:e].decode("cp1256", "replace")

        inserted = 0
        BATCH = 2000
        for start in range(0, rows, BATCH):
            chunk = []
            for i in range(start, min(rows, start + BATCH)):
                chunk.append(tuple(val(k, o, i) for k, o in readers))
            con.executemany('INSERT INTO "%s" VALUES (%s)' %
                             (t, ",".join("?" * len(cols))), chunk)
            inserted += len(chunk)
        con.commit()
        con.executemany("INSERT INTO _fields VALUES (?,?,?,?,?,?)",
                        [(t, f, ty, md, rows, 1 if md == "token" else 0) for f, ty, md in metas])
        con.commit()
        for k, o in readers:
            if k == "tok":
                o.close()
        for p in tmps:
            try: os.remove(p)
            except OSError: pass
        report[t] = {"rows": rows,
                     "token": sum(1 for _, _, md in metas if md == "token"),
                     "plain": sum(1 for _, _, md in metas if md == "plain")}
        print("OK %-28s rows=%-7d token=%-2d plain=%-2d" %
              (t, rows, report[t]["token"], report[t]["plain"]), flush=True)

    con.execute("CREATE INDEX ix_booktoc_main ON BookTOC_Hadith(MainID)")
    con.execute("CREATE INDEX ix_booktoc_parent ON BookTOC_Hadith(ParentID)")
    con.commit(); con.close()
    json.dump(report, open("/home/userland/islami/web/data/report.json", "w"), ensure_ascii=False, indent=1)
    print("DB size", os.path.getsize(DB) // (1024 * 1024), "MB")

if __name__ == "__main__":
    main()
