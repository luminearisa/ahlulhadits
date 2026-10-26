<?php

use App\Http\Controllers\Api\AiController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\CorpusController;
use App\Http\Controllers\Api\ShamelaController;
use App\Http\Controllers\Api\UserDataController;
use Illuminate\Support\Facades\Route;

// Registration is intentionally disabled: accounts are created by an
// administrator with `php artisan user:create`. Only login is public.
Route::prefix('auth')->group(function () {
    Route::post('login', [AuthController::class, 'login']);
    Route::middleware('api.token')->group(function () {
        Route::get('me', [AuthController::class, 'me']);
        Route::post('logout', [AuthController::class, 'logout']);
    });
});

// The whole corpus requires a valid session: the app is unusable (and the
// data unreachable) until the user signs in.
Route::middleware('api.token')->prefix('corpus')->group(function () {
    Route::get('stats', [CorpusController::class, 'stats']);
    Route::get('statsfull', [CorpusController::class, 'statsfull']);
    Route::get('books', [CorpusController::class, 'books']);
    Route::get('services', [CorpusController::class, 'serviceBooks']);
    Route::get('book/{id}/children', [CorpusController::class, 'bookChildren']);
    Route::get('service/{id}/children', [CorpusController::class, 'serviceChildren']);
    Route::get('item/{id}', [CorpusController::class, 'item']);
    Route::get('service/item/{id}', [CorpusController::class, 'serviceItem']);
    Route::get('chapter/{id}', [CorpusController::class, 'chapter']);
    Route::get('search', [CorpusController::class, 'search']);
    Route::get('hadith/{id}/services', [CorpusController::class, 'hadithServices']);
    Route::get('rawy/{id}', [CorpusController::class, 'rawy']);
    Route::get('rawy/link/{link}', [CorpusController::class, 'rawyLink']);
    Route::get('rawysearch', [CorpusController::class, 'rawySearch']);
    Route::get('alam/{id}', [CorpusController::class, 'alam']);
    Route::get('gharib/{link}', [CorpusController::class, 'gharib']);
    Route::get('ayah/{id}', [CorpusController::class, 'ayah']);
    Route::get('page/{id}', [CorpusController::class, 'page']);
    Route::get('books/{id}/definitions', [CorpusController::class, 'bookDefinitions']);
    Route::get('definitions', [CorpusController::class, 'definitions']);
    Route::get('subject/{id}', [CorpusController::class, 'subject']);
    Route::get('compare', [CorpusController::class, 'compare']);
});

// Shamela (المكتبة الشاملة) — separate read-only corpus, same auth gate.
Route::middleware('api.token')->prefix('shamela')->group(function () {
    Route::get('stats', [ShamelaController::class, 'stats']);
    Route::get('categories', [ShamelaController::class, 'categories']);
    Route::get('books', [ShamelaController::class, 'books']);
    Route::get('book/{id}', [ShamelaController::class, 'book']);
    Route::get('book/{id}/titles', [ShamelaController::class, 'bookTitles']);
    Route::get('book/{id}/pages', [ShamelaController::class, 'bookPages']);
    Route::get('page/{id}', [ShamelaController::class, 'page']);
    Route::get('author/{id}', [ShamelaController::class, 'author']);
    Route::get('search', [ShamelaController::class, 'search']);
});

// Hadith AI (شرح الحديث) — explanations are generated server-side and cached
// in the app database. Throttled to keep the provider bill predictable.
Route::middleware('api.token')->prefix('ai')->group(function () {
    Route::get('hadith/{id}', [AiController::class, 'show']);
    Route::post('hadith/{id}', [AiController::class, 'explain'])->middleware('throttle:20,1');
});

Route::middleware('api.token')->prefix('me')->group(function () {
    Route::get('bookmarks', [UserDataController::class, 'bookmarks']);
    Route::post('bookmarks', [UserDataController::class, 'addBookmark']);
    Route::delete('bookmarks/{id}', [UserDataController::class, 'removeBookmark']);

    Route::get('notes', [UserDataController::class, 'notes']);
    Route::post('notes', [UserDataController::class, 'addNote']);
    Route::delete('notes/{id}', [UserDataController::class, 'removeNote']);

    Route::get('history', [UserDataController::class, 'history']);
    Route::post('history', [UserDataController::class, 'addHistory']);

    Route::get('settings', [UserDataController::class, 'settings']);
    Route::put('settings', [UserDataController::class, 'saveSettings']);
});
