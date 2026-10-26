<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Hadith AI (شرح الحديث)
    |--------------------------------------------------------------------------
    |
    | OpenAI-compatible chat completions endpoint used by the "Jelaskan
    | Hadits" feature. The key stays server-side only.
    |
    */

    'base_url' => env('AI_BASE_URL', 'https://api.parasail.io/v1'),

    'api_key' => env('AI_API_KEY', ''),

    'model' => env('AI_MODEL', 'deepseek-ai/DeepSeek-V4.1-Flash'),

    'timeout' => (int) env('AI_TIMEOUT', 240),

    'max_tokens' => (int) env('AI_MAX_TOKENS', 5000),

    'temperature' => (float) env('AI_TEMPERATURE', 0.4),

    // "none" disables the provider's reasoning tokens: much faster and keeps
    // the answer within the CDN timeout. Set to "low"/"medium" for deeper
    // analysis at the cost of latency.
    'reasoning_effort' => env('AI_REASONING_EFFORT', 'none'),

];
