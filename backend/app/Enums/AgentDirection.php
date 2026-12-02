<?php

namespace App\Enums;

enum AgentDirection: string
{
    case INBOUND = 'inbound';
    case OUTBOUND = 'outbound';
}
