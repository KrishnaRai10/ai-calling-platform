<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class PaymentGateway extends Model
{
    use HasFactory;

    protected $fillable = [
        'provider',
        'display_name',
        'is_active',
        'is_test_mode',
        'publishable_key',
        'secret_key',
        'webhook_secret',
    ];

    /**
     * Never serialize raw encrypted gateway credentials.
     *
     * @var list<string>
     */
    protected $hidden = [
        'publishable_key',
        'secret_key',
        'webhook_secret',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'is_active' => 'boolean',
            'is_test_mode' => 'boolean',
            'publishable_key' => 'encrypted',
            'secret_key' => 'encrypted',
            'webhook_secret' => 'encrypted',
        ];
    }

    public static function maskKey(?string $value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }

        $length = strlen($value);
        if ($length <= 8) {
            return str_repeat('*', $length);
        }

        $prefixEnd = str_contains($value, '_') ? min(8, (int) strpos($value, '_', 3) + 1) : 4;
        $prefix = substr($value, 0, max(4, $prefixEnd));
        $suffix = substr($value, -4);

        return $prefix.'••••••••'.$suffix;
    }

    /**
     * @return array<string, mixed>
     */
    public function toMaskedArray(): array
    {
        return [
            'id' => $this->id,
            'provider' => $this->provider,
            'display_name' => $this->display_name,
            'is_active' => $this->is_active,
            'is_test_mode' => $this->is_test_mode,
            'publishable_key_masked' => self::maskKey($this->publishable_key),
            'secret_key_masked' => self::maskKey($this->secret_key),
            'webhook_secret_masked' => self::maskKey($this->webhook_secret),
            'has_publishable_key' => ! empty($this->publishable_key),
            'has_secret_key' => ! empty($this->secret_key),
            'has_webhook_secret' => ! empty($this->webhook_secret),
            'updated_at' => $this->updated_at,
        ];
    }
}
