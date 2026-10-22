/**
 * Server minimal (tanpa dependency) untuk "جامع السنة النبوية" versi web.
 * Membaca SQLite hasil ekstraksi: web/data/islami.db
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const PORT = process.env.PORT || 8080;
const DB_PATH = path.join(__dirname, 'data', 'islami.db');
const PUBLIC = path.join(__dirname, 'public');

const db = new DatabaseSync(DB_PATH, { readOnly: true });

const q = (sql, ...args) => db.prepare(sql).all(...args);
const one = (sql, ...args) => db.prepare(sql).get(...args);

const json = (res, obj, code = 200) => {
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(JSON.stringify(obj));
};

const trim = (s) => (s == null ? '' : String(s).trim());
const plain = (s) => String(s || '').replace(/<[^>]*>/g, ' ').replace(/&[a-z]+;/gi, ' ')
  .replace(/[\s\u00a0]+/g, ' ').trim();

const TYPE_LABEL = {
  1: 'الإدراج', 2: 'الطب النبوي', 3: 'أمثال الحديث', 4: 'التواتر',
  5: 'الشروح', 6: 'أسباب الورود', 7: 'تخريج كتب التخريج والعلل',
  8: 'تخريج رواة', 9: 'تخريج شروح', 10: 'أصل', 11: 'مخالف',
  12: 'شبهات', 15: 'تفسير بالمأثور', 16: 'سيرة', 17: 'السيرة',
};

const normA = (s) => String(s || '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/[أإآٱ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/ئ/g, 'ي')
  .replace(/ؤ/g, 'و')
  .replace(/ة/g, 'ه')
  .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim();

const STOP = new Set(('من في على عن أن إن أنه إنها أنهم قال قالت قالا قالوا رسول الله ' +
  'صلى عليه وسلم يا أيها هذا هذه ذلك تلك ما لا لم لن هو هي هم كان كانت يكون ' +
  'إلى مع أو ثم قد كل بعض بن ابن أبو أبي أم تعالى عنه عنها منهم فيه فيها عليه ' +
  'عليها أنا أنت نحن الذي التي الذين وأيضا حتى بين بعد قبل يوم نبي النبي ' +
  'رضي الله عنهما عنها').split(/\s+/).filter(Boolean));

const normWords = (s) => normA(s).split(/\s+/)
  .filter((w) => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w));

function pickLeaf(T, book, id, dir) {
  const rows = q(`select MainID id, trim(Tarf) tarf, Content content from ${T}
                  where BookID = ? and IsLeaf = 1 and MainID ${dir > 0 ? '>' : '<'} ?
                  order by MainID ${dir > 0 ? 'asc' : 'desc'} limit 60`, book, id);
  for (const r of rows) {
    if (normA(r.content) !== normA(r.tarf)) return { id: r.id, tarf: r.tarf };
  }
  return null;
}

function ftsQuery(term) {
  return normA(term).split(/\s+/).filter(Boolean)
    .slice(0, 16)
    .map((w) => '"' + w.replace(/"/g, '""') + '"*').join(' ');
}

/**
 * Find textually parallel matns.  The shipped HMatnComparison tables are not
 * aligned with BookTOC_Hadith in this data set, so we derive parallels from
 * the actual matn text instead of showing unrelated rows.
 */
function findParallels(id, limit = 40) {
  const src = one(`select MainID id, BookID book, IsLeaf isLeaf, Tarf tarf, Content content
                   from BookTOC_Hadith where MainID = ?`, id);
  if (!src || Number(src.isLeaf) !== 1) return [];
  const bodyRow = one('select body from matn_fts where id = ?', id);
  const body = bodyRow?.body || normA(`${src.tarf || ''} ${src.content || ''}`);
  const A = new Set(normWords(body));
  if (A.size < 3) return [];
  const terms = [];
  for (const w of [...normWords(src.tarf), ...[...A].sort((a, b) => b.length - a.length)]) {
    if (!terms.includes(w)) terms.push(w);
    if (terms.length >= 14) break;
  }
  if (!terms.length) return [];
  const fq = terms.map((w) => `"${w.replace(/"/g, '""')}"`).join(' OR ');
  let cands = [];
  try {
    cands = q(`select id, body from matn_fts where matn_fts match ? order by rank limit 320`, fq);
  } catch { return []; }
  const minInter = A.size < 12 ? 2 : 3;
  const minScore = A.size < 12 ? 0.28 : 0.12;
  const scored = [];
  for (const c of cands) {
    if (Number(c.id) === Number(id)) continue;
    const B = new Set(normWords(c.body));
    let inter = 0;
    for (const w of A) if (B.has(w)) inter++;
    if (inter < minInter) continue;
    const dice = (2 * inter) / (A.size + B.size);
    if (dice < minScore) continue;
    scored.push({ id: Number(c.id), score: dice, shared: inter });
  }
  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, Math.max(limit, 100));
  if (!top.length) return [];
  const ids = top.map((x) => x.id);
  const meta = q(`
    select h.MainID id, h.BookID bookId, coalesce(trim(b.Title),'') bookTitle,
           trim(h.BookName) bookName, trim(h.Tarf) tarf, trim(h.TarqeemHarf) number,
           h.PageNum page, h.PartNum part
    from BookTOC_Hadith h left join Book b on b.ID = h.BookID
    where h.MainID in (${ids.map(() => '?').join(',')})`, ...ids);
  const mm = new Map(meta.map((r) => [Number(r.id), r]));
  return top.map((x) => {
    const m = mm.get(x.id) || {};
    const score = Number(x.score.toFixed(3));
    return {
      ...m, id: x.id, score, shared: x.shared,
      label: score >= 0.75 ? 'بلفظه' : score >= 0.45 ? 'بمثله'
        : score >= 0.22 ? 'بنحوه' : 'بمعناه',
    };
  }).filter((x) => x.id).slice(0, limit);
}

