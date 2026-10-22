<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Str;

class CreateUser extends Command
{
    protected $signature = 'user:create {email} {--name=} {--password=}';

    protected $description = 'إنشاء/تحديث حساب مستخدم (لا يوجد تسجيل ذاتي)';

    public function handle(): int
    {
        $email = trim((string) $this->argument('email'));
        $name = (string) ($this->option('name') ?: $email);
        $password = (string) ($this->option('password') ?: $this->secret('Password'));

        if ($email === '' || ! filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $this->error('A valid email address is required.');

            return self::FAILURE;
        }

        if (strlen($password) < 6) {
            $this->error('Password must be at least 6 characters.');

            return self::FAILURE;
        }

        // `password` is hashed automatically by the User model cast.
        $user = User::where('email', $email)->first();

        if ($user) {
            $user->forceFill([
                'name' => $name,
                'display_name' => $name,
                'password' => $password,
                'api_token' => $user->api_token ?: Str::random(64),
            ])->save();
            $this->info("Updated user: {$email}");
        } else {
            User::create([
                'name' => $name,
                'display_name' => $name,
                'email' => $email,
                'password' => $password,
                'api_token' => Str::random(64),
            ]);
            $this->info("Created user: {$email}");
        }

        return self::SUCCESS;
    }
}
