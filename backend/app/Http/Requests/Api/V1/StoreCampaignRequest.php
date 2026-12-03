<?php

namespace App\Http\Requests\Api\V1;

use Illuminate\Foundation\Http\FormRequest;

class StoreCampaignRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'organization_id' => ['required', 'integer', 'exists:organizations,id'],
            'agent_id' => ['required', 'integer', 'exists:agents,id'],
            'name' => ['required', 'string', 'max:255'],
            'outbound_number' => ['required', 'string', 'regex:/^\+[1-9]\d{6,14}$/'],
            'concurrency_limit' => ['nullable', 'integer', 'min:1', 'max:100'],
            'start_immediately' => ['sometimes', 'boolean'],
            'contacts_file' => ['nullable', 'file', 'mimes:csv,txt,xlsx', 'max:10240'],
            'contacts' => ['nullable', 'array', 'min:1'],
        ];
    }
}
