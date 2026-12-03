<?php

namespace App\Http\Requests\Api\V1;

class StoreAgentRequest extends BaseAgentRequest
{
    protected function isCreate(): bool
    {
        return true;
    }
}
