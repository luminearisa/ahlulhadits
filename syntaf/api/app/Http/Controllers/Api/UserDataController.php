<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class UserDataController extends Controller
{
    private function uid(Request $r): int
    {
        return (int) $r->user()->id;
    }

    public function bookmarks(Request $r)
    {
        return response()->json([
            'bookmarks' => DB::table('bookmarks')->where('user_id', $this->uid($r))
                ->orderByDesc('created_at')->get(),
        ]);
    }

    public function addBookmark(Request $r)
    {
        $data = $r->validate([
            'kind' => ['nullable', 'in:hadith,service,shamela'],
            'item_id' => ['required', 'integer'],
            'book_id' => ['nullable', 'integer'],
            'title' => ['nullable', 'string', 'max:512'],
            'note' => ['nullable', 'string', 'max:1024'],
        ]);

        DB::table('bookmarks')->updateOrInsert(
            ['user_id' => $this->uid($r), 'kind' => $data['kind'] ?? 'hadith', 'item_id' => $data['item_id']],
            [
                'book_id' => $data['book_id'] ?? null,
                'title' => $data['title'] ?? null,
                'note' => $data['note'] ?? null,
                'created_at' => now(),
                'updated_at' => now(),
            ]
        );

        return response()->json(['ok' => true]);
    }

    public function removeBookmark(Request $r, int $id)
    {
        DB::table('bookmarks')->where('user_id', $this->uid($r))->where('id', $id)->delete();
        return response()->json(['ok' => true]);
    }

    public function notes(Request $r)
    {
        return response()->json([
            'notes' => DB::table('notes')->where('user_id', $this->uid($r))
                ->orderByDesc('updated_at')->get(),
        ]);
    }

    public function addNote(Request $r)
    {
        $data = $r->validate([
            'id' => ['nullable', 'integer'],
            'kind' => ['nullable', 'in:hadith,service,shamela'],
            'item_id' => ['required', 'integer'],
            'book_id' => ['nullable', 'integer'],
            'title' => ['nullable', 'string', 'max:512'],
            'body' => ['required', 'string', 'max:20000'],
        ]);

        if (! empty($data['id'])) {
            DB::table('notes')->where('user_id', $this->uid($r))->where('id', $data['id'])->update([
                'body' => $data['body'],
                'title' => $data['title'] ?? null,
                'updated_at' => now(),
            ]);
        } else {
            DB::table('notes')->insert([
                'user_id' => $this->uid($r),
                'kind' => $data['kind'] ?? 'hadith',
                'item_id' => $data['item_id'],
                'book_id' => $data['book_id'] ?? null,
                'title' => $data['title'] ?? null,
                'body' => $data['body'],
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }

        return response()->json(['ok' => true]);
    }

    public function removeNote(Request $r, int $id)
    {
        DB::table('notes')->where('user_id', $this->uid($r))->where('id', $id)->delete();
        return response()->json(['ok' => true]);
    }

    public function history(Request $r)
    {
        return response()->json([
            'history' => DB::table('histories')->where('user_id', $this->uid($r))
                ->orderByDesc('visited_at')->limit(200)->get(),
        ]);
    }

    public function addHistory(Request $r)
    {
        $data = $r->validate([
            'kind' => ['nullable', 'in:hadith,service,shamela'],
            'item_id' => ['required', 'integer'],
            'title' => ['nullable', 'string', 'max:512'],
        ]);

        DB::table('histories')->insert([
            'user_id' => $this->uid($r),
            'kind' => $data['kind'] ?? 'hadith',
            'item_id' => $data['item_id'],
            'title' => $data['title'] ?? null,
            'visited_at' => now(),
        ]);

        return response()->json(['ok' => true]);
    }

    public function settings(Request $r)
    {
        $rows = DB::table('user_settings')->where('user_id', $this->uid($r))->get();
        $out = [];
        foreach ($rows as $row) {
            $out[$row->key] = json_decode($row->value, true);
        }

        return response()->json(['settings' => $out]);
    }

    public function saveSettings(Request $r)
    {
        $data = $r->validate(['settings' => ['required', 'array']]);
        foreach ($data['settings'] as $key => $value) {
            DB::table('user_settings')->updateOrInsert(
                ['user_id' => $this->uid($r), 'key' => $key],
                ['value' => json_encode($value, JSON_UNESCAPED_UNICODE), 'updated_at' => now(), 'created_at' => now()]
            );
        }

        return response()->json(['ok' => true]);
    }
}
