<?php

namespace Database\Factories;

use App\Enums\AdminRole;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

/**
 * @extends Factory<User>
 */
class UserFactory extends Factory
{
    protected static ?string $password;

    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'name' => fake()->name(),
            'email' => fake()->unique()->safeEmail(),
            'email_verified_at' => now(),
            'password' => static::$password ??= Hash::make('password'),
            'role' => AdminRole::SUPPORT,
            'is_active' => true,
            'two_factor_enabled' => false,
            'remember_token' => Str::random(10),
        ];
    }

    public function superAdmin(): static
    {
        return $this->state(fn (): array => ['role' => AdminRole::SUPER_ADMIN]);
    }

    public function finance(): static
    {
        return $this->state(fn (): array => ['role' => AdminRole::FINANCE]);
    }

    public function support(): static
    {
        return $this->state(fn (): array => ['role' => AdminRole::SUPPORT]);
    }
}
