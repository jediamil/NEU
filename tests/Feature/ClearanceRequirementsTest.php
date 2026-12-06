<?php

use App\Models\Clearance;
use App\Models\Student;
use App\Models\User;
use Inertia\Testing\AssertableInertia as Assert;

test('clinic instructions are saved per requirement and school year without verifying an item', function () {
    $record = Clearance::factory()->create(['requirement_instructions' => ['physical_exam' => 'Bring your examination form.']]);
    $priorYear = Clearance::factory()->for($record->student)->create(['school_year' => '2025-2026']);
    $otherStudent = Clearance::factory()->create();
    $submission = $record->submissions()->create(['component' => 'xray', 'request_key' => 'xray-awaiting-review', 'status' => 'submitted']);
    $page = route('clearances.show', ['student' => $record->student, 'school_year' => $record->school_year]);

    $this->actingAs(User::factory()->create())->patch(route('clearances.requirements.update', [$record->student, 'xray']), [
        'school_year' => $record->school_year,
        'instructions' => 'Upload a clear chest X-ray image showing your name.',
        'status' => 'cleared', 'xray_verified' => true,
    ])->assertRedirect($page)->assertSessionHasNoErrors()->assertSessionHas('success');

    expect($record->fresh()->requirement_instructions)->toBe([
        'physical_exam' => 'Bring your examination form.',
        'xray' => 'Upload a clear chest X-ray image showing your name.',
    ]);
    $this->assertDatabaseHas('clearances', ['id' => $record->id, 'status' => 'pending', 'xray_verified' => false]);
    $this->assertDatabaseHas('clearance_submissions', ['id' => $submission->id, 'status' => 'submitted', 'reviewed_by' => null]);
    expect($priorYear->fresh()->requirement_instructions)->toBeNull();
    expect($otherStudent->fresh()->requirement_instructions)->toBeNull();
    $this->get($page)->assertOk()->assertInertia(fn (Assert $props) => $props
        ->where('requirements.1.instructions', 'Upload a clear chest X-ray image showing your name.')
        ->where('requirements.1.status', 'submitted'));
});

test('clinic staff can save and clear instructions when a school-year record has not been created', function () {
    $student = Student::factory()->create();
    $action = route('clearances.requirements.update', [$student, 'medical_history']);
    $year = '2025-2026';
    $this->actingAs(User::factory()->create());

    $this->patch($action, ['school_year' => $year, 'instructions' => 'Include your current medications.'])
        ->assertSessionHasNoErrors();

    $record = $student->clearances()->sole();
    expect($record->requirement_instructions)->toBe(['medical_history' => 'Include your current medications.']);
    $this->assertDatabaseHas('clearances', [
        'id' => $record->id, 'school_year' => $year, 'status' => 'pending', 'student_submission_open' => false,
    ]);

    $this->patch($action, ['school_year' => $year, 'instructions' => ''])->assertSessionHasNoErrors();
    expect($record->fresh()->requirement_instructions)->toBe(['medical_history' => null]);
    $this->assertDatabaseCount('clearances', 1);
});

test('editing instructions preserves confirmed clearance and its verification', function () {
    $record = Clearance::factory()->create([
        'status' => 'cleared', 'physical_exam' => true, 'xray_verified' => true, 'documents_received' => true,
        'reviewed_by' => User::factory(), 'reviewed_at' => now(),
    ]);

    $this->actingAs(User::factory()->create())->patch(route('clearances.requirements.update', [$record->student, 'xray']), [
        'school_year' => $record->school_year, 'instructions' => 'Keep a copy for your records.',
    ])->assertSessionHasNoErrors();

    $this->assertDatabaseHas('clearances', [
        'id' => $record->id, 'status' => 'cleared', 'physical_exam' => true, 'xray_verified' => true, 'documents_received' => true,
        'reviewed_by' => $record->reviewed_by, 'reviewed_at' => $record->reviewed_at,
    ]);
});

test('requirement instructions require clinic access', function (string $role) {
    $record = Clearance::factory()->create();
    $url = route('clearances.requirements.update', [$record->student, 'xray']);
    $data = ['school_year' => $record->school_year, 'instructions' => 'Bring your X-ray.'];

    $this->patch($url, $data)->assertRedirect(route('login'));
    $this->actingAs(User::factory()->create(['role' => $role]))->patch($url, $data)->assertForbidden();

    expect($record->fresh()->requirement_instructions)->toBeNull();
})->with(['registrar', 'student']);

test('invalid instructions cannot change the checklist', function (array $data, string $error) {
    $record = Clearance::factory()->create();

    $this->actingAs(User::factory()->create())->patch(route('clearances.requirements.update', [$record->student, 'xray']), $data)
        ->assertSessionHasErrors($error);

    expect($record->fresh()->requirement_instructions)->toBeNull();
})->with([
    'missing instructions' => [['school_year' => '2026-2027'], 'instructions'],
    'invalid instructions' => [['school_year' => '2026-2027', 'instructions' => ['unexpected']], 'instructions'],
    'instructions too long' => [['school_year' => '2026-2027', 'instructions' => str_repeat('a', 1501)], 'instructions'],
    'missing school year' => [['instructions' => 'Bring a copy.'], 'school_year'],
    'invalid school year' => [['school_year' => '2026-2028', 'instructions' => 'Bring a copy.'], 'school_year'],
]);

test('unknown checklist requirements are not created', function () {
    $record = Clearance::factory()->create();

    $this->actingAs(User::factory()->create())->patch(route('clearances.requirements.update', [$record->student, 'unknown']), [
        'school_year' => $record->school_year, 'instructions' => 'Unexpected requirement.',
    ])->assertNotFound();

    expect($record->fresh()->requirement_instructions)->toBeNull();
});
