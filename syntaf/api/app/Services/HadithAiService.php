<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

/**
 * HadithAiService — "شرح الحديث" powered by an OpenAI-compatible LLM.
 *
 * The prompt is grounded in the local corpus (matn, takhrij books, scholar
 * judgments, isnads, parallels) so the model explains the actual hadith
 * instead of guessing. Results are cached per (hadith, mode, language).
 */
class HadithAiService
{
    public const MODES = ['syarh', 'takhrij', 'gharib', 'faedah'];

    public const LANGS = ['id', 'ar'];

    public function __construct(private CorpusService $corpus) {}

    /* ------------------------------------------------------------------ */
    /* Public API                                                         */
    /* ------------------------------------------------------------------ */

    public function cached(int $id, string $mode, string $lang): ?array
    {
        $row = DB::table('ai_explanations')
            ->where('hadith_id', $id)
            ->where('mode', $mode)
            ->where('lang', $lang)
            ->first();

        if (! $row) {
            return null;
        }

        return [
            'text' => (string) $row->body,
            'mode' => $mode,
            'lang' => $lang,
            'model' => (string) $row->model,
            'cached' => true,
            'created_at' => $row->updated_at,
        ];
    }

    public function explain(int $id, string $mode, string $lang, bool $fresh = false): array
    {
        if (! $fresh) {
            $hit = $this->cached($id, $mode, $lang);
            if ($hit) {
                return $hit;
            }
        }

        $ctx = $this->context($id);
        if (! $ctx) {
            throw new \RuntimeException('الحديث غير موجود');
        }

        $hash = md5($ctx['text'].'|'.$mode.'|'.$lang);
        $previous = DB::table('ai_explanations')
            ->where('hadith_id', $id)->where('mode', $mode)->where('lang', $lang)
            ->first();

        if (! $fresh && $previous && $previous->context_hash === $hash) {
            return [
                'text' => (string) $previous->body,
                'mode' => $mode, 'lang' => $lang,
                'model' => (string) $previous->model,
                'cached' => true,
                'created_at' => $previous->updated_at,
            ];
        }

        $text = $this->call($this->systemPrompt($mode, $lang), $this->userPrompt($ctx, $mode, $lang));
        $model = (string) config('ai.model');

        DB::table('ai_explanations')->updateOrInsert(
            ['hadith_id' => $id, 'mode' => $mode, 'lang' => $lang],
            [
                'body' => $text,
                'model' => $model,
                'context_hash' => $hash,
                'created_at' => now(),
                'updated_at' => now(),
            ],
        );

        return [
            'text' => $text,
            'mode' => $mode,
            'lang' => $lang,
            'model' => $model,
            'cached' => false,
            'created_at' => now()->toIso8601String(),
        ];
    }

    /* ------------------------------------------------------------------ */
    /* Corpus context                                                     */
    /* ------------------------------------------------------------------ */

