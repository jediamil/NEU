<?php

use App\Models\Student;
use App\Models\User;
use Inertia\Testing\AssertableInertia as Assert;

test('clinic staff can save contact information without changing the linked mobile account', function () {
    $student = Student::factory()->create();
    $profileUrl = route('students.show', $student);
    $payload = [
        ...$student->only(['name', 'student_number', 'program', 'year_level']),
        'age' => 21,
        'section' => '4A',
        'email' => 'contact@example.test',
        'phone' => '+63 912 345 6789',
        'neon_auth_id' => 'different-account',
    ];

    $this->actingAs(User::factory()->create())->from($profileUrl)
        ->patch(route('students.update', $student), $payload)
        ->assertRedirect($profileUrl)
        ->assertSessionHasNoErrors();

    $this->assertDatabaseHas('students', [
        'id' => $student->id, 'age' => 21, 'section' => '4A',
        'email' => 'contact@example.test', 'phone' => '+63 912 345 6789',
        'neon_auth_id' => $student->neon_auth_id,
    ]);
    $this->get($profileUrl)->assertOk()->assertInertia(fn (Assert $page) => $page
        ->component('students/show')
        ->where('student.age', 21)
        ->where('student.section', '4A')
        ->where('student.email', 'contact@example.test')
        ->where('student.phone', '+63 912 345 6789')
        ->missing('appointments')
        ->missing('student.clearance')
        ->missing('student.neon_auth_id'));
});

test('clinic staff can clear optional age and section', function () {
    $student = Student::factory()->create(['age' => 20, 'section' => '3B']);
    $payload = [
        ...$student->only(['name', 'student_number', 'program', 'year_level']),
        'age' => '',
        'section' => '',
    ];

    $this->actingAs(User::factory()->create())
        ->patch(route('students.update', $student), $payload)
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $this->assertDatabaseHas('students', ['id' => $student->id, 'age' => null, 'section' => null]);
});

test('invalid age, section, and contact number leave the student profile unchanged', function () {
    $student = Student::factory()->create(['age' => 22, 'section' => '4A']);
    $payload = [
        ...$student->only(['name', 'student_number', 'program', 'year_level']),
        'age' => -1,
        'section' => str_repeat('A', 61),
        'phone' => 'invalid',
    ];

    $this->actingAs(User::factory()->create())
        ->patch(route('students.update', $student), $payload)
        ->assertSessionHasErrors(['age', 'section', 'phone']);

    $this->assertDatabaseHas('students', ['id' => $student->id, 'age' => 22, 'section' => '4A']);
});

test('registrars cannot see age and section when looking up student clearance', function () {
    $student = Student::factory()->create(['age' => 21, 'section' => '4A']);

    $this->actingAs(User::factory()->create(['role' => 'registrar']))
        ->get(route('students.show', $student))
        ->assertForbidden();

    $this->get(route('clearances.index'))->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('students.data.0.name', $student->name)
        ->missing('students.data.0.age')
        ->missing('students.data.0.section'));
});
