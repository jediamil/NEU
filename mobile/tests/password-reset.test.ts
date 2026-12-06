import assert from 'node:assert/strict';
import { before, test } from 'node:test';

let app: (typeof import('../backend/index.ts'))['default'];
before(async () => {
    process.env.NEON_AUTH_BASE_URL = 'https://auth.example.test/neondb/auth';
    process.env.NEON_AUTH_JWKS_URL =
        'https://auth.example.test/neondb/auth/.well-known/jwks.json';
    process.env.NEU_AUTH_COOKIE_SECRET =
        'password-reset-tests-cookie-secret-32-characters';
    process.env.NEON_REALTIME_SECRET =
        'nrt_live_1' + Buffer.alloc(32, 1).toString('base64url');
    process.env.DATABASE_URL =
        'postgresql://test:test@localhost/neu_password_reset_test';
    app = (await import('../backend/index.ts')).default;
});

function post(operation: 'request' | 'confirm', body: unknown) {
    return app.request(`/auth/password-reset/${operation}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
}

const reset = {
    email: 'student@example.test',
    otp: '123456',
    password: ' New student password! ',
    password_confirmation: ' New student password! ',
};

void test('a signed-out student requests only a password-reset code for the normalized email', async (t) => {
    const upstream = t.mock.method(
        globalThis,
        'fetch',
        async (url: string | URL | Request, options?: RequestInit) => {
            assert.equal(
                url,
                'https://auth.example.test/neondb/auth/email-otp/send-verification-otp',
            );
            assert.equal(options?.method, 'POST');
            assert.equal(new Headers(options?.headers).get('Cookie'), '');
            assert.equal(typeof options?.body, 'string');
            assert.deepEqual(JSON.parse(options?.body as string), {
                email: 'student@example.test',
                type: 'forget-password',
            });
            return Response.json({ success: true });
        },
    );
    const response = await post('request', {
        email: '  Student@Example.test  ',
        type: 'sign-in',
        userId: 'another-student',
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), {
        ok: true,
        message:
            'If this email has a student account, a reset code will arrive shortly. Check your inbox and spam folder.',
    });
    assert.equal(response.headers.get('set-cookie'), null);
    assert.equal(upstream.mock.callCount(), 1);
});

void test('password reset submits the email, code and unchanged password to Neon without signing in', async (t) => {
    const upstream = t.mock.method(
        globalThis,
        'fetch',
        async (url: string | URL | Request, options?: RequestInit) => {
            assert.equal(
                url,
                'https://auth.example.test/neondb/auth/email-otp/reset-password',
            );
            assert.equal(typeof options?.body, 'string');
            assert.deepEqual(JSON.parse(options?.body as string), {
                email: 'student@example.test',
                otp: '123456',
                password: ' New student password! ',
            });
            return Response.json({ success: true });
        },
    );
    const response = await post('confirm', {
        ...reset,
        email: ' Student@Example.test ',
        userId: 'another-student',
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
    assert.equal(response.headers.get('set-cookie'), null);
    assert.equal(upstream.mock.callCount(), 1);
});

for (const [label, body, message] of [
    ['missing email', {}, 'Enter a valid email address.'],
    [
        'invalid email',
        { email: 'not-an-email' },
        'Enter a valid email address.',
    ],
    [
        'non-string email',
        { email: ['student@example.test'] },
        'Enter a valid email address.',
    ],
    [
        'oversized email',
        { email: 'a'.repeat(250) + '@example.test' },
        'Enter a valid email address.',
    ],
    ['array body', [], 'Enter valid request data.'],
] as const) {
    void test(`request rejects ${label} before contacting Neon`, async (t) => {
        const upstream = t.mock.method(globalThis, 'fetch', () => {
            throw new Error('Unexpected network request');
        });
        const response = await post('request', body);
        assert.equal(response.status, label === 'array body' ? 400 : 422);
        assert.deepEqual(await response.json(), { error: message });
        assert.equal(upstream.mock.callCount(), 0);
    });
}

for (const [label, fields, message] of [
    [
        'missing code',
        { otp: undefined },
        'Enter the 6-digit code from your email.',
    ],
    ['short code', { otp: '12345' }, 'Enter the 6-digit code from your email.'],
    [
        'non-numeric code',
        { otp: 'abcdef' },
        'Enter the 6-digit code from your email.',
    ],
    [
        'numeric code',
        { otp: 123456 },
        'Enter the 6-digit code from your email.',
    ],
    [
        'short password',
        { password: 'short', password_confirmation: 'short' },
        'Use a password between 8 and 128 characters.',
    ],
    [
        'long password',
        { password: 'a'.repeat(129) },
        'Use a password between 8 and 128 characters.',
    ],
    [
        'mismatched passwords',
        { password_confirmation: 'A different password' },
        'The passwords do not match.',
    ],
    [
        'missing confirmation',
        { password_confirmation: undefined },
        'The passwords do not match.',
    ],
] as const) {
    void test(`reset rejects ${label} before contacting Neon`, async (t) => {
        const upstream = t.mock.method(globalThis, 'fetch', () => {
            throw new Error('Unexpected network request');
        });
        const response = await post('confirm', { ...reset, ...fields });
        assert.equal(response.status, 422);
        assert.deepEqual(await response.json(), { error: message });
        assert.equal(upstream.mock.callCount(), 0);
    });
}

void test('malformed JSON is rejected without contacting Neon', async (t) => {
    const upstream = t.mock.method(globalThis, 'fetch', () => {
        throw new Error('Unexpected network request');
    });
    const response = await app.request('/auth/password-reset/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{',
    });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), {
        error: 'Enter valid request data.',
    });
    assert.equal(upstream.mock.callCount(), 0);
});

for (const code of [
    'INVALID_OTP',
    'OTP_EXPIRED',
    'USER_NOT_FOUND',
    'TOO_MANY_ATTEMPTS',
]) {
    void test(`Neon's ${code} response cannot reset a password or disclose an account`, async (t) => {
        t.mock.method(globalThis, 'fetch', async () =>
            Response.json(
                { code, message: 'Private provider details' },
                { status: 400 },
            ),
        );
        const response = await post('confirm', {
            ...reset,
            email: `${code.toLowerCase()}@example.test`,
        });
        assert.equal(response.status, 422);
        assert.deepEqual(await response.json(), {
            error: 'The code is invalid or expired. Try again or request a new code.',
        });
    });
}

