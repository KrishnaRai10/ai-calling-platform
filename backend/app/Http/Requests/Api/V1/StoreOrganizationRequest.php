<?php

namespace App\Http\Requests\Api\V1;

use App\Enums\OrganizationStatus;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreOrganizationRequest extends FormRequest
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
            'name' => ['required', 'string', 'max:255'],
            'slug' => ['nullable', 'string', 'max:255', 'unique:organizations,slug'],
            'email' => ['required', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'regex:/^\+[1-9]\d{6,14}$/'],
            'status' => ['sometimes', Rule::enum(OrganizationStatus::class)],
            'wallet_balance' => ['sometimes', 'numeric', 'min:0'],
            'concurrency_limit' => ['sometimes', 'integer', 'min:1', 'max:200'],
            'feature_sms' => ['sometimes', 'boolean'],
            'feature_call_transfer' => ['sometimes', 'boolean'],
            'feature_caller_memory' => ['sometimes', 'boolean'],
        ];
    }
}
