<?php

use App\Models\Appointment;
use App\Models\Clearance;
use App\Models\Student;
use App\Models\User;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    config(['inertia.ssr.enabled' => false]);
});

test('clinic student records and appointment identities expose the shared photo without its storage identifier', function () {
    $url = 'https://res.cloudinary.com/avatars-test/image/upload/v1/student.jpg';
    $student = Student::factory()->create(['avatar_url' => $url, 'avatar_public_id' => 'private-storage-id']);
    $appointment = Appointment::factory()->for($student)->create();

    $this->actingAs(User::factory()->create())->get(route('students.index'))
        ->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('students.data.0.avatar_url', $url)
        ->missing('students.data.0.avatar_public_id'));
    $this->get(route('students.show', $student))->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('student.avatar_url', $url)->missing('student.avatar_public_id'));
    $this->get(route('clearances.show', $student))->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('student.avatar_url', $url)->missing('student.avatar_public_id'));
    expect($appointment->load('student')->summary()['student'])->toHaveKey('avatar_url', $url)->not->toHaveKey('avatar_public_id');
});

test('registrars receive the identifying photo without private account or clinic fields', function () {
    $url = 'https://res.cloudinary.com/avatars-test/image/upload/v1/student.jpg';
    $student = Student::factory()->create(['avatar_url' => $url, 'avatar_public_id' => 'private-storage-id']);
    Clearance::factory()->for($student)->create(['notes' => 'Private clinic note']);

    $this->actingAs(User::factory()->create(['role' => 'registrar']))->get(route('clearances.index'))
        ->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('students.data.0.avatar_url', $url)
        ->missing('students.data.0.avatar_public_id')
        ->missing('students.data.0.neon_auth_id')
        ->missing('students.data.0.clearance.notes'));
});

test('ordinary student information edits cannot replace the verified avatar URL', function () {
    $url = 'https://res.cloudinary.com/avatars-test/image/upload/v1/student.jpg';
    $student = Student::factory()->create(['avatar_url' => $url, 'avatar_public_id' => 'private-storage-id']);

    $this->actingAs(User::factory()->create())->patch(route('students.update', $student), [
        ...$student->only(['student_number', 'name', 'program', 'year_level']),
        'avatar_url' => 'https://untrusted.example/photo.svg', 'avatar_public_id' => 'another-photo',
    ])->assertRedirect()->assertSessionHasNoErrors();

    $this->assertDatabaseHas('students', ['id' => $student->id, 'avatar_url' => $url, 'avatar_public_id' => 'private-storage-id']);
});
