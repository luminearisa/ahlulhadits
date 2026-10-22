/* tokdec — decode Harf token bitstream records to length-prefixed cp1256 text.
 * usage: tokdec <table_dir> <field> <rows> <out>
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>

static uint8_t *readfile(const char *p, size_t *n) {
    FILE *f = fopen(p, "rb");
    if (!f) return NULL;
    fseek(f, 0, SEEK_END); long sz = ftell(f); fseek(f, 0, SEEK_SET);
    uint8_t *b = malloc(sz ? sz : 1);
    if (sz && fread(b, 1, sz, f) != (size_t)sz) { fclose(f); free(b); return NULL; }
    fclose(f); *n = sz; return b;
}

static uint32_t rd32(const uint8_t *p) {
    return (uint32_t)p[0] | ((uint32_t)p[1] << 8) | ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24);
}

int main(int argc, char **argv) {
    if (argc != 5) { fprintf(stderr, "usage: %s table_dir field rows out\n", argv[0]); return 2; }
    const char *tdir = argv[1], *field = argv[2];
    long rows = atol(argv[3]);
    char path[4096];

    snprintf(path, sizeof path, "%s/%s/records.bin", tdir, field);
    size_t rlen = 0; uint8_t *rec = readfile(path, &rlen);
    if (!rec) { fprintf(stderr, "open %s\n", path); return 3; }

    snprintf(path, sizeof path, "%s/Dic/Tokens.bin", tdir);
    size_t tlen = 0; uint8_t *tok = readfile(path, &tlen);
    if (!tok) { fprintf(stderr, "open %s\n", path); return 3; }

    snprintf(path, sizeof path, "%s/Dic/TokenType.bin", tdir);
    size_t ttlen = 0; uint8_t *tt = readfile(path, &ttlen);
    if (!tt) { fprintf(stderr, "open %s\n", path); return 3; }

    uint64_t nt = ttlen + 1;
    if (tlen < nt * 8) { fprintf(stderr, "bad dic\n"); return 3; }
    uint64_t bloblen = tlen - nt * 8;
    const uint8_t *bnd = tok + bloblen;

    if (rows < 0 || (size_t)rows * 8 > rlen) { fprintf(stderr, "bad rows\n"); return 3; }
    const uint8_t *idx = rec + rlen - (size_t)rows * 8;

    FILE *out = fopen(argv[4], "wb");
    if (!out) { perror("out"); return 3; }

    uint8_t *buf = malloc(1 << 22);
    size_t cap = 1 << 22;
    long empty = 0, bad = 0;

    for (long i = 0; i < rows; i++) {
        uint32_t s = rd32(idx + 8 * i), e = rd32(idx + 8 * i + 4);
        if (e <= s || e > rlen || e - s < 4) { uint32_t z = 0; fwrite(&z, 4, 1, out); empty++; continue; }
        const uint8_t *data = rec + s;
        size_t dlen = e - s;
        uint32_t cnt = rd32(data + dlen - 4);
        if (cnt > (dlen - 4) * 8 / 11) { uint32_t z = 0; fwrite(&z, 4, 1, out); bad++; continue; }
        if (cnt == 0) { uint32_t z = 0; fwrite(&z, 4, 1, out); empty++; continue; }

        uint64_t bit = 0;
        size_t o = 0;
        int failed = 0;
        for (uint32_t k = 0; k < cnt; k++) {
            size_t off = bit >> 3;
            if (off + 4 > dlen) { failed = 1; break; }
            uint32_t w = rd32(data + off) >> (bit & 7);
            unsigned sel = w & 3, flag = (w >> 2) & 1;
            uint32_t val = (w >> 3) & (uint32_t)((1ULL << (8 + 8 * sel)) - 1);
            bit += 11 + 8 * sel;
            if (val >= nt) { failed = 1; break; }
            uint32_t ts = rd32(bnd + 8 * (uint64_t)val), te = rd32(bnd + 8 * (uint64_t)val + 4);
            if (te < ts || te > bloblen) { failed = 1; break; }
            const uint8_t *t = tok + ts;
            size_t n = te - ts;
            if (tt[val] == 1 || tt[val] == 7) {
                size_t skip = 0;
                while (skip < n && t[skip] != ' ') skip++;
                if (skip < n) { skip++; t += skip; n -= skip; }
            }
            if (o + n + 2 > cap) { cap = (o + n + 2) * 2; buf = realloc(buf, cap); }
            memcpy(buf + o, t, n); o += n;
            if (flag && o < cap) buf[o++] = ' ';
        }
        if (failed) { uint32_t z = 0; fwrite(&z, 4, 1, out); bad++; continue; }
        while (o > 0 && buf[o - 1] == ' ') o--;
        uint32_t ol = (uint32_t)o;
        fwrite(&ol, 4, 1, out);
        if (o) fwrite(buf, 1, o, out);
    }
    fclose(out);
    fprintf(stderr, "tokdec %s/%s rows=%ld empty=%ld bad=%ld\n", tdir, field, rows, empty, bad);
    return 0;
}
