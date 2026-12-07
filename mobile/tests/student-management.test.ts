import assert from 'node:assert/strict';
import test from 'node:test';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { pool } from '../backend/db.ts';
import { records } from '../backend/records.ts';

void test('a deleted student is blocked from reading or changing data until restored', async (t) => {
    let deletedAt: string | null = '2026-12-07T10:00:00';
    const writes: unknown[][] = [];
    t.mock.method(pool, 'query', async (sql: string, values?: unknown[]) => {
        if (sql.includes('INSERT INTO public.students')) return { rows: [] };
        if (sql.includes('SELECT id,deleted_at FROM public.students')) {
            assert.deepEqual(values, ['linked-account']);
            return { rows: [{ id: '17', deleted_at: deletedAt }] };
        }
        if (sql.startsWith('UPDATE public.students')) writes.push(values ?? []);
        if (deletedAt !== null)
            assert.fail('A deleted account reached clinic data');
        return { rows: [] };
    });
    const app = new Hono<{
        Variables: { user: { id: string; name: string; email: string } };
    }>();
    app.onError((error, c) =>
        c.json(
            { error: error.message },
            error instanceof HTTPException ? error.status : 500,
        ),
    );
    app.use('*', async (c, next) => {
        c.set('user', {
            id: 'linked-account',
            name: 'Student',
            email: 'student@example.test',
        });
        await next();
    });
    app.route('/', records);
    const update = () =>
        app.request('/profile', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'Updated Student' }),
        });

    const read = await app.request('/state');
    const denied = await update();
    assert.equal(read.status, 403);
    assert.equal(denied.status, 403);
    assert.deepEqual(await denied.json(), {
        error: 'Your student account is inactive. Please contact the clinic.',
    });
    assert.equal(writes.length, 0);

    deletedAt = null;
    assert.equal((await update()).status, 200);
    assert.deepEqual(writes, [['17', 'Updated Student']]);
});
