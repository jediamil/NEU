<?php

use App\Models\Appointment;
use App\Models\Clearance;
use App\Models\Student;
use App\Models\User;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    config(['inertia.ssr.enabled' => false]);
});

test('creating a student opens its profile and creates the current school year record', function () {
    $response = $this->actingAs(User::factory()->create())->post(route('students.store'), [
        'student_number' => 'CRUD-2026-001', 'name' => 'Student Management Test',
        'program' => 'BS Information Systems', 'year_level' => 2,
        'phone' => '', 'email' => '', 'age' => '', 'section' => '', 'college' => '',
    ])->assertSessionHasNoErrors()->assertSessionHas('success');

    $student = Student::query()->sole();
    $response->assertRedirect(route('students.show', $student));
    $this->assertDatabaseHas('students', ['id' => $student->id, 'student_number' => 'CRUD-2026-001', 'phone' => '']);
    $this->assertDatabaseHas('clearances', ['student_id' => $student->id, 'school_year' => config('clinic.active_school_year'), 'status' => 'pending']);
    $this->get(route('students.show', $student))->assertOk()->assertInertia(fn (Assert $page) => $page->where('student.id', $student->id));
});

test('clinic staff can clear an optional contact number without a failed save', function () {
    $student = Student::factory()->create(['phone' => '+63 912 345 6789']);

    $this->actingAs(User::factory()->create())->patch(route('students.update', $student), [
        ...$student->only(['student_number', 'name', 'program', 'year_level']), 'phone' => '',
    ])->assertRedirect()->assertSessionHasNoErrors();

    $this->assertDatabaseHas('students', ['id' => $student->id, 'phone' => '']);
});

test('deleting a student preserves appointment and medical history and removes it from active counts', function () {
    $student = Student::factory()->create(['neon_auth_id' => 'linked-account']);
    $appointment = Appointment::factory()->for($student)->create();
    $clearance = Clearance::factory()->for($student)->create(['notes' => 'Preserved clinical history']);

    $this->actingAs(User::factory()->create())->delete(route('students.destroy', $student), ['student_number' => $student->student_number])
        ->assertRedirect(route('students.index'))->assertSessionHas('success');

    $this->assertSoftDeleted($student);
    $this->assertModelExists($appointment);
    $this->assertDatabaseHas('clearances', ['id' => $clearance->id, 'notes' => 'Preserved clinical history']);
    $this->assertDatabaseHas('students', ['id' => $student->id, 'neon_auth_id' => 'linked-account']);
    $this->get(route('students.index'))->assertOk()->assertInertia(fn (Assert $page) => $page
        ->has('students.data', 0)->where('counts.all', 0)->where('directory_counts.active', 0)->where('directory_counts.deleted', 1));
    $this->get(route('appointments.index', ['status' => 'all']))->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('appointments.data.0.student.id', $student->id));
    expect($clearance->refresh()->student->id)->toBe($student->id);
});

test('deleted students can be searched and viewed without being editable', function () {
    Student::factory()->create(['name' => 'Active Student']);
    $student = Student::factory()->create(['name' => 'Deleted Student', 'deleted_at' => now()]);

    $this->actingAs(User::factory()->create())->get(route('students.index', ['records' => 'deleted', 'search' => 'Deleted']))
        ->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('filters.records', 'deleted')->has('students.data', 1)->where('students.data.0.id', $student->id));
    $this->get(route('students.show', $student))->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('student.id', $student->id)->where('student.deleted_at', fn ($value) => $value !== null)->where('password_reset_available', false));
    $this->patch(route('students.update', $student), ['name' => 'Changed'])->assertNotFound();
    $this->assertDatabaseHas('students', ['id' => $student->id, 'name' => 'Deleted Student']);
});

test('restoring a student retains the same identity and school year history', function () {
    $student = Student::factory()->create(['deleted_at' => now(), 'neon_auth_id' => 'linked-account']);
    $clearance = Clearance::factory()->for($student)->create(['status' => 'cleared']);

    $this->actingAs(User::factory()->create())->patch(route('students.restore', $student))
        ->assertRedirect(route('students.show', $student))->assertSessionHas('success');

    $this->assertNotSoftDeleted($student);
    $this->assertDatabaseHas('students', ['id' => $student->id, 'neon_auth_id' => 'linked-account']);
    $this->assertModelExists($clearance);
    $this->get(route('students.index'))->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('students.data.0.id', $student->id)->where('counts.cleared', 1)->where('directory_counts.deleted', 0));
});

test('deletion requires confirmation of the selected student number', function () {
    $student = Student::factory()->create();

    $this->actingAs(User::factory()->create())->delete(route('students.destroy', $student), ['student_number' => 'A-DIFFERENT-STUDENT'])
        ->assertSessionHasErrors(['student_number' => 'Enter the student number shown above to confirm deletion.']);

    $this->assertNotSoftDeleted($student);
});

test('registrars cannot create update delete or restore students', function () {
    $student = Student::factory()->create();
    $deleted = Student::factory()->create(['deleted_at' => now()]);
    $this->actingAs(User::factory()->create(['role' => 'registrar']));

    $this->post(route('students.store'), [])->assertForbidden();
    $this->patch(route('students.update', $student), [])->assertForbidden();
    $this->delete(route('students.destroy', $student), ['student_number' => $student->student_number])->assertForbidden();
    $this->patch(route('students.restore', $deleted))->assertForbidden();

    $this->assertNotSoftDeleted($student);
    $this->assertSoftDeleted($deleted);
});

test('student management mutations require a signed in clinic account', function () {
    $student = Student::factory()->create();
    $deleted = Student::factory()->create(['deleted_at' => now()]);

    $this->delete(route('students.destroy', $student))->assertRedirect(route('login'));
    $this->patch(route('students.restore', $deleted))->assertRedirect(route('login'));

    $this->assertNotSoftDeleted($student);
    $this->assertSoftDeleted($deleted);
});

test('a deleted student number remains reserved until its record is restored', function () {
    $student = Student::factory()->create(['deleted_at' => now()]);

    $this->actingAs(User::factory()->create())->post(route('students.store'), [
        'student_number' => $student->student_number, 'name' => 'Duplicate Record',
        'program' => 'BS Information Systems', 'year_level' => 2,
    ])->assertSessionHasErrors('student_number');

    $this->assertDatabaseCount('students', 1);
    $this->assertSoftDeleted($student);
});

test('deleted students cannot be selected for a new clinic appointment', function () {
    $student = Student::factory()->create(['deleted_at' => now()]);
    $appointment = Appointment::factory()->for($student)->create();

    $this->actingAs(User::factory()->create())->post(route('appointments.store'), [
        'student_id' => $student->id, 'appointment_slot_id' => $appointment->appointment_slot_id, 'service' => 'physical_exam',
    ])->assertSessionHasErrors('student_id');

    $this->assertDatabaseCount('appointments', 1);
});

test('registrar clearance lookup excludes deleted students and their counts', function () {
    $student = Student::factory()->create(['deleted_at' => now()]);
    Clearance::factory()->for($student)->create(['status' => 'cleared']);

    $this->actingAs(User::factory()->create(['role' => 'registrar']))->get(route('clearances.index'))
        ->assertOk()->assertInertia(fn (Assert $page) => $page->has('students.data', 0)->where('counts.all', 0));
});
