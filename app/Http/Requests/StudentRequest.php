<?php

namespace App\Http\Requests;

use App\Models\Student;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StudentRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->role === 'clinic';
    }

    protected function prepareForValidation(): void
    {
        if ($this->has('phone') && $this->input('phone') === null) {
            $this->merge(['phone' => '']);
        }
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        $student = $this->route('student');

        return [
            'student_number' => ['required', 'string', 'max:30', Rule::unique('students')->ignore($student instanceof Student ? $student->id : null)],
            'name' => ['required', 'string', 'max:150'],
            'email' => ['nullable', 'email', 'max:150'],
            'phone' => ['nullable', 'string', 'regex:/^[+\d()\s-]{7,25}$/', 'max:25'],
            'program' => ['required', 'string', 'max:120'],
            'college' => ['nullable', 'string', 'max:150'],
            'year_level' => ['required', 'integer', 'between:1,6'],
            'age' => ['nullable', 'integer', 'between:1,130'],
            'section' => ['nullable', 'string', 'max:60'],
        ];
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return ['phone' => 'contact number'];
    }
}