for (const operation of ['request', 'confirm'] as const) {
    for (const status of [429, 502]) {
        void test(`${operation} reports upstream ${status} without claiming success`, async (t) => {
            t.mock.method(globalThis, 'fetch', async () =>
                Response.json(
                    { message: 'Private provider details' },
                    { status },
                ),
            );
            const response = await post(operation, {
                ...reset,
                email: `${operation}-${status}@example.test`,
            });
            assert.equal(response.status, status === 429 ? 429 : 503);
            assert.deepEqual(await response.json(), {
                error:
                    status === 429
                        ? operation === 'request'
                            ? 'Too many code requests. Please try again later.'
                            : 'Too many attempts. Please try again later.'
                        : operation === 'request'
                          ? 'A reset code could not be requested. Please try again.'
                          : 'Your password could not be reset. Please try again.',
            });
        });
    }
    void test(`${operation} requires Neon's explicit success response`, async (t) => {
        t.mock.method(globalThis, 'fetch', async () =>
            Response.json({ success: false }),
        );
        const response = await post(operation, {
            ...reset,
            email: `${operation}-no-success@example.test`,
        });
        assert.equal(response.status, 503);
    });
}

for (const [operation, max] of [
    ['request', 3],
    ['confirm', 10],
] as const) {
    void test(`${operation} limits repeated attempts for the same email across casing changes`, async (t) => {
        t.mock.timers.enable({ apis: ['Date'], now: 1800000000000 });
        const upstream = t.mock.method(globalThis, 'fetch', async () =>
            Response.json({ success: true }),
        );
        for (let attempt = 0; attempt < max; attempt++) {
            assert.equal(
                (
                    await post(operation, {
                        ...reset,
                        email: `limit-${operation}@example.test`,
                    })
                ).status,
                200,
            );
        }
        const limited = await post(operation, {
            ...reset,
            email: ` LIMIT-${operation.toUpperCase()}@EXAMPLE.TEST `,
        });
        assert.equal(limited.status, 429);
        assert.deepEqual(await limited.json(), {
            error: 'Too many attempts. Please try again later.',
        });
        assert.equal(upstream.mock.callCount(), max);
        t.mock.timers.tick(600001);
        assert.equal(
            (
                await post(operation, {
                    ...reset,
                    email: `limit-${operation}@example.test`,
                })
            ).status,
            200,
        );
    });
}