    public function context(int $id): ?array
    {
        $item = $this->corpus->item($id);
        if (! $item) {
            return null;
        }

        $svc = $this->corpus->hadithServices($id) ?? [];

        $clean = function (?string $s, int $limit = 4000): string {
            $s = CorpusService::plain($s);
            $s = preg_replace('/[ \t]+/u', ' ', $s) ?? $s;
            $s = preg_replace('/\n{3,}/u', "\n\n", $s) ?? $s;

            return mb_strlen($s) > $limit ? mb_substr($s, 0, $limit).'…' : $s;
        };

        $matn = $clean($item['content'] ?? '', 7000);
        $tarf = $clean($item['tarf'] ?? '', 600);

        $lines = [];
        $lines[] = 'KITAB: '.CorpusService::trim($item['bookName'] ?? '');
        if (CorpusService::trim($item['section'] ?? '') !== '') {
            $lines[] = 'BAB/SEKSI: '.CorpusService::trim($item['section']);
        }
        if (CorpusService::trim($item['chapter'] ?? '') !== '') {
            $lines[] = 'JUDUL BAB: '.CorpusService::trim($item['chapter']);
        }
        $lines[] = 'NOMOR HADITS: '.(CorpusService::trim($item['number'] ?? '') ?: '—');
        $lines[] = 'JILID/HALAMAN: '.(CorpusService::trim((string) ($item['part'] ?? '')) ?: '—')
            .' / '.(CorpusService::trim((string) ($item['page'] ?? '')) ?: '—');
        if ($tarf !== '' && $tarf !== $matn) {
            $lines[] = 'THARAF (potongan awal): '.$tarf;
        }
        $lines[] = '';
        $lines[] = 'TEKS HADITS (dari basis data):';
        $lines[] = $matn !== '' ? $matn : '(kosong)';

        $takhrij = $svc['takhrijBooks'] ?? [];
        if ($takhrij) {
            $lines[] = '';
            $lines[] = 'KITAB TAKHRIJ YANG MENYEBUT HADITS INI (data basis data):';
            foreach (array_slice($takhrij, 0, 12) as $b) {
                $lines[] = '- '.CorpusService::trim($b->title ?? '').' — '.((int) ($b->n ?? 0)).' riwayat';
            }
        }

        $takhreejField = $clean($item['takhreej'] ?? '', 800);
        if ($takhreejField !== '') {
            $lines[] = '';
            $lines[] = 'CATATAN TAKHRIJ DARI ENTRI HADITS: '.$takhreejField;
        }

        $judgments = $svc['judgments'] ?? [];
        if ($judgments) {
            $lines[] = '';
            $lines[] = 'PENILAIAN ULAMA (teks asli dari basis data):';
            foreach (array_slice($judgments, 0, 14) as $j) {
                $say = $clean($j->say ?? '', 320);
                if ($say === '') {
                    continue;
                }
                $who = CorpusService::trim($j->scientist ?? '');
                $lines[] = '- '.($who !== '' ? $who.': ' : '').$say;
            }
        }

        $isnads = $svc['isnads'] ?? [];
        if ($isnads) {
            $lines[] = '';
            $lines[] = 'SANAD (rantai perawi dari basis data):';
            foreach (array_slice($isnads, 0, 3) as $s) {
                $chain = array_map(fn ($c) => CorpusService::trim($c['name'] ?? ''), $s->chain ?? []);
                $chain = array_values(array_filter($chain));
                if (! $chain) {
                    continue;
                }
                $types = array_values(array_filter(array_map('trim', $s->typeNames ?? [])));
                $lines[] = '- '.implode(' ← ', array_slice($chain, 0, 14))
                    .($types ? ' ['.implode(', ', $types).']' : '');
            }
        }

        $parallels = $svc['shawahedItems'] ?? $svc['parallels'] ?? [];
        if ($parallels) {
            $lines[] = '';
            $lines[] = 'RIWAYAT PARALEL / SYAWAHID (data basis data):';
            foreach (array_slice($parallels, 0, 8) as $p) {
                $label = CorpusService::trim($p['label'] ?? '');
                $tarf = $clean($p['tarf'] ?? '', 220);
                $lines[] = '- ['.CorpusService::trim($p['bookName'] ?? '').', no. '
                    .CorpusService::trim((string) ($p['number'] ?? '—')).', hal. '.($p['page'] ?? '—').']'
                    .($label !== '' ? ' ('.$label.')' : '').' '.$tarf;
            }
        }

        $groups = $svc['groups'] ?? [];
        if ($groups) {
            $lines[] = '';
            $lines[] = 'KUTIPAN DARI KITAB SYARAH/TAKHRIJ/LAINNYA (teks asli basis data):';
            $used = 0;
            foreach ($groups as $g) {
                if ($used >= 5) {
                    break;
                }
                $items = array_slice($g['items'] ?? [], 0, 3);
                if (! $items) {
                    continue;
                }
                $used++;
                $lines[] = '### '.CorpusService::trim($g['title'] ?? 'خدمة');
                foreach ($items as $it) {
                    $snip = $clean($it['snippet'] ?? '', 380);
                    if ($snip === '') {
                        continue;
                    }
                    $lines[] = '- ['.CorpusService::trim($it['bookName'] ?? '').', hal. '.($it['page'] ?? '—').'] '.$snip;
                }
            }
        }

        if (! empty($svc['modrag'])) {
            $lines[] = '';
            $lines[] = 'CATATAN DATA: hadits ini terdeteksi sebagai mudraj.';
        }

        $text = implode("\n", $lines);

        return [
            'id' => $id,
            'book' => CorpusService::trim($item['bookName'] ?? ''),
            'number' => CorpusService::trim($item['number'] ?? ''),
            'text' => $text,
        ];
    }

    /* ------------------------------------------------------------------ */
    /* Prompts                                                            */
    /* ------------------------------------------------------------------ */

