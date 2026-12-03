<?php

namespace App\Http\Requests\Api\V1;

use App\Enums\PackageStatus;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StorePackageRequest extends FormRequest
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
            'description' => ['nullable', 'string', 'max:1000'],
            'price_cents' => ['required', 'integer', 'min:50'],
            'currency' => ['sometimes', 'string', 'size:3'],
            'credits' => ['required', 'numeric', 'min:1'],
            'status' => ['sometimes', Rule::enum(PackageStatus::class)],
            'stripe_price_id' => ['nullable', 'string', 'max:255'],
        ];
    }
}
