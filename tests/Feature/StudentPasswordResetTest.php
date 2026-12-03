<?php

use App\Models\Student;
use App\Models\User;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    config([
        'inertia.ssr.enabled' => false,
        'services.neon.auth_url' => 'https://student-auth.example.test/neondb/auth',
        'services.neon.auth_admin_email' => 'reset-service@example.test',
        'services.neon.auth_admin_password' => 'example-service-password',
    ]);
});

test('clinic staff can reset the password for the selected student’s linked mobile identity', function () {
    $student = Student::factory()->create(['neon_auth_id' => 'linked-student']);
    $profile = route('students.show', $student);
    fakeStudentPasswordProvider(['id' => 'linked-student', 'role' => 'user']);

    $this->actingAs(User::factory()->create())->get($profile)->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('mobile_account_linked', true)
        ->where('password_reset_available', true)
        ->missing('student.neon_auth_id'));

    $this->patch(route('students.password.reset', $student), [
        'password' => 'example-new-password',
        'password_confirmation' => 'example-new-password',
        'userId' => 'another-account',
    ])->assertRedirect($profile)->assertSessionHas('success')->assertSessionHasNoErrors();

    Http::assertSentInOrder([
        fn (Request $request): bool => str_ends_with($request->url(), '/sign-in/email')
            && $request['email'] === 'reset-service@example.test',
        fn (Request $request): bool => str_contains($request->url(), '/admin/list-users?')
            && str_contains($request->url(), 'filterValue=linked-student'),
        fn (Request $request): bool => str_ends_with($request->url(), '/admin/set-user-password')
            && $request->hasHeader('Cookie', '__Secure-neon-auth.session_token=service-session')
            && $request->data() === ['userId' => 'linked-student', 'newPassword' => 'example-new-password'],
        fn (Request $request): bool => str_ends_with($request->url(), '/admin/revoke-user-sessions')
            && $request['userId'] === 'linked-student',
        fn (Request $request): bool => str_ends_with($request->url(), '/sign-out'),
    ]);
});

test('registrars cannot reset a student password', function () {
    $student = Student::factory()->create(['neon_auth_id' => 'linked-student']);
    Http::preventStrayRequests();

    $this->actingAs(User::factory()->create(['role' => 'registrar']))
        ->patch(route('students.password.reset', $student), [
            'password' => 'example-new-password', 'password_confirmation' => 'example-new-password',
        ])->assertForbidden();

    Http::assertNothingSent();
});

test('a password reset requires a valid and matching new password', function (string $password, string $confirmation, string $message) {
    $student = Student::factory()->create(['neon_auth_id' => 'linked-student']);
    Http::preventStrayRequests();

    $this->actingAs(User::factory()->create())->from(route('students.show', $student))
        ->patch(route('students.password.reset', $student), ['password' => $password, 'password_confirmation' => $confirmation])
        ->assertSessionHasErrors(['password' => $message])
        ->assertSessionMissing('_old_input.password')
        ->assertSessionMissing('_old_input.password_confirmation');

    Http::assertNothingSent();
})->with([
    'mismatched confirmation' => ['example-new-password', 'different-password', 'The password field confirmation does not match.'],
    'too short' => ['short', 'short', 'The password field must be at least 8 characters.'],
    'too long' => [str_repeat('a', 129), str_repeat('a', 129), 'The password field must not be greater than 128 characters.'],
]);

test('a password reset requires both a linked student account and configured Neon Auth', function (?string $identity, string $adminPassword, string $message) {
    config(['services.neon.auth_admin_password' => $adminPassword]);
    $student = Student::factory()->create(['neon_auth_id' => $identity]);
    Http::preventStrayRequests();

    $this->actingAs(User::factory()->create())->from(route('students.show', $student))
        ->patch(route('students.password.reset', $student), ['password' => 'example-new-password', 'password_confirmation' => 'example-new-password'])
        ->assertSessionHasErrors(['account' => $message]);

    Http::assertNothingSent();
})->with([
    'student without a mobile login' => [null, 'example-service-password', 'This student does not have a linked mobile account.'],
    'Neon Auth is unavailable' => ['linked-student', '', 'Student password resets are unavailable until Neon Auth is configured.'],
]);

test('a linked Neon administrator account is protected from student password resets', function () {
    $student = Student::factory()->create(['neon_auth_id' => 'linked-admin']);
    fakeStudentPasswordProvider(['id' => 'linked-admin', 'role' => 'user,admin']);

    $this->actingAs(User::factory()->create())->from(route('students.show', $student))
        ->patch(route('students.password.reset', $student), ['password' => 'example-new-password', 'password_confirmation' => 'example-new-password'])
        ->assertSessionHasErrors(['account' => 'The linked mobile account is unavailable for a student password reset.']);

    Http::assertNotSent(fn (Request $request): bool => str_ends_with($request->url(), '/admin/set-user-password'));
});

test('a rejected password change is reported and does not trigger session revocation', function () {
    $student = Student::factory()->create(['neon_auth_id' => 'linked-student']);
    fakeStudentPasswordProvider(['id' => 'linked-student', 'role' => 'user'], resetStatus: 503);

    $this->actingAs(User::factory()->create())->from(route('students.show', $student))
        ->patch(route('students.password.reset', $student), ['password' => 'example-new-password', 'password_confirmation' => 'example-new-password'])
        ->assertSessionHasErrors(['account' => 'Neon Auth could not confirm the password reset. Please try again.']);

    Http::assertNotSent(fn (Request $request): bool => str_ends_with($request->url(), '/admin/revoke-user-sessions'));
});

test('a successful password reset reports when existing sessions could not be revoked', function () {
    $student = Student::factory()->create(['neon_auth_id' => 'linked-student']);
    $profile = route('students.show', $student);
    fakeStudentPasswordProvider(['id' => 'linked-student', 'role' => 'user'], revokeStatus: 503);

    $this->actingAs(User::factory()->create())
        ->patch(route('students.password.reset', $student), ['password' => 'example-new-password', 'password_confirmation' => 'example-new-password'])
        ->assertRedirect($profile)->assertSessionHasNoErrors()
        ->assertSessionHas('error', 'The password was reset. The student’s existing sessions could not be signed out.');
});

/** @param array{id: string, role: string} $user */
function fakeStudentPasswordProvider(array $user, int $resetStatus = 200, int $revokeStatus = 200): void
{
    $url = 'https://student-auth.example.test/neondb/auth';

    Http::preventStrayRequests()->fake([
        "$url/sign-in/email" => Http::response(['user' => ['role' => 'admin']], 200, [
            'Set-Cookie' => '__Secure-neon-auth.session_token=service-session; Path=/; Secure; HttpOnly',
        ]),
        "$url/admin/list-users?*" => Http::response(['users' => [$user]]),
        "$url/admin/set-user-password" => Http::response(['status' => $resetStatus === 200], $resetStatus),
        "$url/admin/revoke-user-sessions" => Http::response(['success' => $revokeStatus === 200], $revokeStatus),
        "$url/sign-out" => Http::response(['success' => true]),
    ]);
}
