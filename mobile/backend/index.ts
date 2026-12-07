import { timingSafeEqual } from 'node:crypto';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { cors } from 'hono/cors';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { createRealtime, rawSql } from '@neon/realtime/server';
import { isAuthApiError } from '@neon/auth';
import { guideAnswer } from '../src/domain.ts';
import { managedAuth } from './auth.ts';
import { records } from './records.ts';

type Identity = { id: string; name: string; email: string };
const app = new Hono<{ Variables: { user: Identity } }>();
const jwks = createRemoteJWKSet(new URL(process.env.NEON_AUTH_JWKS_URL!));
const issuer = new URL(process.env.NEON_AUTH_BASE_URL!).origin;
const realtime = createRealtime({
    secret: process.env.NEON_REALTIME_SECRET!,
    db: new URL(process.env.DATABASE_URL!).pathname.slice(1),
});
const browserOrigins = new Set([
    'http://localhost:8082',
    'http://127.0.0.1:8082',
    'http://localhost:8081',
]);
app.use('*', secureHeaders());
app.use(
    '*',
    cors({
        origin: (origin) => (browserOrigins.has(origin) ? origin : ''),
        allowHeaders: ['Authorization', 'Content-Type', 'X-Neu-Session'],
        allowMethods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
    }),
);
const smallBodyLimit = bodyLimit({ maxSize: 8192 });
app.use('*', (c, next) =>
    c.req.method === 'POST' &&
    (c.req.path.startsWith('/api/v1/clearance/') ||
        c.req.path === '/api/v1/profile/avatar')
        ? next()
        : smallBodyLimit(c, next),
);
app.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    await next();
});
app.onError((error, c) => {
    if (error instanceof HTTPException)
        return c.json({ error: error.message }, error.status);
    if (isAuthApiError(error))
        return c.json(
            {
                error:
                    error.status === 401
                        ? 'Email or password is incorrect.'
                        : 'Authentication could not be completed. Check your details and try again.',
            },
            error.status === 429 ? 429 : 401,
        );
    console.error('Student API request failed', { name: error.name });
    return c.json(
        {
            error: 'The service could not complete this request. Please try again.',
        },
        500,
    );
});
app.notFound((c) => c.json({ error: 'Not found' }, 404));
const fail = (
    status: 400 | 401 | 404 | 409 | 422 | 429 | 503,
    message: string,
): never => {
    throw new HTTPException(status, { message });
};
function text(value: unknown, label: string, max: number, min = 0): string {
    if (
        typeof value !== 'string' ||
        value.trim().length < min ||
        value.length > max
    )
        return fail(422, `Enter a valid ${label}.`);
    return value.trim();
}
function emailAddress(value: unknown): string {
    const email = text(value, 'email address', 254, 3).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        return fail(422, 'Enter a valid email address.');
    return email;
}
function credential(value: string | undefined): string {
    if (
        !value ||
        value.length > 2048 ||
        /[\r\n]/.test(value) ||
        !/^[^=;\s]*session_token=[^;\s]+$/.test(value)
    )
        return fail(401, 'Please sign in again.');
    return value;
}
async function jsonBody(request: Request): Promise<Record<string, unknown>> {
    try {
        const body: unknown = await request.json();
        if (!body || Array.isArray(body) || typeof body !== 'object')
            return fail(400, 'Enter valid request data.');
        return body as Record<string, unknown>;
    } catch {
        return fail(400, 'Enter valid request data.');
    }
}
const limits = new Map<string, { count: number; expires: number }>();
function rateLimit(key: string, max: number, windowMs: number) {
    const now = Date.now();
    if (limits.size > 10000)
        for (const [id, value] of limits)
            if (value.expires < now) limits.delete(id);
    const value = limits.get(key);
    if (!value || value.expires < now) {
        limits.set(key, { count: 1, expires: now + windowMs });
        return;
    }
    if (++value.count > max)
        fail(429, 'Too many attempts. Please try again later.');
}

app.get('/health', (c) =>
    c.json({ ok: true, service: 'neu-student-api', version: '0.3.0' }),
);
app.post('/internal/portal-live', async (c) => {
    const expected = process.env.NEU_PORTAL_REALTIME_SECRET;
    const supplied =
        c.req.header('Authorization')?.replace(/^Bearer /, '') ?? '';
    const received = Buffer.from(supplied);
    const trusted = Buffer.from(expected ?? '');
    if (
        !expected ||
        received.length !== trusted.length ||
        !timingSafeEqual(received, trusted)
    )
        return c.json({ error: 'Unauthorized' }, 401);
    const body = await jsonBody(c.req.raw);
    if (
        !Number.isSafeInteger(body.userId) ||
        Number(body.userId) < 1 ||
        !['clinic', 'registrar'].includes(body.role as string)
    )
        return c.json({ error: 'Invalid staff context' }, 422);
    return c.json(
        await realtime.seal({
            query: rawSql<{ id: string; revision: string }>(
                `SELECT p.id,p.revision FROM public.portal_sync p INNER JOIN public.users u ON u.id=$1
         WHERE u.role=$2 AND p.id IN ('students','appointments','clearances','schedules','announcements')
         AND (u.role='clinic' OR p.id IN ('students','clearances')) ORDER BY p.id`,
                [body.userId as number, body.role as string],
            ),
        }),
    );
});
for (const operation of ['sign-in', 'sign-up'] as const)
    app.post(`/auth/${operation}`, async (c) => {
        const body = await jsonBody(c.req.raw);
        const email = emailAddress(body.email);
        if (
            typeof body.password !== 'string' ||
            body.password.length < 8 ||
            body.password.length > 128
        )
            fail(422, 'Use a password between 8 and 128 characters.');
        const password = body.password as string;
        rateLimit('auth:' + email, 15, 600000);
        const jar = managedAuth();
        const result =
            operation === 'sign-up'
                ? await jar.auth.signUp.email({
                      email,
                      password,
                      name: text(body.name, 'name', 100, 2),
                  })
                : await jar.auth.signIn.email({ email, password });
        if (result.error)
            fail(
                401,
                operation === 'sign-in'
                    ? 'Email or password is incorrect.'
                    : (result.error.message ?? 'Account could not be created.'),
            );
        const sessionCredential = credential(jar.credential());
        const client = managedAuth(sessionCredential).auth;
        const [session, jwt] = await Promise.all([
            client.getSession(),
            client.token(),
        ]);
        if (!session.data?.user || !jwt.data?.token)
            fail(401, 'Sign-in did not create a session.');
        return c.json({
            credential: sessionCredential,
            token: jwt.data!.token,
            user: session.data!.user,
        });
    });
