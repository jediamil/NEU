<?php

namespace App\Http\Requests;

use App\Rules\SchoolYear;
use Illuminate\Foundation\Http\FormRequest;

class ClearanceFollowUpRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->role === 'clinic';
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'school_year' => ['required', new SchoolYear],
            'student_follow_up' => ['present', 'nullable', 'in:medical_treatment,medication,pre_enrollment_requirements,further_evaluation'],
            'student_follow_up_note' => ['nullable', 'string', 'max:1500'],
            'editing_confirmation' => ['sometimes', 'boolean'],
        ];
    }
}
