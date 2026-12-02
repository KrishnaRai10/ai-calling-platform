<?php

namespace App\Models;

use App\Enums\AgentDirection;
use App\Enums\CallTransactionStatus;
use App\Enums\CallType;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CallTransaction extends Model
{
    use HasFactory;

    protected $fillable = [
        'call_uuid',
        'organization_id',
        'agent_id',
        'campaign_id',
        'direction',
        'call_type',
        'from_number',
        'to_number',
        'duration_seconds',
        'cost_amount',
        'revenue_amount',
        'profit_amount',
        'credits_used',
        'status',
        'started_at',
        'ended_at',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'direction' => AgentDirection::class,
            'call_type' => CallType::class,
            'duration_seconds' => 'integer',
            'cost_amount' => 'decimal:4',
            'revenue_amount' => 'decimal:4',
            'profit_amount' => 'decimal:4',
            'credits_used' => 'decimal:4',
            'status' => CallTransactionStatus::class,
            'started_at' => 'datetime',
            'ended_at' => 'datetime',
        ];
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class)->withTrashed();
    }

    public function agent(): BelongsTo
    {
        return $this->belongsTo(Agent::class)->withTrashed();
    }

    public function campaign(): BelongsTo
    {
        return $this->belongsTo(Campaign::class);
    }
}
