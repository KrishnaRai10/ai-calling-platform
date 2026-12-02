<?php

namespace App\Models;

use App\Enums\PackageStatus;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Package extends Model
{
    use HasFactory;

    protected $fillable = [
        'name',
        'description',
        'price_cents',
        'currency',
        'credits',
        'status',
        'stripe_price_id',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'price_cents' => 'integer',
            'credits' => 'decimal:2',
            'status' => PackageStatus::class,
        ];
    }

    public function purchases(): HasMany
    {
        return $this->hasMany(PackagePurchase::class);
    }
}
