<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\HadithAiService;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class AiController extends Controller
{
    public function __construct(private HadithAiService $ai) {}

    /** Read a cached explanation without calling the model. */
    public function show(Request $r, $id)
    {
        $data = $r->validate([
            'mode' => ['nullable', Rule::in(HadithAiService::MODES)],
            'lang' => ['nullable', Rule::in(HadithAiService::LANGS)],
        ]);

        $hit = $this->ai->cached(
            (int) $id,
            $data['mode'] ?? 'syarh',
            $data['lang'] ?? 'id',
        );

        return response()->json([
            'exists' => (bool) $hit,
            'result' => $hit,
        ]);
    }

    /** Generate (or return cached) explanation. */
    public function explain(Request $r, $id)
    {
        $data = $r->validate([
            'mode' => ['nullable', Rule::in(HadithAiService::MODES)],
            'lang' => ['nullable', Rule::in(HadithAiService::LANGS)],
            'fresh' => ['nullable', 'boolean'],
        ]);

        // The model can take a while (reasoning tokens); PHP on this host has
        // no execution limit, but be explicit for other deployments.
        @set_time_limit(0);

        try {
            $out = $this->ai->explain(
                (int) $id,
                $data['mode'] ?? 'syarh',
                $data['lang'] ?? 'id',
                (bool) ($data['fresh'] ?? false),
            );
        } catch (\Throwable $e) {
            report($e);

            return response()->json([
                'message' => $e->getMessage(),
            ], 502);
        }

        return response()->json($out);
    }
}
