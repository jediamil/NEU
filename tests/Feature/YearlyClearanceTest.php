<?php

use App\Models\Clearance;
use App\Models\Student;
use App\Models\User;
use Carbon\CarbonImmutable;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->travelTo(new CarbonImmutable('2026-11-24 09:00:00'));
});

test('yearly medical records preserve earlier student information and examination results', function () {
    $student = Student::factory()->create(['year_level' => 1]);
    $user = User::factory()->create();
    $earlier = Clearance::factory()->for($student)->create([
        'school_year' => '2026-2027',
        'status' => 'cleared',
        'student_snapshot' => $student->clearanceSnapshot(),
        'exam_data' => ['height_cm' => 170.5, 'has_cough' => false, 'has_colds' => null, 'has_allergies' => true, 'allergy_details' => 'Pollen'],
        'reviewed_by' => $user->id,
        'reviewed_at' => now(),
    ]);
    $student->update(['year_level' => 4]);
    Clearance::factory()->for($student)->create([
        'school_year' => '2027-2028', 'physical_exam' => true, 'documents_received' => true, 'xray_verified' => true,
    ]);

    $this->actingAs($user)->patch(route('clearances.update', $student), ['school_year' => '2027-2028', 'status' => 'cleared'])
        ->assertSessionHasNoErrors();

    $this->assertDatabaseCount('clearances', 2);
    $this->get(route('clearances.show', ['student' => $student, 'school_year' => '2026-2027']))
        ->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('record.student_snapshot.year_level', 1)
        ->where('record.exam_data.height_cm', 170.5)
        ->where('record.exam_data.has_cough', false)
        ->where('record.exam_data.has_colds', null)
        ->where('record.exam_data.allergy_details', 'Pollen'));
    expect($student->clearances()->where('school_year', '2027-2028')->firstOrFail()->student_snapshot['year_level'])->toBe(4);
    $this->assertDatabaseHas('clearances', ['id' => $earlier->id, 'reviewed_by' => $user->id, 'reviewed_at' => '2026-11-24 09:00:00']);
});

test('sign-off uses the signed-in reviewer and preserves the saved snapshot on repeat requests', function () {
    $student = Student::factory()->create(['year_level' => 2]);
    $record = Clearance::factory()->for($student)->create([
        'student_snapshot' => $student->clearanceSnapshot(), 'physical_exam' => true, 'documents_received' => true, 'xray_verified' => true,
    ]);
    $user = User::factory()->create();

    $this->actingAs($user)->patch(route('clearances.update', $student), [
        'school_year' => '2026-2027', 'status' => 'cleared',
        'student_snapshot' => ['year_level' => 6], 'reviewed_by' => 999, 'notes' => 'Signed record.',
    ])->assertSessionHasNoErrors();
    $this->actingAs(User::factory()->create())->patch(route('clearances.update', $student), [
        'school_year' => '2026-2027', 'status' => 'cleared', 'notes' => 'Repeated request.',
    ])->assertSessionHasNoErrors();

    $this->assertDatabaseCount('clearances', 1);
    $this->assertDatabaseHas('clearances', ['id' => $record->id, 'reviewed_by' => $user->id, 'notes' => 'Signed record.']);
    expect($record->fresh()->student_snapshot['year_level'])->toBe(2);
});

test('clinic staff can edit the student note on a confirmed clearance', function () {
    $firstReviewer = User::factory()->create();
    $reviewer = User::factory()->create();
    $student = Student::factory()->create(['year_level' => 2]);
    $record = Clearance::factory()->for($student)->create([
        'school_year' => '2025-2026', 'status' => 'cleared', 'notes' => 'First note.',
        'physical_exam' => true, 'documents_received' => true, 'xray_verified' => true,
        'reviewed_by' => $firstReviewer->id, 'reviewed_at' => now()->subDay(),
        'student_snapshot' => $student->clearanceSnapshot(),
    ]);

    $this->actingAs($reviewer)->patch(route('clearances.update', $student), [
        'school_year' => $record->school_year, 'status' => 'cleared',
        'editing_confirmation' => true, 'notes' => 'Updated note.',
    ])->assertRedirect(route('clearances.show', ['student' => $student, 'school_year' => $record->school_year]))
        ->assertSessionHasNoErrors();

    $this->assertDatabaseHas('clearances', [
        'id' => $record->id, 'status' => 'cleared', 'notes' => 'Updated note.',
        'reviewed_by' => $reviewer->id, 'reviewed_at' => '2026-11-24 09:00:00',
    ]);
    expect($record->fresh()->student_snapshot)->toBe($record->student_snapshot);
});

