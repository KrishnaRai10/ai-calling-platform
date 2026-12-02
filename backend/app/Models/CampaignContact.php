<?php

namespace App\Models;

use App\Enums\CampaignContactStatus;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CampaignContact extends Model
{
    use HasFactory;

    protected $fillable = [
        'campaign_id',
        'organization_id',
        'phone_number',
        'name',
        'context',
        'custom_columns',
        'status',
        'attempts',
        'duration_seconds',
        'last_error',
        'dialed_at',
        'ended_at',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'custom_columns' => 'array',
            'status' => CampaignContactStatus::class,
            'attempts' => 'integer',
            'duration_seconds' => 'integer',
            'dialed_at' => 'datetime',
            'ended_at' => 'datetime',
        ];
    }

    public function campaign(): BelongsTo
    {
        return $this->belongsTo(Campaign::class);
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class)->withTrashed();
    }
}
