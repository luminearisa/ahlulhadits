<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;

/**
 * CorpusService — port of the original Node/SQLite query layer to PHP.
 * Reads the read-only SQLite corpus on the "corpus" connection.
 */
class CorpusService
{
    private const TYPE_LABEL = [
        1 => 'الإدراج', 2 => 'الطب النبوي', 3 => 'أمثال الحديث', 4 => 'التواتر',
        5 => 'الشروح', 6 => 'أسباب الورود', 7 => 'تخريج كتب التخريج والعلل',
        8 => 'تخريج رواة', 9 => 'تخريج شروح', 10 => 'أصل', 11 => 'مخالف',
        12 => 'شبهات', 15 => 'تفسير بالمأثور', 16 => 'سيرة', 17 => 'السيرة',
    ];

    public function q(string $sql, array $b = []): array
    {
        return DB::connection('corpus')->select($sql, $b);
    }

    public function one(string $sql, array $b = []): ?object
    {
        $rows = $this->q($sql, $b);

        return $rows[0] ?? null;
    }

    public static function trim(?string $s): string
    {
        return $s === null ? '' : trim($s);
    }

    public static function plain(?string $s): string
    {
        $s = preg_replace('/<[^>]*>/', ' ', (string) $s);
        $s = preg_replace('/&[a-z]+;/i', ' ', (string) $s);
        $s = preg_replace('/[\s\x{00a0}]+/u', ' ', (string) $s);

        return trim((string) $s);
    }

    public static function normA(?string $s): string
    {
        $s = preg_replace('/<[^>]*>/', ' ', (string) $s);
        $s = str_replace(['أ', 'إ', 'آ', 'ٱ'], 'ا', (string) $s);
        $s = str_replace(['ى'], 'ي', (string) $s);
        $s = str_replace(['ئ'], 'ي', (string) $s);
        $s = str_replace(['ؤ'], 'و', (string) $s);
        $s = str_replace(['ة'], 'ه', (string) $s);
        $s = preg_replace('/[\x{064B}-\x{065F}\x{0670}\x{06D6}-\x{06ED}\x{0640}]/u', '', (string) $s);
        $s = preg_replace('/[^\p{L}\p{N}]+/u', ' ', (string) $s);

        return trim((string) $s);
    }

    private static array $stop = [];

    private static function stopWords(): array
    {
        if (! self::$stop) {
            $words = 'من في على عن أن إن أنه إنها أنهم قال قالت قالا قالوا رسول الله '.
                'صلى عليه وسلم يا أيها هذا هذه ذلك تلك ما لا لم لن هو هي هم كان كانت يكون '.
                'إلى مع أو ثم قد كل بعض بن ابن أبو أبي أم تعالى عنه عنها منهم فيه فيها عليه '.
                'عليها أنا أنت نحن الذي التي الذين وأيضا حتى بين بعد قبل يوم نبي النبي '.
                'رضي الله عنهما عنها';
            self::$stop = array_flip(preg_split('/\s+/', trim($words)) ?: []);
        }

        return self::$stop;
    }

    public static function normWords(?string $s): array
    {
        $stop = self::stopWords();
        $parts = preg_split('/\s+/', self::normA($s)) ?: [];
        $out = [];
        foreach ($parts as $w) {
            if (mb_strlen($w) > 2 && ! isset($stop[$w]) && ! preg_match('/^\d+$/', $w)) {
                $out[] = $w;
            }
        }

        return $out;
    }

    public static function ftsQuery(?string $term): string
    {
        $parts = array_slice(array_values(array_filter(preg_split('/\s+/', self::normA($term)) ?: [])), 0, 16);
        $out = [];
        foreach ($parts as $w) {
            $out[] = '"'.str_replace('"', '""', $w).'"*';
        }

        return implode(' ', $out);
    }

