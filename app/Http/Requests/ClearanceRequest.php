<?php

namespace App\Http\Requests;

use App\Rules\SchoolYear;
use Illuminate\Foundation\Http\FormRequest;

class ClearanceRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->role === 'clinic';
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'school_year' => ['required', new SchoolYear],
            'status' => ['required', 'in:cleared'],
            'notes' => ['nullable', 'string', 'max:3000'],
            'editing_confirmation' => ['sometimes', 'boolean'],
        ];
    }
}
