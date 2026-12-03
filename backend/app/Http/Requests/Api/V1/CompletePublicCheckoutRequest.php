<?php

namespace App\Http\Requests\Api\V1;

use Illuminate\Foundation\Http\FormRequest;

class CompletePublicCheckoutRequest extends FormRequest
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
            'session_id' => ['required', 'string'],
            'customer_email' => ['required', 'email', 'max:255'],
            'cardholder_name' => ['required', 'string', 'max:255'],
            'card_number' => ['required', 'string', 'min:12', 'max:24'],
            'card_expiry' => ['required', 'string', 'max:10'],
            'card_cvc' => ['required', 'string', 'min:3', 'max:4'],
        ];
    }
}
