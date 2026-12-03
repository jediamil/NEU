<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class ResetStudentPasswordRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('manage-clinic') ?? false;
    }

    /** @return array<string, list<string>> */
    public function rules(): array
    {
        return [
            'password' => ['required', 'string', 'min:8', 'max:128', 'confirmed'],
        ];
    }
}
