<?php

namespace App\Enums;

enum CampaignStatus: string
{
    case DRAFT = 'draft';
    case RUNNING = 'running';
    case PAUSED = 'paused';
    case STOPPED = 'stopped';
    case COMPLETED = 'completed';

    public function isActive(): bool
    {
        return in_array($this, [self::RUNNING, self::PAUSED], true);
    }

    /**
     * @return list<string>
     */
    public static function activeValues(): array
    {
        return [self::RUNNING->value, self::PAUSED->value];
    }
}