    private function pickLeaf(string $T, $book, $id, int $dir): ?array
    {
        $op = $dir > 0 ? '>' : '<';
        $ord = $dir > 0 ? 'asc' : 'desc';
        $rows = $this->q("select MainID id, trim(Tarf) tarf, Content content from {$T}
                          where BookID = ? and IsLeaf = 1 and MainID {$op} ?
                          order by MainID {$ord} limit 60", [$book, $id]);
        foreach ($rows as $r) {
            if (self::normA($r->content) !== self::normA($r->tarf)) {
                return ['id' => $r->id, 'tarf' => $r->tarf];
            }
        }

        return null;
    }

    /* ------------------------------------------------------------------ */
    /* Textually parallel matns (derived from matn_fts, not the raw pairs). */
    /* ------------------------------------------------------------------ */
    public function findParallels($id, int $limit = 40): array
    {
        $src = $this->one('select MainID id, BookID book, IsLeaf isLeaf, Tarf tarf, Content content
                           from BookTOC_Hadith where MainID = ?', [$id]);
        if (! $src || (int) $src->isLeaf !== 1) {
            return [];
        }
        $bodyRow = $this->one('select body from matn_fts where id = ?', [$id]);
        $body = $bodyRow->body ?? self::normA(($src->tarf ?? '').' '.($src->content ?? ''));
        $A = array_values(array_unique(self::normWords($body)));
        if (count($A) < 3) {
            return [];
        }
        $aSet = array_flip($A);
        $terms = [];
        $pre = array_merge(self::normWords($src->tarf), $A);
        usort($pre, fn ($x, $y) => mb_strlen($y) <=> mb_strlen($x));
        foreach ($pre as $w) {
            if (! in_array($w, $terms, true)) {
                $terms[] = $w;
            }
            if (count($terms) >= 14) {
                break;
            }
        }
        if (! $terms) {
            return [];
        }
        $fq = implode(' OR ', array_map(fn ($w) => '"'.str_replace('"', '""', $w).'"', $terms));
        try {
            $cands = $this->q('select id, body from matn_fts where matn_fts match ? order by rank limit 320', [$fq]);
        } catch (\Throwable $e) {
            return [];
        }
        $minInter = count($A) < 12 ? 2 : 3;
        $minScore = count($A) < 12 ? 0.28 : 0.12;
        $scored = [];
        foreach ($cands as $c) {
            if ((int) $c->id === (int) $id) {
                continue;
            }
            $B = array_flip(array_unique(self::normWords($c->body)));
            $inter = 0;
            foreach ($A as $w) {
                if (isset($B[$w])) {
                    $inter++;
                }
            }
            if ($inter < $minInter) {
                continue;
            }
            $dice = (2 * $inter) / (count($A) + count($B));
            if ($dice < $minScore) {
                continue;
            }
            $scored[] = ['id' => (int) $c->id, 'score' => $dice, 'shared' => $inter];
        }
        usort($scored, fn ($a, $b) => $b['score'] <=> $a['score']);
        $top = array_slice($scored, 0, max($limit, 100));
        if (! $top) {
            return [];
        }
        $ids = array_map(fn ($x) => $x['id'], $top);
        $ph = implode(',', array_fill(0, count($ids), '?'));
        $meta = $this->q("
            select h.MainID id, h.BookID bookId, coalesce(trim(b.Title),'') bookTitle,
                   trim(h.BookName) bookName, trim(h.Tarf) tarf, trim(h.TarqeemHarf) number,
                   h.PageNum page, h.PartNum part
            from BookTOC_Hadith h left join Book b on b.ID = h.BookID
            where h.MainID in ({$ph})", $ids);
        $mm = [];
        foreach ($meta as $r) {
            $mm[(int) $r->id] = $r;
        }
        $out = [];
        foreach ($top as $x) {
            $m = $mm[$x['id']] ?? null;
            if (! $m) {
                continue;
            }
            $score = round($x['score'], 3);
            $row = (array) $m;
            $row['id'] = $x['id'];
            $row['score'] = $score;
            $row['shared'] = $x['shared'];
            $row['label'] = $score >= 0.75 ? 'بلفظه' : ($score >= 0.45 ? 'بمثله' : ($score >= 0.22 ? 'بنحوه' : 'بمعنىه'));
            $out[] = $row;
        }

        return array_slice($out, 0, $limit);
    }

    /* ------------------------------------------------------------------ */

    public function stats(): array
    {
        return [
            'books' => (int) $this->one('select count(*) n from Book')->n,
            'authors' => (int) $this->one('select count(*) n from Authors')->n,
            'hadith' => (int) $this->one('select count(*) n from BookTOC_Hadith')->n,
            'services' => (int) $this->one('select count(*) n from BookTOC_Services')->n,
            'leaves' => (int) $this->one('select count(*) n from BookTOC_Hadith where IsLeaf = 1')->n,
            'fts' => (int) $this->one("select count(*) n from sqlite_master where name='hadith_fts'")->n,
        ];
    }

    public function statsfull(): array
    {
        return [
            'books' => (int) $this->one('select count(*) n from Book')->n,
            'authors' => (int) $this->one('select count(*) n from Authors')->n,
            'hadiths' => (int) $this->one('select count(*) n from BookTOC_Hadith')->n,
            'leaves' => (int) $this->one('select count(*) n from BookTOC_Hadith where IsLeaf=1')->n,
            'services' => (int) $this->one('select count(*) n from BookTOC_Services')->n,
            'narrators' => (int) $this->one('select count(*) n from Nouns where IsRawy=1')->n,
            'subjects' => (int) $this->one('select count(*) n from Subject')->n,
            'judgments' => (int) $this->one('select count(*) n from HadithJudgmentSays')->n,
            'takhrij' => (int) $this->one('select count(*) n from HTakhreeg')->n,
            'sanads' => (int) $this->one('select count(*) n from Asaned')->n,
        ];
    }

    public function books(): array
    {
        $rows = $this->q("
            select h.BookID id,
                   trim((select BookName from BookTOC_Hadith t where t.BookID = h.BookID
                          group by BookName order by count(*) desc limit 1)) title,
                   count(*) total, sum(IsLeaf) hadiths
            from BookTOC_Hadith h group by h.BookID order by h.BookID");

        return array_map(function ($r) {
            $a = (array) $r;
            $a['title'] = self::trim($r->title) !== '' ? $r->title : 'كتاب '.$r->id;
            $a['hadiths'] = (int) ($r->hadiths ?? 0);

            return $a;
        }, $rows);
    }

    public function authors(): array
    {
        return $this->q('
            select a.ID id, a.Name name, a.ShortName shortName, a.DeathDate deathDate,
                   (select count(*) from Book b where b.AuthorID = a.ID) books
            from Authors a order by a.ID');
    }

    public function serviceBooks(): array
    {
        $rows = $this->q("
            select s.BookID id,
                   trim((select BookName from BookTOC_Services t where t.BookID = s.BookID
                          group by BookName order by count(*) desc limit 1)) title,
                   count(*) total, sum(s.IsLeaf) leaves
            from BookTOC_Services s
            group by s.BookID order by s.BookID");

        return array_map(function ($r) {
            $a = (array) $r;
            $a['title'] = self::trim($r->title) !== '' ? $r->title : 'كتاب '.$r->id;
            $a['leaves'] = (int) ($r->leaves ?? 0);

            return $a;
        }, $rows);
    }

    public function bookChildren($id, $parent): array
    {
    $id = (int) $id;
        $id = (int) $id;
        $parent = (int) ($parent ?: 0);

        return $this->q('
            select MainID id, ID ord, ParentID parent, IsLeaf isLeaf,
                   LeftValue l, RightValue r,
                   trim(SectionText) section, trim(ChapterText) chapter,
                   trim(TarqeemHarf) number, PageNum page, PartNum part,
                   trim(Tarf) tarf, trim(BooksTakhreej) takhreej
            from BookTOC_Hadith
            where BookID = ? and (ParentID = ? or (? = 0 and ParentID = -1))
            order by MainID', [$id, $parent, $parent]);
    }

    public function serviceChildren($id, $parent): array
    {
    $id = (int) $id;
        $id = (int) $id;
        $parent = (int) ($parent ?: 0);

        return $this->q('
            select MainID id, ID ord, ParentID parent, IsLeaf isLeaf,
                   LeftValue l, RightValue r,
                   trim(SectionText) section, trim(ChapterText) chapter,
                   PageNum page, PartNum part, trim(Tarf) tarf
            from BookTOC_Services
            where BookID = ? and (ParentID = ? or (? = 0 and ParentID = -1))
            order by MainID', [$id, $parent, $parent]);
    }

    public function item($id): ?array
    {
    $id = (int) $id;
        $it = $this->one('
            select MainID id, BookID book, trim(BookName) bookName, ParentID parent,
                   IsLeaf isLeaf, IsParagraph isParagraph,
                   trim(SectionText) section, trim(ChapterText) chapter,
                   trim(TarqeemHarf) number, trim(TarqeemMatboa1) printed1,
                   trim(TarqeemMatboa2) printed2, PageNum page, PartNum part,
                   trim(BooksTakhreej) takhreej, trim(Tarf) tarf,
                   Content content, LeftValue l, RightValue r
            from BookTOC_Hadith where MainID = ?', [$id]);
        if (! $it) {
            return null;
        }
        $out = (array) $it;
        $out['next'] = $this->pickLeaf('BookTOC_Hadith', $it->book, $id, 1);
        $out['prev'] = $this->pickLeaf('BookTOC_Hadith', $it->book, $id, -1);

        return $out;
    }

    public function serviceItem($id): ?array
    {
    $id = (int) $id;
        $it = $this->one('
            select MainID id, BookID book, trim(BookName) bookName, ParentID parent,
                   IsLeaf isLeaf, IsParagraph isParagraph,
                   trim(SectionText) section, trim(ChapterText) chapter,
                   PageNum page, PartNum part, trim(Tarf) tarf, Content content
            from BookTOC_Services where MainID = ?', [$id]);
        if (! $it) {
            return null;
        }
        $out = (array) $it;
        $out['next'] = $this->pickLeaf('BookTOC_Services', $it->book, $id, 1);
        $out['prev'] = $this->pickLeaf('BookTOC_Services', $it->book, $id, -1);

        return $out;
    }

    public function chapter($id, $kind): ?array
    {
    $id = (int) $id;
        $kind = $kind === 'service' ? 'service' : 'hadith';
        $T = $kind === 'service' ? 'BookTOC_Services' : 'BookTOC_Hadith';
        $num = $kind === 'service' ? "''" : 'trim(TarqeemHarf)';
        $it = $this->one("
            select MainID id, BookID book, trim(BookName) bookName, ParentID parent,
                   IsLeaf isLeaf, trim(SectionText) section, trim(ChapterText) chapter,
                   PageNum page, PartNum part, trim(Tarf) tarf,
                   {$num} number, Content content
            from {$T} where MainID = ?", [$id]);
        if (! $it) {
            return null;
        }
        $pidx = $kind === 'service' ? 'ix_srv_parent' : 'ix_had_parent';
        $cte = "with recursive sub(id) as (
            select MainID from {$T} where MainID = ?
            union all
            select t.MainID from {$T} t indexed by {$pidx}
              join sub s on t.ParentID = s.id and t.BookID = ?
        )";
        $items = $this->q("{$cte}
            select MainID id, {$num} number, PageNum page, PartNum part,
                   trim(SectionText) section, trim(ChapterText) chapter,
                   trim(Tarf) tarf, Content content
            from {$T} where MainID in (select id from sub) and MainID <> ?
              and length(Content) > 0
            order by MainID limit 800", [$id, $it->book, $id]);

        $out = (array) $it;
        if (! self::trim($it->section) || ! self::trim($it->chapter)) {
            foreach ($items as $m) {
                if (self::trim($m->section) !== '' || self::trim($m->chapter) !== '') {
                    if (! self::trim($out['section'])) {
                        $out['section'] = self::trim($m->section);
                    }
                    if (! self::trim($out['chapter'])) {
                        $out['chapter'] = self::trim($m->chapter);
                    }
                    break;
                }
            }
        }
        $out['kind'] = $kind;
        $out['items'] = $items;
        $out['next'] = $this->one("select MainID id, trim(Tarf) tarf from {$T}
                                   where BookID = ? and IsLeaf = 0 and MainID > ?
                                   order by MainID limit 1", [$it->book, $it->id]);
        $out['prev'] = $this->one("select MainID id, trim(Tarf) tarf from {$T}
                                   where BookID = ? and IsLeaf = 0 and MainID < ?
                                   order by MainID desc limit 1", [$it->book, $it->id]);
        if ($out['next'] === null) {
            unset($out['next']);
        }
        if ($out['prev'] === null) {
            unset($out['prev']);
        }
        $out['next'] ??= null;
        $out['prev'] ??= null;

        return $out;
    }

    public function hadithServices($id): ?array
    {
    $id = (int) $id;
        $it = $this->one('
            select MainID id, BookID book, trim(BookName) bookName, trim(Tarf) tarf,
                   trim(TarqeemHarf) number, PageNum page, PartNum part, Content content
            from BookTOC_Hadith where MainID = ?', [$id]);
        if (! $it) {
            return null;
        }

        $st = $this->one('select * from HadithServicesState where HadithMainID = ?', [$id]) ?? new \stdClass;

        $takhrijBooks = $this->q("
            select t.BookID bookId, coalesce(trim(b.Title),'') title,
                   coalesce(trim(a.Name),'') author, coalesce(trim(a.DeathDate),'') death,
                   count(*) n
            from HTakhreeg t
            left join Book b on b.ID = t.BookID
            left join Authors a on a.ID = b.AuthorID
            where t.HadithMainID = ?
            group by t.BookID order by n desc, t.BookID", [$id]);

        $parallels = $this->findParallels($id, 80);

        $judgments = $this->q("
            select js.Say say, coalesce(trim(s.Name),'') scientist, js.ID sayId,
                   (select jl.ServiceMainID from HadithJudgmentLinks jl
                     where jl.SayID = js.ID limit 1) sid
            from HadithJudgmentHits h
            join HadithJudgmentSays js on js.ID = h.SayID
            left join HadithJudgmentScientists s on s.ID = js.ScientistID
            where h.HadithMainID = ? order by js.ID limit 40", [$id]);

        $rawLinks = $this->q("
            select hs.TypeID type, coalesce(t.Name,'') typeName, hs.ServiceMainID sid,
                   s.BookID bookId, trim(s.BookName) bookName, trim(s.Tarf) tarf,
                   s.PageNum page, s.PartNum part, substr(s.Content,1,1400) content
            from HadithsServices hs
            join BookTOC_Services s on s.MainID = hs.ServiceMainID
            left join HadithsServicesTypes t on t.ID = hs.TypeID
            where hs.HadithMainID = ?
            order by hs.TypeID, s.MainID limit 260", [$id]);
        $seen = [];
        $links = [];
        foreach ($rawLinks as $x) {
            if (isset($seen[$x->sid])) {
                continue;
            }
            $seen[$x->sid] = true;
            $links[] = $x;
        }
        $groupMap = [];
        foreach ($links as $x) {
            $type = (int) $x->type;
            if (! isset($groupMap[$type])) {
                $groupMap[$type] = [
                    'type' => $type,
                    'title' => self::trim($x->typeName) !== '' ? $x->typeName
                        : (self::TYPE_LABEL[$type] ?? 'خدمة'),
                    'items' => [],
                ];
            }
            $groupMap[$type]['items'][] = [
                'sid' => $x->sid,
                'bookId' => $x->bookId,
                'bookName' => $x->bookName,
                'tarf' => $x->tarf,
                'page' => $x->page,
                'part' => $x->part,
                'snippet' => mb_substr(self::plain($x->content), 0, 420),
            ];
        }

        $sanads = $this->q("
            select ah.SanadID id, ah.SanadType stype,
                   coalesce(a.SandRwah,'') rawis, coalesce(a.SandTypes,'') types,
                   coalesce(a.HadithsCount,0) hcount
            from AsanedHadiths ah left join Asaned a on a.ID = ah.SanadID
            where ah.HadithMainID = ? order by ah.SanadID limit 20", [$id]);
        $rawyIds = [];
        foreach ($sanads as $s) {
            $s->ids = array_values(array_filter(
                array_map('intval', preg_split('/\s+/', (string) $s->rawis) ?: []),
                fn ($x) => $x > 0
            ));
            foreach ($s->ids as $x) {
                $rawyIds[$x] = true;
            }
        }
        $canon = array_values(array_filter(array_unique(array_map(fn ($x) => $x - 1, array_keys($rawyIds))), fn ($x) => $x > 0));
        $nounMap = [];
        foreach (array_chunk($canon, 800) as $chunk) {
            if (! $chunk) {
                continue;
            }
            $ph = implode(',', array_fill(0, count($chunk), '?'));
            foreach ($this->q("select ID, Name, Kunia, DeathYear from Nouns where ID in ({$ph})", $chunk) as $n) {
                $nounMap[$n->ID] = $n;
            }
        }
        $atMap = [];
        foreach ($this->q('select ID, Text from AsanedTypes') as $r) {
            $atMap[$r->ID] = $r->Text;
        }
        foreach ($sanads as $s) {
            $chain = [];
            foreach ($s->ids as $x) {
                $n = $nounMap[$x - 1] ?? null;
                $chain[] = [
                    'id' => $x - 1,
                    'name' => self::trim($n->Name ?? '') !== '' ? trim($n->Name) : "راوٍ {$x}",
                    'kunia' => self::trim($n->Kunia ?? ''),
                    'death' => self::trim($n->DeathYear ?? ''),
                ];
            }
            $s->chain = $chain;
            $s->typeNames = array_values(array_filter(
                array_map(fn ($x) => $atMap[(int) $x] ?? '', preg_split('/\s+/', (string) $s->types) ?: [])
            ));
            unset($s->rawis, $s->types, $s->ids);
        }

        $subjects = $this->q("
            select s.ID id, trim(s.SubjectTitle) title
            from SubjectHit sh join Subject s on s.ID = sh.SubjectID
            where sh.ParagraphMainID = ? group by s.ID order by s.ID limit 60", [$id]);

        $shawahedItems = array_values(array_filter($parallels, fn ($r) => (int) $r['bookId'] !== (int) $it->book));
        $shawahed = max(
            (int) $this->one('select count(*) n from HadithShawahed where HadithMainID = ?', [$id])->n,
            count($shawahedItems)
        );
        $modrag = (int) $this->one('select count(*) n from HadithModrag where HadithMainID = ?', [$id])->n;
        $compound = $this->q('select ID id, Matn matn, AsanedComp asaned
                              from HCompoundMatn where HadithMainID = ? limit 3', [$id]);

        return [
            ...(array) $it,
            'state' => $st,
            'takhrijBooks' => $takhrijBooks,
            'takhrijItems' => $parallels,
            'parallels' => $parallels,
            'judgments' => $judgments,
            'groups' => array_values($groupMap),
            'isnads' => $sanads,
            'subjects' => $subjects,
            'comparisons' => $parallels,
            'shawahed' => $shawahed,
            'shawahedItems' => $shawahedItems,
            'modrag' => $modrag > 0,
            'compound' => $compound,
        ];
    }

    public function rawy($id): ?array
    {
    $id = (int) $id;
        $n = $this->one('select * from Nouns where ID = ?', [$id]);
        if (! $n) {
            return null;
        }
        $translations = $this->q("
            select nt.ServiceMainID sid, s.BookID bookId, trim(s.BookName) bookName,
                   trim(s.Tarf) tarf, s.PageNum page, s.PartNum part, substr(s.Content,1,600) content
            from NounsTranslation nt join BookTOC_Services s on s.MainID = nt.ServiceMainID
            where nt.NounID = ? limit 20", [$id]);
        if ($translations) {
            $key = self::normA($n->Name);
            $matched = array_values(array_filter($translations, function ($r) use ($key) {
                $t = self::normA($r->tarf);

                return $t !== '' && $key !== '' && (str_contains($t, $key) || (mb_strlen($t) >= 6 && str_contains($key, $t)));
            }));
            if ($matched) {
                $translations = $matched;
            }
        }
        $says = $this->q("
            select ns.ID id, ns.Say say, coalesce(trim(nsc.ScientistName),'') scientist,
                   (select l.ServiceMainID from NounsScientistsSaysLinks l
                     where l.SayID = ns.ID limit 1) sid
            from NounsScientistsSays ns
            left join NounsScientists nsc on nsc.ID = ns.NScientistID
            where ns.RawyID = ? order by ns.SaySort, ns.ID limit 40", [$id]);
        $garh = $this->q("
            select g.Text text, g.IsTaqreeb taqreeb, gl.SayID sayId
            from NounsGarhLinks gl join NounsGarh g on g.ID = gl.GarhID
            where gl.RawyID = ? order by g.Sort limit 30", [$id]);
        $shuyukh = $this->q("
            select n.ID id, trim(n.Name) name, trim(n.DeathYear) death, st.HadithsCount count
            from NounsShyoukhTalamize st join Nouns n on n.ID = st.ShyoukhID
            where st.RawyID = ? order by st.HadithsCount desc, n.ID limit 40", [$id]);
        $talamiz = $this->q("
            select n.ID id, trim(n.Name) name, trim(n.DeathYear) death, st.HadithsCount count
            from NounsShyoukhTalamize st join Nouns n on n.ID = st.RawyID
            where st.ShyoukhID = ? order by st.HadithsCount desc, n.ID limit 40", [$id]);
        $books = $this->q("
            select nb.BookID bookId, coalesce(trim(b.Title),'') title
            from NounsBooks nb left join Book b on b.ID = nb.BookID
            where nb.RawyID = ? order by nb.BookID", [$id]);

        return [
            ...(array) $n,
            'translations' => $translations,
            'says' => $says,
            'garh' => $garh,
            'shuyukh' => $shuyukh,
            'talamiz' => $talamiz,
            'books' => $books,
        ];
    }

    public function rawyLink($link, ?string $name): ?array
    {
    $link = (int) $link;
        $candidates = [(int) $link - 1, (int) $link, (int) $link + 1];
        $ph = implode(',', array_fill(0, count($candidates), '?'));
        $rows = $this->q("select ID, Name, Kunia, DeathYear, HadithsCount from Nouns where ID in ({$ph})", $candidates);
        if (! $rows) {
            return null;
        }
        $pick = null;
        foreach ($rows as $r) {
            if ((int) $r->ID === (int) $link - 1) {
                $pick = $r;
                break;
            }
        }
        $pick ??= $rows[0];
        if ($name) {
            $nn = self::normA($name);
            $bestScore = -1;
            foreach ($rows as $r) {
                $rn = self::normA($r->Name);
                $score = 0;
                if ($rn === $nn) {
                    $score += 100;
                }
                if (str_contains($rn, $nn) || str_contains($nn, $rn)) {
                    $score += 30;
                }
                $b = array_flip(array_filter(explode(' ', $rn)));
                foreach (array_filter(explode(' ', $nn)) as $w) {
                    if (isset($b[$w])) {
                        $score += 4;
                    }
                }
                if ($score > $bestScore) {
                    $bestScore = $score;
                    if ($score > 0) {
                        $pick = $r;
                    }
                }
            }
        }
        $full = $this->rawy($pick->ID);
        if (! $full) {
            return null;
        }
        $full['link'] = (int) $link;
        $full['matched'] = $pick->ID;

        return $full;
    }

    public function alam($id, ?string $name): array
    {
    $id = (int) $id;
        $cand = [(int) $id, (int) $id - 1, (int) $id + 1];
        $ph = implode(',', array_fill(0, count($cand), '?'));
        $items = $this->q("select ID id, Title title, IndexID indexId from IndexItem where ID in ({$ph})", $cand);
        $pick = null;
        foreach ($items as $x) {
            if ((int) $x->id === (int) $id) {
                $pick = $x;
                break;
            }
        }
        $pick ??= ($items[0] ?? null);
        if ($name && $items) {
            $nn = self::normA($name);
            $best = -1;
            foreach ($items as $x) {
                $tt = self::normA($x->title);
                $score = 0;
                if ($tt === $nn) {
                    $score += 100;
                }
                if (str_contains($tt, $nn) || str_contains($nn, $tt)) {
                    $score += 30;
                }
                $tw = array_filter(explode(' ', $tt));
                foreach (array_filter(explode(' ', $nn)) as $w) {
                    if (in_array($w, $tw, true)) {
                        $score += 4;
                    }
                }
                if ($score > $best) {
                    $best = $score;
                    if ($score > 0) {
                        $pick = $x;
                    }
                }
            }
        }

        return ['link' => (int) $id, 'item' => $pick, 'candidates' => $items];
    }

    public function gharib($link): array
    {
    $link = (int) $link;
        $rows = $this->q('select * from LexiconItems where LinkID = ? or ID = ? order by (LinkID = ?) desc, ID limit 12',
            [$link, $link, $link]);
        if (! $rows) {
            return ['link' => (int) $link, 'item' => null, 'path' => [], 'descr' => []];
        }
        $item = $rows[0];
        foreach ($rows as $r) {
            if ((int) $r->LinkID === (int) $link) {
                $item = $r;
                break;
            }
        }
        $root3 = fn ($s) => mb_substr(ltrim(self::normA($s), 'ال'), 0, 3);
        $want = $root3($item->Text ?? '');
        $descr = array_values(array_filter($this->q("
            select ld.LexiconItemID lid, ld.DescrpMainID sid, s.BookID bookId,
                   trim(s.BookName) bookName, trim(s.Tarf) tarf,
                   s.PageNum page, s.PartNum part, substr(s.Content,1,2400) content
            from LexiconDescrp ld join BookTOC_Services s on s.MainID = ld.DescrpMainID
            where ld.LexiconItemID = ? order by ld.DescrpMainID limit 12", [$item->ID]),
            fn ($d) => $root3($d->tarf) === $want || str_contains(self::normA($d->content), $want)));
        if (! $descr && self::trim($item->Text ?? '') !== '') {
            try {
                $fq = self::ftsQuery($item->Text);
                if ($fq !== '') {
                    $descr = $this->q("
                        select s.MainID sid, s.BookID bookId, trim(s.BookName) bookName,
                               trim(s.Tarf) tarf, s.PageNum page, s.PartNum part,
                               substr(s.Content,1,2400) content
                        from service_fts f join BookTOC_Services s on s.MainID = f.id
                        where service_fts match ? and s.BookID in (78,79,80,95)
                          and s.IsLeaf = 0 and length(s.Content) > 20
                        order by rank limit 4", [$fq]);
                }
            } catch (\Throwable $e) {
                // ignore FTS errors
            }
        }
        foreach ($descr as $d) {
            if (mb_strlen((string) ($d->content ?? '')) > 20) {
                continue;
            }
            $next = $this->one('select MainID sid, trim(Tarf) tarf, Content content
                                from BookTOC_Services
                                where BookID = ? and MainID > ? and IsLeaf = 0
                                order by MainID limit 1', [$d->bookId, $d->sid]);
            if ($next && (int) $next->sid <= (int) $d->sid + 3 && mb_strlen((string) $next->content) > 20) {
                $d->sid = $next->sid;
                $d->tarf = $next->tarf;
                $d->content = $next->content;
            }
        }
        $path = [];
        $pid = $item->ParentID;
        for ($i = 0; $i < 8 && $pid; $i++) {
            $p = $this->one('select ID, Text, ParentID from LexiconItems where ID = ?', [$pid]);
            if (! $p) {
                break;
            }
            array_unshift($path, ['id' => $p->ID, 'text' => self::trim($p->Text)]);
            $pid = $p->ParentID;
        }

        return [
            'link' => (int) $link,
            'item' => [
                'id' => $item->ID,
                'text' => self::trim($item->Text),
                'lexiconId' => $item->LexiconID,
                'linkId' => $item->LinkID,
            ],
            'path' => $path,
            'descr' => array_slice($descr, 0, 8),
        ];
    }

    public function ayah($id): ?array
    {
    $id = (int) $id;
        $a = $this->one("
            select a.ID id, a.SoraID soraId, a.AyaNum aya, a.Text text,
                   a.HasTafsser hasTafsir, a.HasQera hasQera,
                   coalesce(trim(s.Name),'') sura
            from QuranAyat a left join QuranSoar s on s.ID = a.SoraID
            where a.ID = ?", [$id]);
        if (! $a) {
            return null;
        }
        $tafsir = $this->q("
            select d.ServiceMainID sid, s.BookID bookId, trim(s.BookName) bookName,
                   s.PageNum page, s.PartNum part, substr(s.Content,1,2400) content
            from QuranAyatDescrp d join BookTOC_Services s on s.MainID = d.ServiceMainID
            where d.ID = ? limit 6", [$id]);
        $qeraat = $this->q("
            select qk.ServiceMainID sid, trim(s.BookName) bookName, substr(s.Content,1,1200) content
            from QuranAyatKerat qk join BookTOC_Services s on s.MainID = qk.ServiceMainID
            where qk.AyaID = ? limit 6", [$id]);

        return [...(array) $a, 'tafsir' => $tafsir, 'qeraat' => $qeraat];
    }

    public function page($id): ?array
    {
    $id = (int) $id;
        $it = $this->one('
            select MainID id, BookID book, trim(BookName) bookName,
                   trim(Tarf) tarf, trim(TarqeemHarf) number,
                   PageNum page, PartNum part
            from BookTOC_Hadith where MainID = ?', [$id]);
        if (! $it) {
            return null;
        }
        $pg = $this->one('select * from Pages where MainID = ? limit 1', [$id]);
        if (! $pg) {
            return [...(array) $it, 'pageId' => null, 'items' => [], 'nextPage' => null, 'prevPage' => null];
        }
        $items = $this->q('
            select h.MainID id, trim(h.Tarf) tarf, trim(h.TarqeemHarf) number,
                   h.IsLeaf isLeaf, h.Content content
            from Pages p join BookTOC_Hadith h on h.MainID = p.MainID
            where p.PageID = ? and h.BookID = ? and p.PartNum = ?
            order by h.MainID limit 160', [$pg->PageID, $it->book, $pg->PartNum]);
        $pageInfo = function ($pid) use ($it) {
            if (! $pid) {
                return null;
            }

            return $this->one('
                select p.PageID pageId, p.PageNum page, p.PartNum part,
                       (select h2.MainID from Pages p2 join BookTOC_Hadith h2 on h2.MainID=p2.MainID
                         where p2.PageID=p.PageID and h2.BookID=? order by h2.MainID limit 1) firstId
                from Pages p join BookTOC_Hadith h on h.MainID=p.MainID
                where p.PageID=? and h.BookID=? limit 1', [$it->book, $pid, $it->book]);
        };

        return [
            ...(array) $it,
            'pageId' => $pg->PageID,
            'items' => $items,
            'nextPage' => $pageInfo($pg->NextPageID),
            'prevPage' => $pageInfo($pg->PrevPageID),
        ];
    }

    public function rawySearch(?string $term): array
    {
        $term = self::trim($term);
        if (mb_strlen($term) < 2) {
            return ['term' => $term, 'results' => []];
        }
        $like = '%'.$term.'%';

        return ['term' => $term, 'results' => $this->q('
            select ID id, trim(Name) name, trim(Kunia) kunia, trim(Tabaqa) tabaqa,
                   trim(DeathYear) death, HadithsCount count
            from Nouns where IsRawy = 1 and (Name like ? or AbbName like ? or Kunia like ?)
            order by HadithsCount desc, ID limit 80', [$like, $like, $like])];
    }

    public function bookDefinitions($id): ?array
    {
    $id = (int) $id;
        $b = $this->one('select * from Book where ID = ?', [$id]);
        if (! $b) {
            return null;
        }
        $a = $this->one('select * from Authors where ID = ?', [$b->AuthorID]);

        return [...(array) $b, 'author' => $a];
    }

    public function definitions(): array
    {
        return $this->q("
            select b.ID id, trim(b.Title) title, trim(a.Name) author, trim(a.DeathDate) death,
                   trim(b.Summary) summary, b.Print1Edition p1, b.Print2Edition p2,
                   b.PartPageEdition pages
            from Book b left join Authors a on a.ID = b.AuthorID order by b.ID");
    }

    public function subject($id): array
    {
    $id = (int) $id;
        $s = $this->one('select ID id, trim(SubjectTitle) title from Subject where ID = ?', [$id]);
        $items = $this->q("
            select distinct h.MainID id, trim(h.Tarf) tarf, trim(h.BookName) bookName,
                   trim(h.TarqeemHarf) number, h.BookID book
            from SubjectHit sh join BookTOC_Hadith h on h.MainID = sh.ParagraphMainID
            where sh.SubjectID = ? order by h.MainID limit 250", [$id]);

        return [...(array) ($s ?? new \stdClass), 'items' => $items];
    }

    public function compare($book, string $othersCsv, string $mode): array
    {
        $book = (int) $book;
        $others = array_values(array_filter(array_map('intval', explode(',', $othersCsv)), fn ($x) => $x > 0));
        $mode = $mode === 'unique' ? 'unique' : 'common';
        if (! $book || ! $others) {
            return ['groups' => [], 'mode' => $mode];
        }
        $all = array_merge([$book], $others);
        $ph = implode(',', array_fill(0, count($all), '?'));
        if ($mode === 'common') {
            $keys = $this->q("
                select distinct mk.key key
                from matn_keys mk join BookTOC_Hadith h on h.MainID = mk.id
                where h.BookID = ? and mk.key <> ''
                  and mk.key in (select mk2.key from matn_keys mk2
                                 join BookTOC_Hadith h2 on h2.MainID = mk2.id
                                 where h2.BookID in (".implode(',', array_fill(0, count($others), '?'))."))
                order by mk.key limit 120", array_merge([$book], $others));
        } else {
            $keys = $this->q("
                select distinct mk.key key
                from matn_keys mk join BookTOC_Hadith h on h.MainID = mk.id
                where h.BookID = ? and mk.key <> ''
                  and mk.key not in (select mk2.key from matn_keys mk2
                                     join BookTOC_Hadith h2 on h2.MainID = mk2.id
                                     where h2.BookID in (".implode(',', array_fill(0, count($others), '?'))."))
                order by mk.key limit 120", array_merge([$book], $others));
        }
        $out = [];
        foreach ($keys as $k) {
            $rows = $this->q("
                select h.MainID id, h.BookID bookId, coalesce(trim(b.Title),'') title,
                       trim(h.Tarf) tarf, trim(h.TarqeemHarf) number, h.PageNum page, h.PartNum part
                from matn_keys mk join BookTOC_Hadith h on h.MainID = mk.id
                left join Book b on b.ID = h.BookID
                where mk.key = ? and h.BookID in ({$ph})
                order by h.BookID, h.MainID", array_merge([$k->key], $all));
            if (! $rows) {
                continue;
            }
            $seen = [];
            $books = [];
            foreach ($rows as $r) {
                if (isset($seen[$r->bookId])) {
                    continue;
                }
                $seen[$r->bookId] = true;
                $books[] = $r;
            }
            $out[] = ['key' => $k->key, 'rows' => array_slice($books, 0, 8)];
        }

        return ['mode' => $mode, 'book' => $book, 'others' => $others, 'groups' => $out];
    }

    public function book($id): ?array
    {
    $id = (int) $id;
        $book = $this->one('select * from Book where ID = ?', [$id]);
        if (! $book) {
            return null;
        }
        $authors = $this->one('select Name, ShortName, Information from Authors where ID = ?', [$book->AuthorID]);
        $stats = $this->one('select count(*) total, sum(IsLeaf) leafs from BookTOC_Hadith where BookID = ?', [$id]);

        return [
            ...(array) $book,
            'authorName' => self::trim($authors->Name ?? ''),
            'authorShort' => self::trim($authors->ShortName ?? ''),
            'authorInfo' => $authors->Information ?? null,
            'stats' => $stats,
        ];
    }

    public function search(?string $term, string $scope): array
    {
        $term = self::trim($term);
        $scope = $scope ?: 'all';
        if (mb_strlen($term) < 2) {
            return ['term' => $term, 'results' => []];
        }
        $out = [];
        $hasFts = fn ($n) => (int) $this->one('select count(*) n from sqlite_master where name=?', [$n])->n > 0;
        $fq = self::ftsQuery($term);

        if ($scope !== 'service' && $hasFts('hadith_fts') && $fq !== '') {
            try {
                $rows = $this->q("select f.id, snippet(hadith_fts, 1, '[[[', ']]]', '…', 22) snip
                                  from hadith_fts f where hadith_fts match ? order by rank limit 60", [$fq]);
                if ($rows) {
                    $ids = array_map(fn ($r) => $r->id, $rows);
                    $ph = implode(',', array_fill(0, count($ids), '?'));
                    $meta = $this->q("select MainID id, BookID book, trim(BookName) bookName,
                                             trim(SectionText) section, trim(ChapterText) chapter,
                                             IsLeaf isLeaf, trim(TarqeemHarf) number, PageNum page
                                      from BookTOC_Hadith where MainID in ({$ph})", $ids);
                    $byId = [];
                    foreach ($meta as $m) {
                        $byId[$m->id] = (array) $m;
                    }
                    foreach ($rows as $r) {
                        $out[] = ['kind' => 'hadith', 'id' => $r->id, 'snip' => $r->snip] + ($byId[$r->id] ?? []);
                    }
                }
            } catch (\Throwable $e) {
                // ignore
            }
        }

        if ($scope !== 'hadith' && $hasFts('service_fts') && $fq !== '') {
            try {
                $rows = $this->q("select f.id, snippet(service_fts, 1, '[[[', ']]]', '…', 22) snip
                                  from service_fts f where service_fts match ? order by rank limit 60", [$fq]);
                if ($rows) {
                    $ids = array_map(fn ($r) => $r->id, $rows);
                    $ph = implode(',', array_fill(0, count($ids), '?'));
                    $meta = $this->q("select MainID id, BookID book, trim(BookName) bookName,
                                             trim(SectionText) section, trim(ChapterText) chapter,
                                             IsLeaf isLeaf, PageNum page
                                      from BookTOC_Services where MainID in ({$ph})", $ids);
                    $byId = [];
                    foreach ($meta as $m) {
                        $byId[$m->id] = (array) $m;
                    }
                    foreach ($rows as $r) {
                        $out[] = ['kind' => 'service', 'id' => $r->id, 'snip' => $r->snip] + ($byId[$r->id] ?? []);
                    }
                }
            } catch (\Throwable $e) {
                // ignore
            }
        }

        if (! $out) {
            $like = '%'.$term.'%';
            if ($scope !== 'service') {
                foreach ($this->q("select MainID id, BookID book, trim(BookName) bookName,
                                          trim(SectionText) section, trim(ChapterText) chapter,
                                          trim(TarqeemHarf) number, PageNum page,
                                          substr(Content, 1, 220) snip
                                   from BookTOC_Hadith where Content like ? order by MainID limit 40", [$like]) as $r) {
                    $out[] = ['kind' => 'hadith'] + (array) $r;
                }
            }
            if ($scope !== 'hadith') {
                foreach ($this->q("select MainID id, BookID book, trim(BookName) bookName,
                                          trim(SectionText) section, trim(ChapterText) chapter,
                                          PageNum page, substr(Content, 1, 220) snip
                                   from BookTOC_Services where Content like ? order by MainID limit 40", [$like]) as $r) {
                    $out[] = ['kind' => 'service'] + (array) $r;
                }
            }
        }

        return ['term' => $term, 'results' => $out];
    }
}
