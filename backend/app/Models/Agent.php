<?php

namespace App\Models;

use App\Enums\AgentDirection;
use App\Enums\AgentStatus;
use App\Enums\CallType;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Agent extends Model
{
    use HasFactory, SoftDeletes;

    protected $fillable = [
        'organization_id',
        'name',
        'status',
        'direction',
        'call_type',
        'phone_number',
        'voice',
        'languages',
        'call_transfer_enabled',
        'call_transfer_number',
        'call_transfer_conditions',
        'system_prompt',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'status' => AgentStatus::class,
            'direction' => AgentDirection::class,
            'call_type' => CallType::class,
            'languages' => 'array',
            'call_transfer_enabled' => 'boolean',
            'call_transfer_conditions' => 'array',
        ];
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class)->withTrashed();
    }

    public function campaigns(): HasMany
    {
        return $this->hasMany(Campaign::class);
    }

    public function callTransactions(): HasMany
    {
        return $this->hasMany(CallTransaction::class);
    }
}
