<?php

namespace App\Http\Requests\Api\V1;

class UpdateAgentRequest extends BaseAgentRequest
{
    protected function isCreate(): bool
    {
        return false;
    }
}