test('saving a follow-up replaces a confirmed assessment and the year can be confirmed again', function () {
    $reviewer = User::factory()->create();
    $record = Clearance::factory()->create([
        'status' => 'cleared', 'notes' => 'Previous clearance note.',
        'physical_exam' => true, 'documents_received' => true, 'xray_verified' => true,
        'reviewed_by' => $reviewer->id, 'reviewed_at' => now()->subDay(),
    ]);
    $url = route('clearances.show', ['student' => $record->student, 'school_year' => $record->school_year]);

    $this->actingAs($reviewer)->patch(route('clearances.follow-up.update', $record->student), [
        'school_year' => $record->school_year, 'editing_confirmation' => true,
        'student_follow_up' => 'medication', 'student_follow_up_note' => 'Contact the clinic.',
    ])->assertRedirect($url)->assertSessionHasNoErrors();

    $this->assertDatabaseHas('clearances', [
        'id' => $record->id, 'status' => 'incomplete', 'student_follow_up' => 'medication',
        'student_follow_up_note' => 'Contact the clinic.', 'notes' => null, 'reviewed_at' => null, 'reviewed_by' => null,
        'physical_exam' => true, 'documents_received' => true, 'xray_verified' => true,
    ]);

    $this->patch(route('clearances.update', $record->student), [
        'school_year' => $record->school_year, 'status' => 'cleared',
        'editing_confirmation' => false, 'notes' => 'Updated clearance note.',
    ])->assertRedirect($url)->assertSessionHasNoErrors();

    $this->assertDatabaseHas('clearances', [
        'id' => $record->id, 'status' => 'cleared', 'notes' => 'Updated clearance note.',
        'student_follow_up' => null, 'student_follow_up_note' => null,
    ]);
});

test('a follow-up submitted before confirmation cannot replace a confirmed clearance', function () {
    $record = Clearance::factory()->create(['status' => 'cleared', 'notes' => 'Confirmed note.']);

    $this->actingAs(User::factory()->create())->patch(route('clearances.follow-up.update', $record->student), [
        'school_year' => $record->school_year, 'editing_confirmation' => false, 'student_follow_up' => 'medical_treatment',
    ])->assertSessionHasErrors(['student_follow_up' => 'The confirmation status changed. Review the current record and try again.']);

    $this->assertDatabaseHas('clearances', [
        'id' => $record->id, 'status' => 'cleared', 'student_follow_up' => null, 'notes' => 'Confirmed note.',
    ]);
});

test('editing a prior confirmation still requires all three checks', function () {
    $record = Clearance::factory()->create(['status' => 'cleared', 'notes' => 'Confirmed note.']);

    $this->actingAs(User::factory()->create())->patch(route('clearances.update', $record->student), [
        'school_year' => $record->school_year, 'status' => 'cleared',
        'editing_confirmation' => true, 'notes' => 'Updated note.',
    ])->assertSessionHasErrors(['status' => 'Verify all three items before confirming clearance.']);

    $this->assertDatabaseHas('clearances', ['id' => $record->id, 'notes' => 'Confirmed note.']);
});

test('an unsaved year opens without creating or overwriting a record', function () {
    $student = Student::factory()->create();
    Clearance::factory()->for($student)->create();

    $this->actingAs(User::factory()->create())->get(route('clearances.show', ['student' => $student, 'school_year' => '2027-2028']))
        ->assertOk()->assertInertia(fn (Assert $page) => $page->component('clearances/show')->where('record', null)->where('school_year', '2027-2028')->missing('history'));
    $this->get(route('students.show', $student))
        ->assertOk()->assertInertia(fn (Assert $page) => $page->component('students/show')->has('clearance_history', 1));

    $this->assertDatabaseCount('clearances', 1);
});

test('clinic staff can open a past year once and view the three requirements in order', function () {
    $student = Student::factory()->create();
    $this->actingAs(User::factory()->create());
    $year = '2024-2025';
    $url = route('clearances.show', ['student' => $student, 'school_year' => $year]);
    $action = route('students.school-years.store', $student);

    $this->post($action, ['school_year' => $year])->assertRedirect($url);
    $this->post($action, ['school_year' => $year])->assertRedirect($url);
    $this->assertDatabaseCount('clearances', 1);
    $this->get($url)->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('record.school_year', $year)
        ->where('record.student_submission_open', true)
        ->has('requirements', 3)
        ->where('requirements.0.component', 'physical_exam')
        ->where('requirements.1.component', 'xray')
        ->where('requirements.2.component', 'medical_history'));
});

