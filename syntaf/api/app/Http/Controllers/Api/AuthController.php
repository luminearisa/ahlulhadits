<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    // Registration is disabled on purpose. Create accounts with
    // `php artisan user:create` (see App\Console\Commands\CreateUser).
    public function login(Request $request)
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        $user = User::where('email', $data['email'])->first();

        if (! $user || ! Hash::check($data['password'], $user->password)) {
            throw ValidationException::withMessages([
                'email' => ['البريد الإلكتروني أو كلمة المرور غير صحيحة.'],
            ]);
        }

        if (! $user->api_token) {
            $user->forceFill(['api_token' => Str::random(64)])->save();
        }

        return response()->json([
            'token' => $user->api_token,
            'user' => $this->safe($user),
        ]);
    }

    public function me(Request $request)
    {
        return response()->json(['user' => $this->safe($request->user())]);
    }

    public function logout(Request $request)
    {
        $user = $request->user();
        $user->forceFill(['api_token' => Str::random(64)])->save();

        return response()->json(['message' => 'تم تسجيل الخروج.']);
    }

    private function safe(User $user): array
    {
        return [
            'id' => $user->id,
            'name' => $user->name,
            'display_name' => $user->display_name,
            'email' => $user->email,
        ];
    }
}
