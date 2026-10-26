<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\ShamelaService;
use Illuminate\Http\Request;

class ShamelaController extends Controller
{
    public function __construct(private ShamelaService $shamela) {}

    public function stats()
    {
        return response()->json($this->shamela->stats());
    }

    public function categories()
    {
        return response()->json(['categories' => $this->shamela->categories()]);
    }

    public function books(Request $r)
    {
        $category = $r->query('category') ? (int) $r->query('category') : null;
        $term = $r->query('q');
        $limit = (int) $r->query('limit', 60);
        $offset = (int) $r->query('offset', 0);

        return response()->json([
            'total' => $this->shamela->bookCount($category, $term),
            'books' => $this->shamela->books($category, $term, $limit, $offset),
        ]);
    }

    public function book($id)
    {
        $out = $this->shamela->book((int) $id);

        return $out ? response()->json($out) : response()->json(['error' => 'not found'], 404);
    }

    public function bookTitles($id)
    {
        return response()->json(['titles' => $this->shamela->bookTitles((int) $id)]);
    }

    public function bookPages(Request $r, $id)
    {
        return response()->json([
            'pages' => $this->shamela->bookPages((int) $id, (int) $r->query('limit', 100), (int) $r->query('offset', 0)),
        ]);
    }

    public function page($id)
    {
        $out = $this->shamela->page((string) $id);

        return $out ? response()->json($out) : response()->json(['error' => 'not found'], 404);
    }

    public function author($id)
    {
        $out = $this->shamela->author((int) $id);

        return $out ? response()->json($out) : response()->json(['error' => 'not found'], 404);
    }

    public function search(Request $r)
    {
        return response()->json($this->shamela->search($r->query('q'), (int) $r->query('limit', 60)));
    }
}
