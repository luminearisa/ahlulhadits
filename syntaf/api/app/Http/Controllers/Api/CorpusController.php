<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\CorpusService;
use Illuminate\Http\Request;

class CorpusController extends Controller
{
    public function __construct(private CorpusService $corpus) {}

    public function stats()
    {
        return response()->json($this->corpus->stats());
    }

    public function statsfull()
    {
        return response()->json($this->corpus->statsfull());
    }

    public function books()
    {
        return response()->json($this->corpus->books());
    }

    public function serviceBooks()
    {
        return response()->json($this->corpus->serviceBooks());
    }

    public function bookChildren(Request $r, $id)
    {
        return response()->json($this->corpus->bookChildren($id, $r->query('parent', 0)));
    }

    public function serviceChildren(Request $r, $id)
    {
        return response()->json($this->corpus->serviceChildren($id, $r->query('parent', 0)));
    }

    public function item($id)
    {
        $out = $this->corpus->item($id);

        return $out ? response()->json($out) : response()->json(['error' => 'not found'], 404);
    }

    public function serviceItem($id)
    {
        $out = $this->corpus->serviceItem($id);

        return $out ? response()->json($out) : response()->json(['error' => 'not found'], 404);
    }

    public function chapter(Request $r, $id)
    {
        $out = $this->corpus->chapter($id, $r->query('kind', 'hadith'));

        return $out ? response()->json($out) : response()->json(['error' => 'not found'], 404);
    }

    public function search(Request $r)
    {
        return response()->json($this->corpus->search($r->query('q'), $r->query('scope', 'all')));
    }

    public function hadithServices($id)
    {
        $out = $this->corpus->hadithServices($id);

        return $out ? response()->json($out) : response()->json(['error' => 'not found'], 404);
    }

    public function rawy($id)
    {
        $out = $this->corpus->rawy($id);

        return $out ? response()->json($out) : response()->json(['error' => 'not found'], 404);
    }

    public function rawyLink(Request $r, $link)
    {
        $out = $this->corpus->rawyLink($link, $r->query('name'));

        return $out ? response()->json($out) : response()->json(['error' => 'not found'], 404);
    }

    public function rawySearch(Request $r)
    {
        return response()->json($this->corpus->rawySearch($r->query('q')));
    }

    public function alam(Request $r, $id)
    {
        return response()->json($this->corpus->alam($id, $r->query('name')));
    }

    public function gharib($link)
    {
        return response()->json($this->corpus->gharib($link));
    }

    public function ayah($id)
    {
        $out = $this->corpus->ayah($id);

        return $out ? response()->json($out) : response()->json(['error' => 'not found'], 404);
    }

    public function page($id)
    {
        $out = $this->corpus->page($id);

        return $out ? response()->json($out) : response()->json(['error' => 'not found'], 404);
    }

    public function bookDefinitions($id)
    {
        $out = $this->corpus->bookDefinitions($id);

        return $out ? response()->json($out) : response()->json(['error' => 'not found'], 404);
    }

    public function definitions()
    {
        return response()->json($this->corpus->definitions());
    }

    public function subject($id)
    {
        return response()->json($this->corpus->subject($id));
    }

    public function compare(Request $r)
    {
        return response()->json($this->corpus->compare(
            $r->query('book'),
            (string) $r->query('others', ''),
            (string) $r->query('mode', 'common'),
        ));
    }
}