const routes = {
  '/api/stats': () => {
    const books = one('select count(*) n from Book').n;
    const authors = one('select count(*) n from Authors').n;
    const hadith = one('select count(*) n from BookTOC_Hadith').n;
    const services = one('select count(*) n from BookTOC_Services').n;
    const leaves = one('select count(*) n from BookTOC_Hadith where IsLeaf = 1').n;
    const fts = one("select count(*) n from sqlite_master where name='hadith_fts'").n;
    return { books, authors, hadith, services, leaves, fts };
  },

  '/api/books': () => q(`
    select h.BookID id,
           trim((select BookName from BookTOC_Hadith t where t.BookID = h.BookID
                  group by BookName order by count(*) desc limit 1)) title,
           count(*) total, sum(IsLeaf) hadiths
    from BookTOC_Hadith h group by h.BookID order by h.BookID`).map((r) => ({
      ...r,
      title: r.title || `كتاب ${r.id}`,
      hadiths: Number(r.hadiths || 0),
    })),

  '/api/authors': () => q(`
    select a.ID id, a.Name name, a.ShortName shortName, a.DeathDate deathDate,
           (select count(*) from Book b where b.AuthorID = a.ID) books
    from Authors a order by a.ID`).map((r) => ({ ...r, name: trim(r.name), shortName: trim(r.shortName) })),

  '/api/services': () => q(`
    select s.BookID id,
           trim((select BookName from BookTOC_Services t where t.BookID = s.BookID
                  group by BookName order by count(*) desc limit 1)) title,
           count(*) total, sum(s.IsLeaf) leaves
    from BookTOC_Services s
    group by s.BookID order by s.BookID`).map((r) => ({
      ...r, title: r.title || `كتاب ${r.id}`, leaves: Number(r.leaves || 0),
    })),

  '/api/service/:id/children': (id, params) => {
    const parent = Number(params.get('parent') || 0);
    return q(`
      select MainID id, ID ord, ParentID parent, IsLeaf isLeaf,
             LeftValue l, RightValue r,
             trim(SectionText) section, trim(ChapterText) chapter,
             PageNum page, PartNum part, trim(Tarf) tarf
      from BookTOC_Services
      where BookID = ? and (ParentID = ? or (? = 0 and ParentID = -1))
      order by MainID`, id, parent, parent);
  },

  '/api/service/item/:id': (id) => {
    const it = one(`
      select MainID id, BookID book, trim(BookName) bookName, ParentID parent,
             IsLeaf isLeaf, IsParagraph isParagraph,
             trim(SectionText) section, trim(ChapterText) chapter,
             PageNum page, PartNum part, trim(Tarf) tarf, Content content
      from BookTOC_Services where MainID = ?`, id);
    if (!it) return null;
    const nb = pickLeaf('BookTOC_Services', it.book, id, 1);
    const pv = pickLeaf('BookTOC_Services', it.book, id, -1);
    return { ...it, next: nb || null, prev: pv || null };
  },

  '/api/chapter/:id': (id, params) => {
    const kind = params.get('kind') === 'service' ? 'service' : 'hadith';
    const T = kind === 'service' ? 'BookTOC_Services' : 'BookTOC_Hadith';
    const num = kind === 'service' ? "''" : 'trim(TarqeemHarf)';
    const it = one(`
      select MainID id, BookID book, trim(BookName) bookName, ParentID parent,
             IsLeaf isLeaf, trim(SectionText) section, trim(ChapterText) chapter,
             PageNum page, PartNum part, trim(Tarf) tarf,
             ${num} number, Content content
      from ${T} where MainID = ?`, id);
    if (it.section) it.section = it.section.trim();
    if (it.chapter) it.chapter = it.chapter.trim();
    if (!it) return null;
    const pidx = kind === 'service' ? 'ix_srv_parent' : 'ix_had_parent';
    const cte = `with recursive sub(id) as (
        select MainID from ${T} where MainID = ?
        union all
        select t.MainID from ${T} t indexed by ${pidx}
          join sub s on t.ParentID = s.id and t.BookID = ?
      )`;
    const items = q(`${cte}
      select MainID id, ${num} number, PageNum page, PartNum part,
             trim(SectionText) section, trim(ChapterText) chapter,
             trim(Tarf) tarf, Content content
      from ${T} where MainID in (select id from sub) and MainID <> ?
        and length(Content) > 0
      order by MainID limit 800`, id, it.book, id);
    if (!it.section || !it.chapter) {
      const m = items.find((x) => (x.section || '').trim() || (x.chapter || '').trim());
      if (m) {
        if (!it.section) it.section = (m.section || '').trim();
        if (!it.chapter) it.chapter = (m.chapter || '').trim();
      }
    }
    const nx = one(`select MainID id, trim(Tarf) tarf from ${T}
                    where BookID = ? and IsLeaf = 0 and MainID > ?
                    order by MainID limit 1`, it.book, it.id);
    const pv = one(`select MainID id, trim(Tarf) tarf from ${T}
                    where BookID = ? and IsLeaf = 0 and MainID < ?
                    order by MainID desc limit 1`, it.book, it.id);
    return { ...it, kind, items, next: nx || null, prev: pv || null };
  },

  /* ---------------- services attached to one hadith ---------------- */
  '/api/hadith/:id/services': (id) => {
    const it = one(`
      select MainID id, BookID book, trim(BookName) bookName, trim(Tarf) tarf,
             trim(TarqeemHarf) number, PageNum page, PartNum part, Content content
      from BookTOC_Hadith where MainID = ?`, id);
    if (!it) return null;

    const st = one('select * from HadithServicesState where HadithMainID = ?', id) || {};

    const takhrijBooks = q(`
      select t.BookID bookId, coalesce(trim(b.Title),'') title,
             coalesce(trim(a.Name),'') author, coalesce(trim(a.DeathDate),'') death,
             count(*) n
      from HTakhreeg t
      left join Book b on b.ID = t.BookID
      left join Authors a on a.ID = b.AuthorID
      where t.HadithMainID = ?
      group by t.BookID order by n desc, t.BookID`, id);

    /* Parallels are computed from the actual matn text (see findParallels). */
    const parallels = findParallels(id, 80);
    const takhrijItems = parallels;

    const judgments = q(`
      select js.Say say, coalesce(trim(s.Name),'') scientist, js.ID sayId,
             (select jl.ServiceMainID from HadithJudgmentLinks jl
               where jl.SayID = js.ID limit 1) sid
      from HadithJudgmentHits h
      join HadithJudgmentSays js on js.ID = h.SayID
      left join HadithJudgmentScientists s on s.ID = js.ScientistID
      where h.HadithMainID = ? order by js.ID limit 40`, id);

    const rawLinks = q(`
      select hs.TypeID type, coalesce(t.Name,'') typeName, hs.ServiceMainID sid,
             s.BookID bookId, trim(s.BookName) bookName, trim(s.Tarf) tarf,
             s.PageNum page, s.PartNum part, substr(s.Content,1,1400) content
      from HadithsServices hs
      join BookTOC_Services s on s.MainID = hs.ServiceMainID
      left join HadithsServicesTypes t on t.ID = hs.TypeID
      where hs.HadithMainID = ?
      order by hs.TypeID, s.MainID limit 260`, id);
    const seen = new Set();
    const links = rawLinks.filter((x) => (seen.has(x.sid) ? false : (seen.add(x.sid), true)));
    const groupMap = new Map();
    for (const x of links) {
      let g = groupMap.get(x.type);
      if (!g) {
        g = { type: x.type, title: x.typeName || TYPE_LABEL[x.type] || 'خدمة', items: [] };
        groupMap.set(x.type, g);
      }
      g.items.push({
        sid: x.sid, bookId: x.bookId, bookName: x.bookName, tarf: x.tarf,
        page: x.page, part: x.part, snippet: plain(x.content).slice(0, 420),
      });
    }

    const sanads = q(`
      select ah.SanadID id, ah.SanadType stype,
             coalesce(a.SandRwah,'') rawis, coalesce(a.SandTypes,'') types,
             coalesce(a.HadithsCount,0) hcount
      from AsanedHadiths ah left join Asaned a on a.ID = ah.SanadID
      where ah.HadithMainID = ? order by ah.SanadID limit 20`, id);
    const rawyIds = new Set();
    for (const s of sanads) {
      s.ids = String(s.rawis).split(/\s+/).filter((x) => /^\d+$/.test(x)).map(Number).filter(Boolean);
      s.ids.forEach((x) => rawyIds.add(x));
    }
    const ids = [...rawyIds];
    const nounMap = new Map();
    if (ids.length) {
      const canon = [...new Set(ids.map((x) => x - 1).filter((x) => x > 0))];
      for (let i = 0; i < canon.length; i += 800) {
        const chunk = canon.slice(i, i + 800);
        for (const n of q(`select ID, Name, Kunia, DeathYear from Nouns
                           where ID in (${chunk.map(() => '?').join(',')})`, ...chunk))
          nounMap.set(n.ID, n);
      }
    }
    const atMap = new Map(q('select ID, Text from AsanedTypes').map((r) => [r.ID, r.Text]));
    for (const s of sanads) {
      s.chain = s.ids.map((x) => {
        const n = nounMap.get(x - 1);
        return { id: x - 1, name: trim(n?.Name) || `راوٍ ${x}`,
                 kunia: trim(n?.Kunia), death: trim(n?.DeathYear) };
      });
      s.typeNames = String(s.types).split(/\s+/).filter(Boolean)
        .map((x) => atMap.get(Number(x)) || '').filter(Boolean);
      delete s.rawis; delete s.types; delete s.ids;
    }

    const subjects = q(`
      select s.ID id, trim(s.SubjectTitle) title
      from SubjectHit sh join Subject s on s.ID = sh.SubjectID
      where sh.ParagraphMainID = ? group by s.ID order by s.ID limit 60`, id);

    const comparisons = parallels;
    const shawahedItems = parallels.filter((r) => Number(r.bookId) !== Number(it.book));
    const shawahed = Math.max(
      one('select count(*) n from HadithShawahed where HadithMainID = ?', id).n,
      shawahedItems.length,
    );
    const modrag = one('select count(*) n from HadithModrag where HadithMainID = ?', id).n;
    const compound = q(`select ID id, Matn matn, AsanedComp asaned
                        from HCompoundMatn where HadithMainID = ? limit 3`, id);

    return {
      ...it, state: st, takhrijBooks, takhrijItems, parallels, judgments,
      groups: [...groupMap.values()], isnads: sanads, subjects, comparisons,
      shawahed, shawahedItems, modrag: modrag > 0, compound,
    };
  },

  /* narrator card by canonical Nouns id */
  '/api/rawy/:id': (id) => {
    const n = one('select * from Nouns where ID = ?', id);
    if (!n) return null;
    let translations = q(`
      select nt.ServiceMainID sid, s.BookID bookId, trim(s.BookName) bookName,
             trim(s.Tarf) tarf, s.PageNum page, s.PartNum part, substr(s.Content,1,600) content
      from NounsTranslation nt join BookTOC_Services s on s.MainID = nt.ServiceMainID
      where nt.NounID = ? limit 20`, id);
    if (translations.length) {
      const key = normA(n.Name);
      const matched = translations.filter((r) => {
        const t = normA(r.tarf);
        return t && key && (t.includes(key) || (t.length >= 6 && key.includes(t)));
      });
      if (matched.length) translations = matched;
    }
    const says = q(`
      select ns.ID id, ns.Say say, coalesce(trim(nsc.ScientistName),'') scientist,
             (select l.ServiceMainID from NounsScientistsSaysLinks l
               where l.SayID = ns.ID limit 1) sid
      from NounsScientistsSays ns
      left join NounsScientists nsc on nsc.ID = ns.NScientistID
      where ns.RawyID = ? order by ns.SaySort, ns.ID limit 40`, id);
    const garh = q(`
      select g.Text text, g.IsTaqreeb taqreeb, gl.SayID sayId
      from NounsGarhLinks gl join NounsGarh g on g.ID = gl.GarhID
      where gl.RawyID = ? order by g.Sort limit 30`, id);
    const shuyukh = q(`
      select n.ID id, trim(n.Name) name, trim(n.DeathYear) death, st.HadithsCount count
      from NounsShyoukhTalamize st join Nouns n on n.ID = st.ShyoukhID
      where st.RawyID = ? order by st.HadithsCount desc, n.ID limit 40`, id);
    const talamiz = q(`
      select n.ID id, trim(n.Name) name, trim(n.DeathYear) death, st.HadithsCount count
      from NounsShyoukhTalamize st join Nouns n on n.ID = st.RawyID
      where st.ShyoukhID = ? order by st.HadithsCount desc, n.ID limit 40`, id);
    const books = q(`
      select nb.BookID bookId, coalesce(trim(b.Title),'') title
      from NounsBooks nb left join Book b on b.ID = nb.BookID
      where nb.RawyID = ? order by nb.BookID`, id);
    return { ...n, translations, says, garh, shuyukh, talamiz, books };
  },

  /* inline narrator link: original link id is canonical Nouns id + 1 */
  '/api/rawy/link/:link': (link, params) => {
    const name = trim(params.get('name'));
    const candidates = [Number(link) - 1, Number(link), Number(link) + 1];
    const rows = q(`select ID, Name, Kunia, DeathYear, HadithsCount from Nouns
                    where ID in (${candidates.map(() => '?').join(',')})`, ...candidates);
    if (!rows.length) return null;
    let pick = rows.find((r) => r.ID === Number(link) - 1) || rows[0];
    if (name) {
      const nn = normA(name);
      const scored = rows.map((r) => {
        const rn = normA(r.Name);
        let score = 0;
        if (rn === nn) score += 100;
        if (rn.includes(nn) || nn.includes(rn)) score += 30;
        const a = new Set(nn.split(' ').filter(Boolean));
        const b = new Set(rn.split(' ').filter(Boolean));
        for (const w of a) if (b.has(w)) score += 4;
        return { r, score };
      }).sort((a, b) => b.score - a.score);
      if (scored[0].score > 0) pick = scored[0].r;
    }
    const full = routes['/api/rawy/:id'](pick.ID);
    return { ...full, link: Number(link), matched: pick.ID };
  },

  /* inline proper-name link (IndexItem / Nouns fallbacks) */
  '/api/alam/:id': (id, params) => {
    const name = trim(params.get('name'));
    const cand = [Number(id), Number(id) - 1, Number(id) + 1];
    const items = q(`select ID id, Title title, IndexID indexId from IndexItem
                     where ID in (${cand.map(() => '?').join(',')})`, ...cand);
    let pick = items.find((x) => x.id === Number(id)) || items[0] || null;
    if (name && items.length) {
      const nn = normA(name);
      const scored = items.map((x) => {
        const tt = normA(x.title);
        let score = 0;
        if (tt === nn) score += 100;
        if (tt.includes(nn) || nn.includes(tt)) score += 30;
        for (const w of nn.split(' ').filter(Boolean)) if (tt.split(' ').includes(w)) score += 4;
        return { x, score };
      }).sort((a, b) => b.score - a.score);
      if (scored[0].score > 0) pick = scored[0].x;
    }
    return { link: Number(id), item: pick, candidates: items };
  },

  /* gharib word / place from the lexical index */
  '/api/gharib/:link': (link) => {
    const rows = q('select * from LexiconItems where LinkID = ? or ID = ? order by (LinkID = ?) desc, ID limit 12',
      link, link, link);
    if (!rows.length) return { link: Number(link), item: null, path: [], descr: [] };
    const item = rows.find((r) => Number(r.LinkID) === Number(link)) || rows[0];
    const root3 = (s) => normA(s).replace(/^ال/, '').slice(0, 3);
    const want = root3(item.Text);
    let descr = q(`
      select ld.LexiconItemID lid, ld.DescrpMainID sid, s.BookID bookId,
             trim(s.BookName) bookName, trim(s.Tarf) tarf,
             s.PageNum page, s.PartNum part, substr(s.Content,1,2400) content
      from LexiconDescrp ld join BookTOC_Services s on s.MainID = ld.DescrpMainID
      where ld.LexiconItemID = ? order by ld.DescrpMainID limit 12`, item.ID)
      .filter((d) => root3(d.tarf) === want || normA(d.content).includes(want));
    /* No usable direct entry: locate the lexicon headword itself. */
    if (!descr.length && item.Text) {
      try {
        const fq = ftsQuery(item.Text);
        if (fq) {
          descr = q(`
            select s.MainID sid, s.BookID bookId, trim(s.BookName) bookName,
                   trim(s.Tarf) tarf, s.PageNum page, s.PartNum part,
                   substr(s.Content,1,2400) content
            from service_fts f join BookTOC_Services s on s.MainID = f.id
            where service_fts match ? and s.BookID in (78,79,80,95)
              and s.IsLeaf = 0 and length(s.Content) > 20
            order by rank limit 4`, fq);
        }
      } catch { /* ignore FTS errors */ }
    }
    /* LexiconDescrp may point at a short title leaf; the full definition is
       the following heading (IsLeaf = 0) in the same service book. */
    for (const d of descr) {
      if (String(d.content || '').length > 20) continue;
      const next = one(`select MainID sid, trim(Tarf) tarf, Content content
                        from BookTOC_Services
                        where BookID = ? and MainID > ? and IsLeaf = 0
                        order by MainID limit 1`, d.bookId, d.sid);
      if (next && Number(next.sid) <= Number(d.sid) + 3 && String(next.content || '').length > 20) {
        d.sid = next.sid; d.tarf = next.tarf; d.content = next.content;
      }
    }
    const path = [];
    let pid = item.ParentID;
    for (let i = 0; i < 8 && pid; i++) {
      const p = one('select ID, Text, ParentID from LexiconItems where ID = ?', pid);
      if (!p) break;
      path.unshift({ id: p.ID, text: trim(p.Text) });
      pid = p.ParentID;
    }
    return { link: Number(link), item: { id: item.ID, text: trim(item.Text),
             lexiconId: item.LexiconID, linkId: item.LinkID }, path,
             descr: descr.slice(0, 8) };
  },

  /* Quran verse + tafsir / readings */
  '/api/ayah/:id': (id) => {
    const a = one(`select a.ID id, a.SoraID soraId, a.AyaNum aya, a.Text text,
                          a.HasTafsser hasTafsir, a.HasQera hasQera,
                          coalesce(trim(s.Name),'') sura
                   from QuranAyat a left join QuranSoar s on s.ID = a.SoraID
                   where a.ID = ?`, id);
    if (!a) return null;
    const tafsir = q(`
      select d.ServiceMainID sid, s.BookID bookId, trim(s.BookName) bookName,
             s.PageNum page, s.PartNum part, substr(s.Content,1,2400) content
      from QuranAyatDescrp d join BookTOC_Services s on s.MainID = d.ServiceMainID
      where d.ID = ? limit 6`, id);
    const qeraat = q(`
      select qk.ServiceMainID sid, trim(s.BookName) bookName, substr(s.Content,1,1200) content
      from QuranAyatKerat qk join BookTOC_Services s on s.MainID = qk.ServiceMainID
      where qk.AyaID = ? limit 6`, id);
    return { ...a, tafsir, qeraat };
  },

  /* printed page containing a hadith */
  '/api/page/:id': (id) => {
    const it = one(`select MainID id, BookID book, trim(BookName) bookName,
                           trim(Tarf) tarf, trim(TarqeemHarf) number,
                           PageNum page, PartNum part
                    from BookTOC_Hadith where MainID = ?`, id);
    if (!it) return null;
    const pg = one('select * from Pages where MainID = ? limit 1', id);
    if (!pg) return { ...it, pageId: null, items: [], nextPage: null, prevPage: null };
    const items = q(`
      select h.MainID id, trim(h.Tarf) tarf, trim(h.TarqeemHarf) number,
             h.IsLeaf isLeaf, h.Content content
      from Pages p join BookTOC_Hadith h on h.MainID = p.MainID
      where p.PageID = ? and h.BookID = ? and p.PartNum = ?
      order by h.MainID limit 160`, pg.PageID, it.book, pg.PartNum);
    const pageInfo = (pid) => {
      if (!pid) return null;
      const r = one(`select p.PageID pageId, p.PageNum page, p.PartNum part,
                            (select h2.MainID from Pages p2 join BookTOC_Hadith h2 on h2.MainID=p2.MainID
                              where p2.PageID=p.PageID and h2.BookID=? order by h2.MainID limit 1) firstId
                     from Pages p join BookTOC_Hadith h on h.MainID=p.MainID
                     where p.PageID=? and h.BookID=? limit 1`, it.book, pid, it.book);
      return r || null;
    };
    return { ...it, pageId: pg.PageID, items,
             nextPage: pageInfo(pg.NextPageID), prevPage: pageInfo(pg.PrevPageID) };
  },

  '/api/rawysearch': (_, params) => {
    const term = trim(params.get('q'));
    if (term.length < 2) return { term, results: [] };
    const like = `%${term}%`;
    return { term, results: q(`
      select ID id, trim(Name) name, trim(Kunia) kunia, trim(Tabaqa) tabaqa,
             trim(DeathYear) death, HadithsCount count
      from Nouns where IsRawy = 1 and (Name like ? or AbbName like ? or Kunia like ?)
      order by HadithsCount desc, ID limit 80`, like, like, like) };
  },

  '/api/books/:id/definitions': (id) => {
    const b = one('select * from Book where ID = ?', id);
    if (!b) return null;
    const a = one('select * from Authors where ID = ?', b.AuthorID);
    return { ...b, author: a || null };
  },

  '/api/definitions': () => q(`
    select b.ID id, trim(b.Title) title, trim(a.Name) author, trim(a.DeathDate) death,
           trim(b.Summary) summary, b.Print1Edition p1, b.Print2Edition p2,
           b.PartPageEdition pages
    from Book b left join Authors a on a.ID = b.AuthorID order by b.ID`),

  '/api/statsfull': () => ({
    books: one('select count(*) n from Book').n,
    authors: one('select count(*) n from Authors').n,
    hadiths: one('select count(*) n from BookTOC_Hadith').n,
    leaves: one('select count(*) n from BookTOC_Hadith where IsLeaf=1').n,
    services: one('select count(*) n from BookTOC_Services').n,
    narrators: one('select count(*) n from Nouns where IsRawy=1').n,
    subjects: one('select count(*) n from Subject').n,
    judgments: one('select count(*) n from HadithJudgmentSays').n,
    takhrij: one('select count(*) n from HTakhreeg').n,
    sanads: one('select count(*) n from Asaned').n,
  }),

  '/api/subject/:id': (id) => {
    const s = one('select ID id, trim(SubjectTitle) title from Subject where ID = ?', id);
    const items = q(`
      select distinct h.MainID id, trim(h.Tarf) tarf, trim(h.BookName) bookName,
             trim(h.TarqeemHarf) number, h.BookID book
      from SubjectHit sh join BookTOC_Hadith h on h.MainID = sh.ParagraphMainID
      where sh.SubjectID = ? order by h.MainID limit 250`, id);
    return { ...s, items };
  },

  '/api/compare': (_, params) => {
    const book = Number(params.get('book') || 0);
    const others = (params.get('others') || '').split(',').map(Number).filter(Boolean);
    const mode = params.get('mode') === 'unique' ? 'unique' : 'common';
    if (!book || !others.length) return { groups: [], mode };
    const all = [book, ...others];
    const ph = all.map(() => '?').join(',');
    const keys = mode === 'common'
      ? q(`select distinct mk.key key
           from matn_keys mk join BookTOC_Hadith h on h.MainID = mk.id
           where h.BookID = ? and mk.key <> ''
             and mk.key in (select mk2.key from matn_keys mk2
                            join BookTOC_Hadith h2 on h2.MainID = mk2.id
                            where h2.BookID in (${others.map(() => '?').join(',')}))
           order by mk.key limit 120`, book, ...others)
      : q(`select distinct mk.key key
           from matn_keys mk join BookTOC_Hadith h on h.MainID = mk.id
           where h.BookID = ? and mk.key <> ''
             and mk.key not in (select mk2.key from matn_keys mk2
                                join BookTOC_Hadith h2 on h2.MainID = mk2.id
                                where h2.BookID in (${others.map(() => '?').join(',')}))
           order by mk.key limit 120`, book, ...others);
    const out = [];
    for (const k of keys) {
      const rows = q(`
        select h.MainID id, h.BookID bookId, coalesce(trim(b.Title),'') title,
               trim(h.Tarf) tarf, trim(h.TarqeemHarf) number, h.PageNum page, h.PartNum part
        from matn_keys mk join BookTOC_Hadith h on h.MainID = mk.id
        left join Book b on b.ID = h.BookID
        where mk.key = ? and h.BookID in (${ph})
        order by h.BookID, h.MainID`, k.key, ...all);
      if (!rows.length) continue;
      const seen = new Set();
      const books = rows.filter((r) => (seen.has(r.bookId) ? false : (seen.add(r.bookId), true)));
      out.push({ key: k.key, rows: books.slice(0, 8) });
    }
    return { mode, book, others, groups: out };
  },

  '/api/book/:id': (id) => {
    const book = one('select * from Book where ID = ?', id);
    if (!book) return null;
    const authors = one('select Name, ShortName, Information from Authors where ID = ?', book.AuthorID);
    const stats = one(`select count(*) total, sum(IsLeaf) leafs
                       from BookTOC_Hadith where BookID = ?`, id);
    return { ...book, authorName: trim(authors?.Name), authorShort: trim(authors?.ShortName),
             authorInfo: authors?.Information, stats };
  },

  '/api/book/:id/children': (id, params) => {
    const parent = Number(params.get('parent') || 0);
    return q(`
      select MainID id, ID ord, ParentID parent, IsLeaf isLeaf,
             LeftValue l, RightValue r,
             trim(SectionText) section, trim(ChapterText) chapter,
             trim(TarqeemHarf) number, PageNum page, PartNum part,
             trim(Tarf) tarf, trim(BooksTakhreej) takhreej
      from BookTOC_Hadith
      where BookID = ? and (ParentID = ? or (? = 0 and ParentID = -1))
      order by MainID`, id, parent, parent);
  },

  '/api/item/:id': (id) => {
    const it = one(`
      select MainID id, BookID book, trim(BookName) bookName, ParentID parent,
             IsLeaf isLeaf, IsParagraph isParagraph,
             trim(SectionText) section, trim(ChapterText) chapter,
             trim(TarqeemHarf) number, trim(TarqeemMatboa1) printed1,
             trim(TarqeemMatboa2) printed2, PageNum page, PartNum part,
             trim(BooksTakhreej) takhreej, trim(Tarf) tarf,
             Content content, LeftValue l, RightValue r
      from BookTOC_Hadith where MainID = ?`, id);
    if (!it) return null;
    const nb = pickLeaf('BookTOC_Hadith', it.book, id, 1);
    const pv = pickLeaf('BookTOC_Hadith', it.book, id, -1);
    return { ...it, next: nb || null, prev: pv || null };
  },

  '/api/search': (_, params) => {
    const term = trim(params.get('q'));
    const scope = params.get('scope') || 'all';
    if (term.length < 2) return { term, results: [] };
    const hasFts = (n) => one("select count(*) n from sqlite_master where name=?", n).n > 0;
    const out = [];

    if (scope !== 'service' && hasFts('hadith_fts')) {
      try {
        const rows = q(`select f.id, snippet(hadith_fts, 1, '[[[', ']]]', '…', 22) snip
                        from hadith_fts f where hadith_fts match ? order by rank limit 60`, ftsQuery(term));
        if (rows.length) {
          const ids = rows.map((r) => r.id);
          const meta = q(`select MainID id, BookID book, trim(BookName) bookName,
                                 trim(SectionText) section, trim(ChapterText) chapter,
                                 IsLeaf isLeaf, trim(TarqeemHarf) number, PageNum page
                          from BookTOC_Hadith where MainID in (${ids.map(() => '?').join(',')})`, ...ids);
          const byId = new Map(meta.map((m) => [m.id, m]));
          for (const r of rows) out.push({ kind: 'hadith', ...r, ...(byId.get(r.id) || {}) });
        }
      } catch (e) { /* ignore */ }
    }

    if (scope !== 'hadith' && hasFts('service_fts')) {
      try {
        const rows = q(`select f.id, snippet(service_fts, 1, '[[[', ']]]', '…', 22) snip
                        from service_fts f where service_fts match ? order by rank limit 60`, ftsQuery(term));
        if (rows.length) {
          const ids = rows.map((r) => r.id);
          const meta = q(`select MainID id, BookID book, trim(BookName) bookName,
                                 trim(SectionText) section, trim(ChapterText) chapter,
                                 IsLeaf isLeaf, PageNum page
                          from BookTOC_Services where MainID in (${ids.map(() => '?').join(',')})`, ...ids);
          const byId = new Map(meta.map((m) => [m.id, m]));
          for (const r of rows) out.push({ kind: 'service', ...r, ...(byId.get(r.id) || {}) });
        }
      } catch (e) { /* ignore */ }
    }

    if (!out.length) {
      const like = `%${term}%`;
      if (scope !== 'service') {
        for (const r of q(`select MainID id, BookID book, trim(BookName) bookName,
                                  trim(SectionText) section, trim(ChapterText) chapter,
                                  trim(TarqeemHarf) number, PageNum page,
                                  substr(Content, 1, 220) snip
                           from BookTOC_Hadith where Content like ? order by MainID limit 40`, like))
          out.push({ kind: 'hadith', ...r });
      }
      if (scope !== 'hadith') {
        for (const r of q(`select MainID id, BookID book, trim(BookName) bookName,
                                  trim(SectionText) section, trim(ChapterText) chapter,
                                  PageNum page, substr(Content, 1, 220) snip
                           from BookTOC_Services where Content like ? order by MainID limit 40`, like))
          out.push({ kind: 'service', ...r });
      }
    }
    return { term, results: out };
  },

  '/api/coverage': () => q(`select table_name, field, type, mode, rows
                            from _fields order by table_name, field`),
};

