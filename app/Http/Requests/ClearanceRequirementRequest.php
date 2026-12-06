<?php

namespace App\Http\Requests;

use App\Rules\SchoolYear;
use Illuminate\Foundation\Http\FormRequest;

class ClearanceRequirementRequest extends FormRequest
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
            'instructions' => ['present', 'nullable', 'string', 'max:1500'],
        ];
    }
}