    private function systemPrompt(string $mode, string $lang): string
    {
        $id = <<<'TXT'
Anda adalah asisten ilmu hadits yang teliti dan berimbang. Anda menjelaskan satu hadits berdasarkan DATA HADITS yang diberikan di bawah.

ATURAN WAJIB:
1. DATA di bawah adalah satu-satunya sumber faktual Anda. Jangan mengarang nomor halaman, nomor cetakan, nama kitab takhrij, atau penilaian ulama yang tidak ada dalam data.
2. Bedakan dengan jelas: (a) teks hadits, (b) penilaian ulama yang tercantum dalam data, (c) penjelasan/pengetahuan umum Anda. Untuk (c), tulis "Menurut pengetahuan umum..." bila perlu.
3. Jika data takhrij atau penilaian ulama kosong, katakan "Data takhrij/penilaian tidak tersedia dalam basis data" — jangan diisi dengan karangan.
4. Jangan memberi fatwa hukum final; sajikan pendapat dan sebutkan bahwa keputusan merujuk kepada ulama.
5. Istilah Arab ditulis dalam aksara Arab, diikuti penjelasan Indonesia.
6. Gunakan Markdown: judul "## ", subjudul "### ", penekanan **tebal**, dan daftar "- ". Jangan gunakan tabel.
7. Akhiri dengan satu baris: "> Catatan: hasil ini bantuan AI; periksa kembali rujukan aslinya."
TXT;

        $ar = <<<'TXT'
أنت مساعد علمي متخصص في علم الحديث، دقيق ومتوازن. تشرح حديثًا واحدًا اعتمادًا على بيانات الحديث المرفقة.

قواعد ملزمة:
1. البيانات المرفقة هي المصدر الوحيد للحقائق. لا تختلق أرقام الصفحات أو الطبعات أو أسماء كتب التخريج أو أحكام العلماء غير الموجودة في البيانات.
2. ميّز بوضوح بين: (أ) نص الحديث، (ب) أحكام العلماء المذكورة في البيانات، (ج) شرحك العام. وإذا ذكرت (ج) فقل "بحسب العلم العام".
3. إذا كانت بيانات التخريج أو الأحكام فارغة فقل "لا تتوفر بيانات التخريج/الأحكام في قاعدة البيانات" ولا تملأها بالتخمين.
4. لا تُصدر فتوى نهائية؛ اعرض الأقوال ونبّه إلى الرجوع إلى أهل العلم.
5. استخدم العناوين بصيغة "## " و"### "، والتعداد "- "، والتوكيد **غامق**. لا تستخدم الجداول.
6. اختم بسطر: "> تنبيه: هذه إجابة بمساعدة الذكاء الاصطناعي؛ راجع المصادر الأصلية."
TXT;

        $base = $lang === 'ar' ? $ar : $id;

        $modeId = match ($mode) {
            'takhrij' => 'TUGAS KHUSUS: lakukan TAKHRIJ hadits ini — sumber-sumber utama, jalur sanad, syawahid/mutaba\'at, penilaian ulama, lalu simpulkan status hadits secara hati-hati berdasarkan data.',
            'gharib' => 'TUGAS KHUSUS: jelaskan Gharib/lafaz sulit — kosakata, makna bahasa, i\'rab dan keindahan balaghah, serta faedah lafaz.',
            'faedah' => 'TUGAS KHUSUS: susun FAEDAH dan pelajaran — hukum, adab, akidah, dan amalan praktis yang dapat diambil.',
            default => 'TUGAS KHUSUS: berikan SYARAH MENDALAM — identitas, status takhrij ringkas, makna global, syarah lafaz kunci, kandungan hukum, faedah, dan catatan ulama. Jelaskan "sampai ke akarnya": asbabul wurud bila diketahui, munasabah, dan keterkaitan dengan kaidah syariat.',
        };

        $modeAr = match ($mode) {
            'takhrij' => 'المهمة الخاصة: تخريج الحديث — المصادر الأصلية، والطرق والأسانيد، والشواهد والمتابعات، وأحكام العلماء، ثم خلاصة عن درجة الحديث بحذر اعتمادًا على البيانات.',
            'gharib' => 'المهمة الخاصة: شرح غريب الحديث — المفردات ومعانيها اللغوية، والإعراب والبلاغة، وفوائد الألفاظ.',
            'faedah' => 'المهمة الخاصة: استخلاص الفوائد والدروس — الأحكام والآداب والعقيدة والأعمال العملية.',
            default => 'المهمة الخاصة: شرح عميق — التعريف، وخلاصة التخريج، والمعنى العام، وشرح الألفاظ المفتاحية، والأحكام، والفوائد، وأقوال العلماء. بيّن الأمر "حتى جذوره": سبب الورود إن عُرف، والمناسبة، وارتباطه بالقواعد الشرعية.',
        };

        return $base."\n\n".($lang === 'ar' ? $modeAr : $modeId);
    }