function serveStatic(req, res) {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = path.join(PUBLIC, path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); return res.end('not found');
  }
  const ext = path.extname(file).toLowerCase();
  const types = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.ico': 'image/x-icon',
  };
  const noStore = ['.html', '.js', '.css'].includes(ext);
  res.writeHead(200, {
    'content-type': types[ext] || 'application/octet-stream',
    ...(noStore ? { 'cache-control': 'no-store, must-revalidate' } : {}),
  });
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    if (p.startsWith('/api/')) {
      for (const [pattern, fn] of Object.entries(routes)) {
        const parts = pattern.split('/').filter(Boolean);
        const got = p.split('/').filter(Boolean);
        if (parts.length !== got.length) continue;
        if (!parts.every((s, i) => s.startsWith(':') || s === got[i])) continue;
        let arg = parts.map((s, i) => (s.startsWith(':') ? decodeURIComponent(got[i]) : null))
                       .find((v) => v != null);
        if (arg != null && /^\d+$/.test(arg)) arg = Number(arg);
        const out = fn(arg, url.searchParams);
        return json(res, out ?? { error: 'not found' }, out ? 200 : 404);
      }
      return json(res, { error: 'unknown endpoint' }, 404);
    }
    serveStatic(req, res);
  } catch (e) {
    json(res, { error: String(e.message || e) }, 500);
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`webapp: http://127.0.0.1:${PORT}`);
});
