<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('api_token', 80)->nullable()->unique()->after('password');
            $table->string('display_name')->nullable()->after('name');
        });

        Schema::create('bookmarks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('kind', 20)->default('hadith');
            $table->unsignedBigInteger('item_id');
            $table->unsignedBigInteger('book_id')->nullable();
            $table->string('title', 512)->nullable();
            $table->string('note', 1024)->nullable();
            $table->timestamps();
            $table->unique(['user_id', 'kind', 'item_id']);
        });

        Schema::create('notes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('kind', 20)->default('hadith');
            $table->unsignedBigInteger('item_id');
            $table->string('book_id', 40)->nullable();
            $table->string('title', 512)->nullable();
            $table->text('body');
            $table->timestamps();
        });

        Schema::create('histories', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('kind', 20)->default('hadith');
            $table->unsignedBigInteger('item_id');
            $table->string('title', 512)->nullable();
            $table->timestamp('visited_at')->useCurrent();
        });

        Schema::create('user_settings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('key', 60);
            $table->json('value')->nullable();
            $table->timestamps();
            $table->unique(['user_id', 'key']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('user_settings');
        Schema::dropIfExists('histories');
        Schema::dropIfExists('notes');
        Schema::dropIfExists('bookmarks');
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['api_token', 'display_name']);
        });
    }
};
