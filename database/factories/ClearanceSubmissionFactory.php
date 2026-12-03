<?php

namespace Database\Factories;

use App\Models\Clearance;
use App\Models\ClearanceSubmission;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/**
 * @extends Factory<ClearanceSubmission>
 */
class ClearanceSubmissionFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'clearance_id' => Clearance::factory(),
            'component' => 'medical_history',
            'request_key' => (string) Str::uuid(),
            'status' => 'submitted',
            'payload' => [
                'conditions' => ['None reported'],
                'answers' => ['family_history' => 'None known'],
                'family' => (object) [],
                'medications' => [],
                'supplements' => [],
            ],
        ];
    }
}
