<?php

namespace App\Http\Requests;

use App\Models\ClearanceSubmission;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class ReviseClearanceSubmissionRequest extends FormRequest
{
    private const array FAMILY_CONDITIONS = ['Hypertension', 'Diabetes', 'Heart disease', 'Stroke', 'Cancer', 'Kidney disease', 'Obesity', 'Other'];

    public function authorize(): bool
    {
        return $this->user()?->role === 'clinic';
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        $submission = $this->route('submission');
        abort_unless($submission instanceof ClearanceSubmission, 404);

        return match ($submission->component) {
            'medical_history' => $this->historyRules(),
            'physical_exam' => $this->examRules(),
            'xray' => ['image' => ['required', 'file', 'mimetypes:image/jpeg,image/png', 'max:4096']],
            default => abort(404),
        };
    }

    /** @return list<callable(Validator): void> */
    public function after(): array
    {
        return [function (Validator $validator): void {
            $submission = $this->route('submission');
            if (! $submission instanceof ClearanceSubmission || $submission->component !== 'medical_history' || $validator->errors()->isNotEmpty()) {
                return;
            }

            $conditions = (array) $this->input('payload.conditions');
            if (in_array('None reported', $conditions, true) && count($conditions) > 1) {
                $validator->errors()->add('payload.conditions', 'Choose diagnosed conditions or None reported.');
            }

            if ($this->input('payload.answers.family_history') === 'History to report' && ! array_filter((array) $this->input('payload.family'))) {
                $validator->errors()->add('payload.family', 'Choose at least one condition and family member.');
            }
        }];
    }

    /** @return array<string, mixed> */
    private function examRules(): array
    {
        $decimal = ['numeric', 'regex:/^\d{1,5}(\.\d{1,2})?$/'];
        $integer = ['integer', 'regex:/^\d{1,5}$/'];
        $fields = [
            'height_cm' => [...$decimal, 'min:0.01'],
            'weight_kg' => [...$decimal, 'min:0.01'],
            'bmi' => [...$decimal, 'min:0.01'],
            'bp_systolic' => [...$integer, 'min:1'],
            'bp_diastolic' => [...$integer, 'min:1'],
            'temperature_c' => [...$decimal, 'min:0.01'],
            'pulse_rate' => [...$integer, 'min:1'],
            'oxygen_saturation' => [...$decimal, 'between:0,100'],
            'ishihara' => ['max:150'],
            'eye_left' => ['max:50'],
            'eye_right' => ['max:50'],
        ];
        $rules = ['payload' => ['required', 'array:'.implode(',', array_keys($fields))]];
        foreach ($fields as $name => $fieldRules) {
            $rules['payload.'.$name] = ['required', 'string', ...$fieldRules];
        }

        return $rules;
    }

    /** @return array<string, mixed> */
    private function historyRules(): array
    {
        $answers = [
            'hospitalizations' => ['nullable', 'string', 'max:1600'],
            'allergies' => ['nullable', 'string', 'max:1600'],
            'cancer_type' => [Rule::requiredIf(fn (): bool => in_array('Cancer', (array) $this->input('payload.conditions'), true)), 'nullable', 'string', 'max:200'],
            'other_condition' => [Rule::requiredIf(fn (): bool => in_array('Other', (array) $this->input('payload.conditions'), true)), 'nullable', 'string', 'max:200'],
            'family_history' => ['required', 'in:History to report,None known,Unknown'],
            'other_family_condition' => [Rule::requiredIf(fn (): bool => $this->input('payload.answers.family_history') === 'History to report' && (bool) $this->input('payload.family.Other')), 'nullable', 'string', 'max:200'],
            'occupation' => ['nullable', 'string', 'max:200'],
            'activity' => ['nullable', 'in:Sedentary,Moderate,Active'],
            'smoking' => ['nullable', 'in:None,Former,Current'],
            'packs_per_day' => ['nullable', 'numeric', 'min:0'],
            'smoking_years' => ['nullable', 'numeric', 'min:0'],
            'alcohol' => ['nullable', 'in:None,Occasional,Regular'],
            'drinks_per_week' => ['nullable', 'numeric', 'min:0'],
            'sleep_hours' => ['nullable', 'numeric', 'between:0,24'],
            'sleep_quality' => ['nullable', 'in:Good,Fair,Poor'],
            'diet' => ['nullable', 'in:Omnivore,Pescatarian,Vegetarian,Vegan,Other'],
            'other_diet' => ['required_if:payload.answers.diet,Other', 'nullable', 'string', 'max:200'],
            'caffeine' => ['nullable', 'numeric', 'min:0'],
            'obgyn' => ['nullable', 'in:Yes,Not applicable'],
            'menstrual_cycle' => ['nullable', 'in:Regular,Irregular'],
            'last_menstrual_period' => ['nullable', 'date_format:Y-m-d'],
            'gravidity' => ['nullable', 'integer', 'min:0'],
            'parity' => ['nullable', 'integer', 'min:0'],
            'pregnancy_details' => ['nullable', 'string', 'max:200'],
            'pregnant' => ['nullable', 'in:Yes,No'],
            'planning_pregnancy' => ['nullable', 'in:Yes,No'],
            'menopause' => ['nullable', 'in:Yes,No'],
            'menopause_age' => ['nullable', 'integer', 'min:0'],
            'other_obgyn' => ['nullable', 'string', 'max:1000'],
        ];
        $rules = [
            'payload' => ['required', 'array:conditions,answers,family,medications,supplements'],
            'payload.conditions' => ['required', 'array', 'list', 'max:15'],
            'payload.conditions.*' => ['required', 'string', 'distinct', 'in:None reported,Hypertension,Diabetes,Heart disease,Stroke,Asthma,Thyroid disorder,Cancer,High cholesterol,Kidney disease,Liver disease,Obesity,Gout,GERD / acid reflux,Other'],
            'payload.answers' => ['required', 'array:'.implode(',', array_keys($answers))],
            'payload.family' => ['present', 'array:'.implode(',', self::FAMILY_CONDITIONS)],
            'payload.family.*' => ['array', 'list', 'max:5'],
            'payload.family.*.*' => ['required', 'string', 'in:Mother,Father,Sibling,Grandparent,Other relative'],
            'payload.medications' => ['present', 'array', 'list', 'max:20'],
            'payload.medications.*' => ['array:name,dose_frequency,purpose,prescriber,start_date,notes'],
            'payload.medications.*.name' => ['required', 'string', 'max:200'],
            'payload.medications.*.dose_frequency' => ['nullable', 'string', 'max:200'],
            'payload.medications.*.purpose' => ['nullable', 'string', 'max:200'],
            'payload.medications.*.prescriber' => ['nullable', 'string', 'max:200'],
            'payload.medications.*.start_date' => ['nullable', 'date_format:Y-m-d'],
            'payload.medications.*.notes' => ['nullable', 'string', 'max:600'],
            'payload.supplements' => ['present', 'array', 'list', 'max:20'],
            'payload.supplements.*' => ['array:name,dose_frequency,reason,notes'],
            'payload.supplements.*.name' => ['required', 'string', 'max:200'],
            'payload.supplements.*.dose_frequency' => ['nullable', 'string', 'max:200'],
            'payload.supplements.*.reason' => ['nullable', 'string', 'max:200'],
            'payload.supplements.*.notes' => ['nullable', 'string', 'max:600'],
        ];
        foreach ($answers as $name => $answerRules) {
            $rules['payload.answers.'.$name] = $answerRules;
        }

        return $rules;
    }
}
