<?php

namespace App\Http\Requests;

use App\Models\Student;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class DeleteStudentRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return $this->user()?->role === 'clinic';
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        $student = $this->route('student');

        return ['student_number' => ['required', 'string', Rule::in([$student instanceof Student ? $student->student_number : null])]];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return ['student_number.in' => 'Enter the student number shown above to confirm deletion.'];
    }
}