    private function userPrompt(array $ctx, string $mode, string $lang): string
    {
        $sections = $lang === 'ar'
            ? [
                'syarh' => "اكتب شرحًا منظمًا بهذه العناوين:\n## تعريف الحديث\n## خلاصة التخريج والحكم\n## المعنى العام\n## شرح الألفاظ المفتاحية\n## الأحكام والاستنباط\n## الفوائد والدروس\n## أقوال العلماء ومواضع الاختلاف (إن وجدت في البيانات)\n## المراجع",
                'takhrij' => "اكتب تخريجًا منظمًا بهذه العناوين:\n## تعريف الحديث\n## المصادر الأصلية\n## الطرق والأسانيد\n## الشواهد والمتابعات\n## أحكام العلماء\n## خلاصة درجة الحديث\n## المراجع",
                'gharib' => "اكتب شرحًا للغريب بهذه العناوين:\n## المفردات الغريبة\n## المعنى اللغوي\n## الإعراب والبلاغة\n## فوائد الألفاظ\n## المراجع",
                'faedah' => "اكتب الفوائد بهذه العناوين:\n## الفوائد العقدية\n## الفوائد الفقهية\n## الآداب والأخلاق\n## الدروس العملية\n## المراجع",
            ]
            : [
                'syarh' => "Tulis syarah terstruktur dengan judul berikut:\n## Identitas Hadits\n## Status & Takhrij Ringkas\n## Makna Global\n## Syarah Lafaz Kunci\n## Kandungan Hukum & Istinbath\n## Faedah & Pelajaran\n## Catatan Ulama / Ikhtilaf (jika ada di data)\n## Rujukan",
                'takhrij' => "Tulis takhrij terstruktur dengan judul berikut:\n## Identitas Hadits\n## Sumber Utama\n## Jalur & Sanad\n## Syawahid & Mutaba'at\n## Penilaian Ulama\n## Kesimpulan Status Hadits\n## Rujukan",
                'gharib' => "Tulis penjelasan gharib dengan judul berikut:\n## Daftar Lafaz Gharib\n## Makna Bahasa\n## I'rab & Balaghah\n## Faedah Lafaz\n## Rujukan",
                'faedah' => "Tulis faedah dengan judul berikut:\n## Faedah Akidah\n## Faedah Fikih\n## Adab & Akhlak\n## Pelajaran Praktis\n## Rujukan",
            ];

        $task = $sections[$mode] ?? $sections['syarh'];

        $intro = $lang === 'ar'
            ? 'هذه بيانات الحديث. اشرحه اعتمادًا عليها فقط:'
            : 'Berikut data hadits. Jelaskan berdasarkan data ini saja:';

        $closing = $lang === 'ar'
            ? 'اكتب بالعربية الفصحى الواضحة. لا تزد على ما تحتمله البيانات من حقائق، واذكر بوضوح عندما تكون المعلومة من العلم العام.'
            : 'Tulis dalam bahasa Indonesia yang baik dan jelas. Jangan menambah fakta yang tidak didukung data; tandai bila suatu keterangan berasal dari pengetahuan umum.';

        return $intro."\n\n".$ctx['text']."\n\n---\n\n".$task."\n\n".$closing;
    }

    /* ------------------------------------------------------------------ */
    /* Provider call                                                      */
    /* ------------------------------------------------------------------ */

    private function call(string $system, string $user): string
    {
        $key = (string) config('ai.api_key');
        if ($key === '') {
            throw new \RuntimeException('AI belum dikonfigurasi (AI_API_KEY kosong).');
        }

        $base = rtrim((string) config('ai.base_url'), '/');
        $url = str_ends_with($base, '/chat/completions') ? $base : $base.'/chat/completions';

        $payload = [
            'model' => (string) config('ai.model'),
            'messages' => [
                ['role' => 'system', 'content' => $system],
                ['role' => 'user', 'content' => $user],
            ],
            'temperature' => (float) config('ai.temperature', 0.4),
            'max_tokens' => (int) config('ai.max_tokens', 5000),
            'stream' => false,
        ];

        $effort = trim((string) config('ai.reasoning_effort', ''));
        if ($effort !== '') {
            $payload['reasoning_effort'] = $effort;
        }

        $res = null;
        for ($attempt = 1; $attempt <= 2; $attempt++) {
            try {
                $res = Http::withToken($key)
                    ->acceptJson()
                    ->timeout((int) config('ai.timeout', 240))
                    ->post($url, $payload);
                break;
            } catch (\Illuminate\Http\Client\ConnectionException $e) {
                if ($attempt === 2) {
                    throw new \RuntimeException('AI tidak dapat dihubungi. Coba lagi.');
                }
                usleep(800_000);
            }
        }

        if (! $res || ! $res->successful()) {
            $msg = $res?->json('error.message') ?? $res?->json('message') ?? ('HTTP '.($res?->status() ?? 0));
            throw new \RuntimeException('AI gagal: '.mb_substr((string) $msg, 0, 300));
        }

        $content = trim((string) $res->json('choices.0.message.content', ''));
        if ($content === '') {
            $finish = (string) $res->json('choices.0.finish_reason', '');
            throw new \RuntimeException('AI mengembalikan jawaban kosong'
                .($finish !== '' ? ' ('.$finish.')' : '').'. Coba lagi.');
        }

        return $content;
    }
}
