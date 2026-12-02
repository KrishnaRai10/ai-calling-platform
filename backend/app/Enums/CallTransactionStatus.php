<?php

namespace App\Enums;

enum CallTransactionStatus: string
{
    case COMPLETED = 'completed';
    case FAILED = 'failed';
    case NO_ANSWER = 'no_answer';
    case DECLINED = 'declined';
}
