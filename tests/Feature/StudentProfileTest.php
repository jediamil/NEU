<?php

use App\Models\Clearance;
use App\Models\Student;
use App\Models\User;
use Inertia\Testing\AssertableInertia as Assert;

test('student records combine student search with clearance status for the selected school year', function () {
    $student = Student::factory()->create(['program' => 'BS Nursing']);
    Clearance::factory()->for($student)->create(['school_year' => '2025-2026', 'status' => 'incomplete']);
    Clearance::factory()->for($student)->create(['status' => 'cleared']);
    Clearance::factory()->create(['school_year' => '2025-2026', 'status' => 'cleared']);

    $this->actingAs(User::factory()->create())
        ->get(route('students.index', ['search' => 'Nursing', 'school_year' => '2025-2026', 'status' => 'incomplete']))
        ->assertOk()->assertInertia(fn (Assert $page) => $page
        ->component('students/index')
        ->where('filters.school_year', '2025-2026')
        ->where('filters.status', 'incomplete')
        ->where('filters.search', 'Nursing')
        ->has('students.data', 1)
        ->where('students.data.0.id', $student->id)
        ->where('students.data.0.clearance.school_year', '2025-2026')
        ->where('students.data.0.clearance.status', 'incomplete')
        ->where('counts.all', 2)
        ->where('counts.incomplete', 1)
        ->where('counts.cleared', 1));
});

test('pending student records include students without a clearance in the selected year', function () {
    $missing = Student::factory()->create(['name' => 'A Missing Record']);
    Clearance::factory()->for($missing)->create(['school_year' => '2025-2026', 'status' => 'cleared']);
    $pending = Clearance::factory()->create();
    Clearance::factory()->create(['status' => 'cleared']);
    Clearance::factory()->create(['status' => 'incomplete']);

    $this->actingAs(User::factory()->create())
        ->get(route('students.index', ['status' => 'pending']))
        ->assertOk()->assertInertia(fn (Assert $page) => $page
        ->has('students.data', 2)
        ->where('students.data.0.id', $missing->id)
        ->where('students.data.0.clearance', null)
        ->where('students.data.1.id', $pending->student_id)
        ->where('students.data.1.clearance.status', 'pending')
        ->where('counts.pending', 2));
});

test('the former clinic clearance list redirects to student records with its filters', function () {
    $filters = ['search' => 'Test Student', 'status' => 'incomplete', 'school_year' => '2025-2026'];

    $this->actingAs(User::factory()->create())
        ->get(route('clearances.index', $filters))
        ->assertRedirect(route('students.index', $filters));
});

test('student record lookup rejects invalid filters', function (string $key, string $value, string $message) {
    $this->actingAs(User::factory()->create())->from(route('students.index'))
        ->get(route('students.index', [$key => $value]))
        ->assertRedirect(route('students.index'))
        ->assertSessionHasErrors([$key => $message]);
})->with([
    'invalid year' => ['school_year', '2026-2028', 'Use consecutive school years, for example 2026-2027.'],
    'invalid status' => ['status', 'approved', 'The selected status is invalid.'],
    'long search' => ['search', str_repeat('a', 101), 'The search field must not be greater than 100 characters.'],
]);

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
