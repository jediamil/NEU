import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import type { TestContext } from 'node:test';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { uploadStudentAvatar } from '../backend/avatars.ts';
import { pool } from '../backend/db.ts';
import { records } from '../backend/records.ts';
import { maxAvatarBytes } from '../src/avatar.ts';

const png =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+c+e8AAAAASUVORK5CYII=';
const oldPhoto = 'neu-health/avatars/previous';
const oldUrl =
    'https://res.cloudinary.com/avatars-test/image/upload/v1/previous.jpg';

beforeEach(() => {
    process.env.CLOUDINARY_CLOUD_NAME = 'avatars-test';
    process.env.CLOUDINARY_API_KEY = 'test-key';
    process.env.CLOUDINARY_API_SECRET = 'test-secret';
});

function studentDatabase(t: TestContext, failUpdate = false) {
    const photo = { avatar_url: oldUrl, avatar_public_id: oldPhoto };
    const query = t.mock.fn(async (sql: string, values?: unknown[]) => {
        if (sql.startsWith('SELECT avatar_public_id')) {
            assert.deepEqual(values, ['17']);
            return { rows: [{ avatar_public_id: photo.avatar_public_id }] };
        }
        if (sql.startsWith('UPDATE public.students SET avatar_url')) {
            assert.match(sql, /WHERE id=\$1$/);
            assert.equal(values?.[0], '17');
            if (failUpdate) throw new Error('Database unavailable');
            photo.avatar_url = values?.[1] as string;
            photo.avatar_public_id = values?.[2] as string;
        }
        return { rows: [] };
    });
    t.mock.method(pool, 'connect', async () => ({ query, release() {} }));
    t.mock.method(pool, 'query', async () => ({ rows: [{ id: '17' }] }));
    return { photo, query };
}

function fakeCloudinary(
    t: TestContext,
    failUpload = false,
    failDelete = false,
) {
    const calls: { action: string; publicId: string }[] = [];
    t.mock.method(
        globalThis,
        'fetch',
        async (url: string, options: RequestInit) => {
            const data = options.body as FormData;
            const publicId = data.get('public_id') as string;
            assert.equal(data.get('api_key'), 'test-key');
            assert.equal(data.has('api_secret'), false);
            assert.match(data.get('signature') as string, /^[a-f0-9]{64}$/);
            const action = url.endsWith('/upload') ? 'upload' : 'destroy';
            assert.equal(
                url,
                'https://api.cloudinary.com/v1_1/avatars-test/image/' + action,
            );
            calls.push({ action, publicId });
            if (action === 'upload') {
                assert.equal(
                    data.get('transformation'),
                    'c_fill,g_center,h_512,w_512,f_jpg,q_auto',
                );
                assert.equal(data.get('allowed_formats'), 'jpg,png');
                assert.ok(data.get('file') instanceof Blob);
                return failUpload
                    ? Response.json({}, { status: 503 })
                    : Response.json({
                          public_id: publicId,
                          secure_url:
                              'https://res.cloudinary.com/avatars-test/image/upload/v2/' +
                              publicId +
                              '.jpg',
                      });
            }
            assert.equal(data.get('invalidate'), 'true');
            return Response.json(
                { result: 'ok' },
                { status: failDelete ? 503 : 200 },
            );
        },
    );
    return calls;
}

function studentApp() {
    const app = new Hono<{
        Variables: { user: { id: string; name: string; email: string } };
    }>();
    app.use('*', async (c, next) => {
        c.set('user', {
            id: 'student-account',
            name: 'Student',
            email: 'student@example.test',
        });
        await next();
    });
    app.onError((error, c) =>
        c.json(
            { error: error.message },
            error instanceof HTTPException ? error.status : 500,
        ),
    );
    app.route('/', records);
    return app;
}

void test('avatar upload updates only the current student and replaces the previous CDN photo', async (t) => {
    const { photo } = studentDatabase(t);
    const calls = fakeCloudinary(t);
    const app = studentApp();

    const response = await app.request('/profile/avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            image: png,
            studentId: '22',
            avatarUrl: 'https://untrusted.example/image.svg',
        }),
    });

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { avatarUrl: photo.avatar_url });
    assert.notEqual(photo.avatar_public_id, oldPhoto);
    assert.deepEqual(calls, [
        { action: 'upload', publicId: photo.avatar_public_id },
        { action: 'destroy', publicId: oldPhoto },
    ]);
});