app.post('/auth/password-reset/request', async (c) => {
    const body = await jsonBody(c.req.raw);
    const email = emailAddress(body.email);
    rateLimit('password-reset:send:' + email, 3, 600000);
    const result = await managedAuth().auth.emailOtp.sendVerificationOtp({
        email,
        type: 'forget-password',
    });
    if (result.error || !result.data?.success)
        fail(
            result.error?.status === 429 ? 429 : 503,
            result.error?.status === 429
                ? 'Too many code requests. Please try again later.'
                : 'A reset code could not be requested. Please try again.',
        );
    return c.json({
        ok: true,
        message:
            'If this email has a student account, a reset code will arrive shortly. Check your inbox and spam folder.',
    });
});
app.post('/auth/password-reset/confirm', async (c) => {
    const body = await jsonBody(c.req.raw);
    const email = emailAddress(body.email);
    if (typeof body.otp !== 'string' || !/^\d{6}$/.test(body.otp))
        fail(422, 'Enter the 6-digit code from your email.');
    if (
        typeof body.password !== 'string' ||
        body.password.length < 8 ||
        body.password.length > 128
    )
        fail(422, 'Use a password between 8 and 128 characters.');
    if (body.password !== body.password_confirmation)
        fail(422, 'The passwords do not match.');
    rateLimit('password-reset:confirm:' + email, 10, 600000);
    const result = await managedAuth().auth.emailOtp.resetPassword({
        email,
        otp: body.otp as string,
        password: body.password as string,
    });
    if (result.error || !result.data?.success) {
        const status = result.error?.status;
        fail(
            status === 429 ? 429 : status && status < 500 ? 422 : 503,
            status === 429
                ? 'Too many attempts. Please try again later.'
                : status && status < 500
                  ? 'The code is invalid or expired. Try again or request a new code.'
                  : 'Your password could not be reset. Please try again.',
        );
    }
    return c.json({ ok: true });
});
app.post('/auth/refresh', async (c) => {
    const client = managedAuth(credential(c.req.header('X-Neu-Session'))).auth;
    const session = await client.getSession();
    if (!session.data?.user)
        fail(401, 'Your session has expired. Please sign in again.');
    const jwt = await client.token();
    if (!jwt.data?.token) fail(401, 'Please sign in again.');
    return c.json({ token: jwt.data!.token, user: session.data!.user });
});
app.post('/auth/sign-out', async (c) => {
    const result = await managedAuth(
        credential(c.req.header('X-Neu-Session')),
    ).auth.signOut();
    if (result.error) fail(401, 'Could not end the session. Please try again.');
    return c.json({ ok: true });
});

app.use('/api/*', async (c, next) => {
    const authorization = c.req.header('Authorization');
    if (!authorization?.startsWith('Bearer '))
        return fail(401, 'Please sign in.');
    let subject: string | undefined;
    try {
        const { payload } = await jwtVerify(authorization.slice(7), jwks, {
            issuer,
            algorithms: ['EdDSA'],
        });
        subject = payload.sub;
    } catch {
        return fail(401, 'Your session has expired. Please sign in again.');
    }
    const session = await managedAuth(
        credential(c.req.header('X-Neu-Session')),
    ).auth.getSession();
    const user = session.data?.user;
    if (!subject || !user || user.id !== subject)
        return fail(401, 'Please sign in again.');
    c.set('user', { id: user.id, name: user.name, email: user.email });
    await next();
});

app.use('/api/v1/clearance/*', async (c, next) => {
    if (c.req.method === 'POST')
        rateLimit('clearance:' + c.get('user').id, 20, 600000);
    await next();
});
app.route('/api/v1', records);
app.post('/api/v1/live', async (c) =>
    c.json(
        await realtime.seal({
            query: rawSql<{ id: string; revision: string }>(
                'SELECT id,revision FROM public.student_sync WHERE id=$1 OR id=$2',
                [c.get('user').id, '*'],
            ),
        }),
    ),
);
app.post('/api/v1/guide', async (c) => {
    rateLimit('guide:' + c.get('user').id, 10, 3600000);
    const { question } = await jsonBody(c.req.raw);
    return c.json({ answer: guideAnswer(text(question, 'question', 1000, 1)) });
});
export default app;