test('opening an existing confirmed year leaves it closed to submissions', function () {
    $record = Clearance::factory()->create([
        'school_year' => '2024-2025',
        'status' => 'cleared',
    ]);
    $this->actingAs(User::factory()->create())
        ->post(route('students.school-years.store', $record->student), ['school_year' => $record->school_year])
        ->assertRedirect(route('clearances.show', ['student' => $record->student, 'school_year' => $record->school_year]));

    $this->assertDatabaseCount('clearances', 1);
    expect($record->fresh()->student_submission_open)->toBeFalse();
});

test('clinic staff cannot open an invalid or future school year', function (string $year) {
    $student = Student::factory()->create();
    $this->actingAs(User::factory()->create())
        ->post(route('students.school-years.store', $student), ['school_year' => $year])
        ->assertSessionHasErrors('school_year');

    $this->assertDatabaseCount('clearances', 0);
})->with(['nonconsecutive' => '2024-2026', 'future' => '2198-2199']);

test('registrars cannot open a year or publish an assessment', function () {
    $record = Clearance::factory()->create();
    $this->actingAs(User::factory()->create(['role' => 'registrar']))
        ->post(route('students.school-years.store', $record->student), ['school_year' => '2024-2025'])
        ->assertForbidden();
    $this->patch(route('clearances.follow-up.update', $record->student), [
        'school_year' => $record->school_year,
        'student_follow_up' => 'medication',
    ])->assertForbidden();
    $this->patch(route('clearances.update', $record->student), [
        'school_year' => $record->school_year, 'status' => 'cleared',
        'editing_confirmation' => true, 'notes' => 'Registrar note.',
    ])->assertForbidden();
    $this->assertDatabaseCount('clearances', 1);
    expect($record->fresh()->student_follow_up)->toBeNull();
});

test('registrars cannot open clinical records or receive exam notes snapshots or reviewer identity', function () {
    $student = Student::factory()->create();
    Clearance::factory()->for($student)->create(['notes' => 'Private clearance note', 'student_snapshot' => $student->clearanceSnapshot(), 'exam_data' => ['physician_notes' => 'Private clinical note']]);
    $user = User::factory()->create(['role' => 'registrar']);

    $this->actingAs($user)->get(route('clearances.show', $student))->assertForbidden();
    $this->actingAs($user)->get(route('clearances.index'))->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('students.data.0.clearance.school_year', '2026-2027')
        ->missing('students.data.0.clearance.exam_data')->missing('students.data.0.clearance.notes')
        ->missing('students.data.0.clearance.student_snapshot')->missing('students.data.0.clearance.reviewed_by')
        ->missing('students.data.0.clearance.physical_exam')->missing('students.data.0.email'));
});

test('guests cannot read or update clinical records', function () {
    $student = Student::factory()->create();

    $this->get(route('clearances.show', $student))->assertRedirect(route('login'));
    $this->patch(route('clearances.update', $student), [])->assertRedirect(route('login'));

    $this->assertDatabaseCount('clearances', 0);
});

test('clearance lookup and dashboard use the selected or active year instead of an older cleared record', function () {
    $student = Student::factory()->create();
    Clearance::factory()->for($student)->create(['school_year' => '2025-2026', 'status' => 'cleared']);
    $this->actingAs(User::factory()->create());

    $this->get(route('clearances.index'))->assertOk()->assertInertia(fn (Assert $page) => $page->where('counts.pending', 1)->where('counts.cleared', 0)->where('students.data.0.clearance', null));
    $this->get(route('clearances.index', ['school_year' => '2025-2026', 'status' => 'cleared']))->assertOk()->assertInertia(fn (Assert $page) => $page->where('counts.cleared', 1)->has('students.data', 1));
    $this->get(route('dashboard'))->assertOk()->assertInertia(fn (Assert $page) => $page->where('stats.cleared', 0)->where('stats.pending_clearances', 1));
});

test('sign-off rejects an invalid school year decision or note', function (string $key, mixed $value) {
    $student = Student::factory()->create();
    $payload = ['school_year' => '2026-2027', 'status' => 'cleared'];
    data_set($payload, $key, $value);

    $this->actingAs(User::factory()->create())->patch(route('clearances.update', $student), $payload)->assertSessionHasErrors($key);

    $this->assertDatabaseCount('clearances', 0);
})->with([
    'invalid year format' => ['school_year', '2026'],
    'non consecutive year' => ['school_year', '2026-2028'],
    'invalid decision' => ['status', 'pending'],
    'invalid note' => ['notes', ['unexpected']],
]);

test('sign-off requires a school year and final decision', function () {
    $student = Student::factory()->create();

    $this->actingAs(User::factory()->create())->patch(route('clearances.update', $student), [])
        ->assertSessionHasErrors(['school_year', 'status']);

    $this->assertDatabaseCount('clearances', 0);
});
