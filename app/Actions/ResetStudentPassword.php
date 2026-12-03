<?php

namespace App\Actions;

use App\Models\Student;
use GuzzleHttp\Cookie\SetCookie;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use SensitiveParameter;

class ResetStudentPassword
{
    private const string SESSION_COOKIE = '__Secure-neon-auth.session_token';

    private const string UNCONFIRMED_RESET = 'Neon Auth could not confirm the password reset. Please try again.';

    public function isConfigured(): bool
    {
        $url = Config::string('services.neon.auth_url');

        return filter_var($url, FILTER_VALIDATE_URL) !== false
            && parse_url($url, PHP_URL_SCHEME) === 'https'
            && filled(Config::string('services.neon.auth_admin_email'))
            && filled(Config::string('services.neon.auth_admin_password'));
    }

    /** Return whether Neon Auth also revoked the student's existing sessions. */
    public function reset(Student $student, #[SensitiveParameter] string $password): bool
    {
        $userId = $student->neon_auth_id;
        if (blank($userId)) {
            throw ValidationException::withMessages(['account' => 'This student does not have a linked mobile account.']);
        }

        if (! $this->isConfigured()) {
            throw ValidationException::withMessages(['account' => 'Student password resets are unavailable until Neon Auth is configured.']);
        }

        $client = Http::baseUrl(Config::string('services.neon.auth_url'))
            ->withHeader('Origin', rtrim(Config::string('app.url'), '/'))
            ->acceptJson()->withoutRedirecting()->connectTimeout(3)->timeout(8);

        $signedIn = false;
        $passwordReset = false;

        try {
            $login = $client->post('sign-in/email', [
                'email' => Config::string('services.neon.auth_admin_email'),
                'password' => Config::string('services.neon.auth_admin_password'),
                'rememberMe' => false,
            ]);
            $sessionCookie = collect($login->toPsrResponse()->getHeader('Set-Cookie'))
                ->map(SetCookie::fromString(...))
                ->first(fn (SetCookie $cookie): bool => $cookie->getName() === self::SESSION_COOKIE && filled($cookie->getValue()));

            if (! $login->successful() || $sessionCookie === null) {
                throw ValidationException::withMessages(['account' => self::UNCONFIRMED_RESET]);
            }

            $client->withHeader('Cookie', self::SESSION_COOKIE.'='.$sessionCookie->getValue());
            $signedIn = true;

            $target = $client->get('admin/list-users', [
                'filterField' => 'id', 'filterOperator' => 'eq', 'filterValue' => $userId, 'limit' => 1,
            ]);

            if (! $target->successful()) {
                throw ValidationException::withMessages(['account' => self::UNCONFIRMED_RESET]);
            }

            if ($target->json('users.0.id') !== $userId || $target->json('users.0.role') !== 'user') {
                throw ValidationException::withMessages(['account' => 'The linked mobile account is unavailable for a student password reset.']);
            }

            $reset = $client->post('admin/set-user-password', ['userId' => $userId, 'newPassword' => $password]);
            if (! $reset->successful() || $reset->json('status') !== true) {
                throw ValidationException::withMessages(['account' => self::UNCONFIRMED_RESET]);
            }

            $passwordReset = true;
            $revocation = $client->post('admin/revoke-user-sessions', ['userId' => $userId]);

            return $revocation->successful() && $revocation->json('success') === true;
        } catch (ConnectionException) {
            if ($passwordReset) {
                return false;
            }

            throw ValidationException::withMessages(['account' => self::UNCONFIRMED_RESET]);
        } finally {
            if ($signedIn) {
                try {
                    if (! $client->post('sign-out')->successful()) {
                        Log::warning('Neon Auth could not close the password reset service session.');
                    }
                } catch (ConnectionException) {
                    Log::warning('Neon Auth could not close the password reset service session.');
                }
            }
        }
    }
}