for (const [label, image] of [
    ['unsupported content', Buffer.from('not an image').toString('base64')],
    ['oversized image', Buffer.alloc(maxAvatarBytes + 1).toString('base64')],
    ['missing image', null],
] as const) {
    void test(`avatar upload returns 422 for ${label} without contacting Cloudinary`, async (t) => {
        const { photo } = studentDatabase(t);
        const upstream = t.mock.method(globalThis, 'fetch', async () => {
            throw new Error('Unexpected request');
        });

        const response = await studentApp().request('/profile/avatar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ image }),
        });

        assert.equal(response.status, 422);
        assert.deepEqual(await response.json(), {
            error: 'Choose a JPEG or PNG image up to 2 MB.',
        });
        assert.equal(photo.avatar_url, oldUrl);
        assert.equal(upstream.mock.callCount(), 0);
    });
}

void test('provider failure leaves the previous avatar unchanged', async (t) => {
    const { photo } = studentDatabase(t);
    const calls = fakeCloudinary(t, true);

    await assert.rejects(uploadStudentAvatar('17', png), { status: 502 });

    assert.equal(photo.avatar_url, oldUrl);
    assert.equal(calls.length, 1);
});

void test('a failed database save cleans up the new photo and keeps the previous avatar', async (t) => {
    const { photo, query } = studentDatabase(t, true);
    const calls = fakeCloudinary(t);

    await assert.rejects(
        uploadStudentAvatar('17', png),
        /Database unavailable/,
    );

    assert.equal(photo.avatar_url, oldUrl);
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[1], {
        action: 'destroy',
        publicId: calls[0].publicId,
    });
    assert.ok(
        query.mock.calls.some(({ arguments: [sql] }) => sql === 'ROLLBACK'),
    );
});

void test('missing Cloudinary configuration returns 503 before updating the photo', async (t) => {
    const { photo } = studentDatabase(t);
    const calls = fakeCloudinary(t);
    delete process.env.CLOUDINARY_API_SECRET;

    await assert.rejects(uploadStudentAvatar('17', png), { status: 503 });

    assert.equal(photo.avatar_url, oldUrl);
    assert.equal(calls.length, 0);
});

void test('ordinary profile edits cannot replace the avatar URL', async (t) => {
    const { photo } = studentDatabase(t);
    const response = await studentApp().request('/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            avatarUrl: 'https://untrusted.example/photo.svg',
        }),
    });

    assert.equal(response.status, 422);
    assert.equal(photo.avatar_url, oldUrl);
});

void test('the mobile profile receives the shared avatar URL without its storage identifier', async (t) => {
    t.mock.method(pool, 'query', async (sql: string) => {
        if (sql.includes('INSERT INTO public.students'))
            return { rows: [{ id: '17' }] };
        if (sql.includes('SELECT name,student_number AS')) {
            assert.match(sql, /avatar_url AS "avatarUrl"/);
            assert.doesNotMatch(sql, /avatar_public_id/);
            return {
                rows: [{ name: 'Student', avatarUrl: oldUrl, theme: 'light' }],
            };
        }
        return { rows: [] };
    });

    const response = await studentApp().request('/state');

    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).profile, {
        name: 'Student',
        avatarUrl: oldUrl,
    });
});

void test('avatar uploads return 401 without a signed-in student', async (t) => {
    process.env.NEON_AUTH_BASE_URL = 'https://auth.example.test/neondb/auth';
    process.env.NEON_AUTH_JWKS_URL =
        'https://auth.example.test/neondb/auth/.well-known/jwks.json';
    process.env.NEU_AUTH_COOKIE_SECRET =
        'avatar-tests-cookie-secret-32-characters';
    process.env.NEON_REALTIME_SECRET =
        'nrt_live_1' + Buffer.alloc(32, 1).toString('base64url');
    process.env.DATABASE_URL = 'postgresql://test:test@localhost/avatar_tests';
    const upstream = t.mock.method(globalThis, 'fetch', async () => {
        throw new Error('Unexpected request');
    });
    const { default: app } = await import('../backend/index.ts');

    const response = await app.request('/api/v1/profile/avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: png }),
    });

    assert.equal(response.status, 401);
    assert.equal(upstream.mock.callCount(), 0);
});
