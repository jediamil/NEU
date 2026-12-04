<?php

namespace App\Http\Requests;

use App\Rules\SchoolYear;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

class OpenSchoolYearRequest extends FormRequest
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
        ];
    }

    /** @return list<callable(Validator): void> */
    public function after(): array
    {
        return [function (Validator $validator): void {
            if (! $validator->errors()->has('school_year') && $this->string('school_year')->toString() > config('clinic.active_school_year')) {
                $validator->errors()->add('school_year', 'Choose the active school year or an earlier year.');
            }
        }];
    }
}
