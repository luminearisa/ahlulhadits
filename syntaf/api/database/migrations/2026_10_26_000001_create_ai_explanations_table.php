<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ai_explanations', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('hadith_id');
            $table->string('mode', 20);
            $table->string('lang', 5);
            $table->text('body');
            $table->string('model', 120)->nullable();
            $table->string('context_hash', 40)->nullable();
            $table->timestamps();

            $table->unique(['hadith_id', 'mode', 'lang']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ai_explanations');
    }
};
