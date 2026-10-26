<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;

/**
 * ShamelaService — read-only access to the "المكتبة الشاملة" (Shamela) corpus
 * built from the 1446.1 ISO (master.db + Lucene page/title dumps).
 */
class ShamelaService
{
    private function q(string $sql, array $b = []): array
    {
        return DB::connection('shamela')->select($sql, $b);
    }

    private function one(string $sql, array $b = []): ?object
    {
        $rows = $this->q($sql, $b);

        return $rows[0] ?? null;
    }

    public static function trim(?string $s): string
    {
        return $s === null ? '' : trim($s);
    }

    public function stats(): array
    {
        return [
            'books' => (int) ($this->one('select count(*) n from book')?->n ?? 0),
            'authors' => (int) ($this->one('select count(*) n from author')?->n ?? 0),
            'categories' => (int) ($this->one('select count(*) n from category')?->n ?? 0),
            'pages' => (int) ($this->one('select count(*) n from page')?->n ?? 0),
            'titles' => (int) ($this->one('select count(*) n from title')?->n ?? 0),
        ];
    }

    public function categories(): array
    {
        return $this->q('select category_id id, name, ord from category order by ord, category_id');
    }

    public function books(?int $category, ?string $term, int $limit, int $offset): array
    {
        $w = ['b.hidden = 0'];
        $b = [];
        if ($category) {
            $w[] = 'b.category = ?';
            $b[] = $category;
        }
        if ($term !== null && trim($term) !== '') {
            $w[] = 'b.name like ?';
            $b[] = '%'.trim($term).'%';
        }
        $where = implode(' and ', $w);
        $b[] = max(1, min($limit, 200));
        $b[] = max(0, $offset);

        return $this->q("
            select b.book_id id, b.name title, b.category, coalesce(c.name,'') categoryName,
                   coalesce(a.name,'') author, coalesce(a.death_text,'') authorDeath,
                   b.date, b.printed, b.authors
            from book b
            left join category c on c.category_id = b.category
            left join author a on a.author_id = b.main_author
            where {$where}
            order by b.book_id limit ? offset ?", $b);
    }

    public function bookCount(?int $category, ?string $term): int
    {
        $w = ['hidden = 0'];
        $b = [];
        if ($category) {
            $w[] = 'category = ?';
            $b[] = $category;
        }
        if ($term !== null && trim($term) !== '') {
            $w[] = 'name like ?';
            $b[] = '%'.trim($term).'%';
        }

        return (int) ($this->one('select count(*) n from book where '.implode(' and ', $w), $b)?->n ?? 0);
    }

    public function book(int $id): ?array
    {
        $b = $this->one('
            select b.book_id id, b.name title, b.category, coalesce(c.name,\'\') categoryName,
                   b.authors, b.main_author, b.date, b.printed, b.meta, b.parent, b.group_id,
                   coalesce(a.name,\'\') author, coalesce(a.death_text,\'\') authorDeath
            from book b
            left join category c on c.category_id = b.category
            left join author a on a.author_id = b.main_author
            where b.book_id = ?', [$id]);
        if (! $b) {
            return null;
        }
        $out = (array) $b;
        $out['authorList'] = $this->bookAuthors($id);
        $out['pageCount'] = (int) ($this->one('select count(*) n from page where book = ?', [$id])?->n ?? 0);
        $out['titleCount'] = (int) ($this->one('select count(*) n from title where book = ?', [$id])?->n ?? 0);

        return $out;
    }

    public function bookAuthors(int $id): array
    {
        $b = $this->one('select authors from book where book_id = ?', [$id]);
        if (! $b || ! $b->authors) {
            return [];
        }
        $ids = array_values(array_filter(array_map('intval', explode(',', (string) $b->authors)), fn ($x) => $x > 0));
        if (! $ids) {
            return [];
        }
        $ph = implode(',', array_fill(0, count($ids), '?'));

        return $this->q("select author_id id, name, death_text death from author where author_id in ({$ph}) order by author_id", $ids);
    }

    public function bookTitles(int $id): array
    {
        return $this->q('
            select t.id, t.page, coalesce(m.parent, 0) parent, t.body
            from title t
            left join title_meta m
              on m.book = t.book and m.tid = cast(substr(t.id, instr(t.id, \'-\') + 1) as integer)
            where t.book = ? order by t.page, t.id', [$id]);
    }

    public function bookPages(int $id, int $limit, int $offset): array
    {
        return $this->q('
            select p.id, p.page, p.body, p.foot,
                   coalesce(m.part, \'\') part, coalesce(m.number, 0) number
            from page p
            left join page_meta m
              on m.book = p.book and m.pid = cast(substr(p.id, instr(p.id, \'-\') + 1) as integer)
            where p.book = ? order by p.page, p.id limit ? offset ?', [$id, max(1, min($limit, 500)), max(0, $offset)]);
    }

    public function page(string $id): ?array
    {
        $p = $this->one('
            select p.id, p.book, p.page, p.body, p.foot,
                   coalesce(m.part, \'\') part, coalesce(m.number, 0) number,
                   coalesce(b.name, \'\') bookName
            from page p
            left join page_meta m
              on m.book = p.book and m.pid = cast(substr(p.id, instr(p.id, \'-\') + 1) as integer)
            left join book b on b.book_id = p.book
            where p.id = ?', [$id]);
        if (! $p) {
            return null;
        }
        $out = (array) $p;
        $pid = (int) explode('-', $id)[1] ?? 0;
        $out['prev'] = $this->one('select id, page from page where book = ? and page < ? order by page desc limit 1', [$p->book, $p->page]);
        $out['next'] = $this->one('select id, page from page where book = ? and page > ? order by page asc limit 1', [$p->book, $p->page]);

        return $out;
    }

    public function author(int $id): ?array
    {
        $a = $this->one('select author_id id, name, death_number, death_text from author where author_id = ?', [$id]);
        if (! $a) {
            return null;
        }
        $books = $this->q('
            select b.book_id id, b.name title, coalesce(c.name,\'\') categoryName
            from book b left join category c on c.category_id = b.category
            where b.hidden = 0 and (b.main_author = ? or ("," || b.authors || ",") like ?)
            order by b.book_id limit 500', [$id, '%,'.$id.',%']);

        return ['author' => $a, 'books' => $books];
    }

    public static function ftsQuery(?string $term): string
    {
        $parts = preg_split('/\s+/', self::normA($term)) ?: [];
        $parts = array_slice(array_values(array_filter($parts)), 0, 16);
        $out = [];
        foreach ($parts as $w) {
            $out[] = '"'.str_replace('"', '""', $w).'"*';
        }

        return implode(' ', $out);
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

    public function search(?string $term, int $limit): array
    {
        $term = self::trim($term);
        if (mb_strlen($term) < 2) {
            return ['term' => $term, 'results' => []];
        }
        $fq = self::ftsQuery($term);
        if ($fq === '') {
            return ['term' => $term, 'results' => []];
        }
        try {
            $rows = $this->q("
                select p.id, p.book, p.page, coalesce(b.name,'') bookName,
                       snippet(page_fts, 0, '[[[', ']]]', '…', 14) snip
                from page_fts f
                join page p on p.rowid = f.rowid
                left join book b on b.book_id = p.book
                where page_fts match ? order by rank limit ?", [$fq, max(1, min($limit, 100))]);
        } catch (\Throwable $e) {
            $rows = [];
        }
        if (! $rows) {
            $like = '%'.$term.'%';
            $rows = $this->q("
                select p.id, p.book, p.page, coalesce(b.name,'') bookName,
                       substr(p.body, 1, 240) snip
                from page p left join book b on b.book_id = p.book
                where p.body like ? order by p.book, p.page limit ?", [$like, max(1, min($limit, 100))]);
        }

        return ['term' => $term, 'results' => $rows];
    }
}
