<?php

namespace App\Http\Requests\Api\V1;

use App\Enums\AgentDirection;
use App\Enums\AgentStatus;
use App\Enums\CallType;
use App\Models\Agent;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

abstract class BaseAgentRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    abstract protected function isCreate(): bool;

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        $req = $this->isCreate() ? 'required' : 'sometimes';

        return [
            'organization_id' => [$req, 'integer', Rule::exists('organizations', 'id')->whereNull('deleted_at')],
            'name' => [$req, 'string', 'max:255'],
            'status' => ['sometimes', Rule::enum(AgentStatus::class)],
            'direction' => [$req, Rule::enum(AgentDirection::class)],
            'call_type' => [$req, Rule::enum(CallType::class)],
            'phone_number' => ['nullable', 'string', 'regex:/^\+[1-9]\d{6,14}$/'],
            'voice' => [$req, 'string', 'max:100'],
            'languages' => [$req, 'array', 'min:1'],
            'languages.*' => ['required', 'string', 'max:24'],
            'call_transfer_enabled' => ['sometimes', 'boolean'],
            'call_transfer_number' => ['nullable', 'string', 'regex:/^\+[1-9]\d{6,14}$/'],
            'call_transfer_conditions' => ['nullable', 'array'],
            'system_prompt' => ['nullable', 'string', 'max:5000'],
        ];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            /** @var Agent|null $existing */
            $existing = $this->route('agent');

            $transferEnabled = $this->has('call_transfer_enabled')
                ? $this->boolean('call_transfer_enabled')
                : ($existing?->call_transfer_enabled ?? false);

            $transferNumber = $this->exists('call_transfer_number')
                ? $this->input('call_transfer_number')
                : $existing?->call_transfer_number;

            if ($transferEnabled && empty($transferNumber)) {
                $validator->errors()->add(
                    'call_transfer_number',
                    'Call transfer number is required when call transfer is enabled.'
                );
            }
        });
    }
}
