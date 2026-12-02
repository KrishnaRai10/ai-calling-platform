<?php

namespace App\Enums;

enum CampaignContactStatus: string
{
    case PENDING = 'pending';
    case DIALING = 'dialing';
    case IN_PROGRESS = 'in_progress';
    case ENDED = 'ended';
    case DECLINED = 'declined';
    case UNANSWERED = 'unanswered';
    case FAILED = 'failed';
    case CANCELLED = 'cancelled';

    /**
     * Statuses representing contacts not yet finalized in an active campaign.
     *
     * @return list<string>
     */
    public static function openValues(): array
    {
        return [
            self::PENDING->value,
            self::DIALING->value,
            self::IN_PROGRESS->value,
        ];
    }

    /**
     * @return list<string>
     */
    public static function inFlightValues(): array
    {
        return [
            self::DIALING->value,
            self::IN_PROGRESS->value,
        ];
    }
}
