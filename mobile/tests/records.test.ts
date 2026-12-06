import assert from 'node:assert/strict';
import test from 'node:test';
import { Hono } from 'hono';
import { readSubmission, submitClearance } from '../backend/clearance.ts';
import { pool } from '../backend/db.ts';
import { records } from '../backend/records.ts';
import { emptyMedicalHistory } from '../src/clearance.ts';

void test('the student feed includes shared image URLs and restricts announcements to published student audiences', async (context) => {
    const imageUrl =
        'https://res.cloudinary.com/announcement-tests/image/upload/v1/notice.png';
    const announcement = {
        id: '12',
        category: 'CLINIC UPDATE',
        title: 'Clinic notice',
        summary: 'Bring your requirements.',
        body: 'Bring your requirements.',
        icon: 'megaphone-outline',
        color: 'green',
        imageUrl,
    };
    context.mock.method(pool, 'query', async (sql: string) => {
        if (sql.includes('INSERT INTO public.students')) {
            return { rows: [{ id: '17' }] };
        }
        if (sql.includes('SELECT name,student_number AS')) {
            return { rows: [{ name: 'Test Student', theme: 'light' }] };
        }
        if (sql.includes('FROM public.announcements')) {
            assert.match(sql, /image_url AS "imageUrl"/);
            assert.match(sql, /audience IN \('students','everyone'\)/);
            assert.match(sql, /published_at<=/);
            assert.doesNotMatch(sql, /image_path|image_public_id/);
            return {
                rows: [
                    announcement,
                    { ...announcement, id: '13', imageUrl: null },
                ],
            };
        }
        return { rows: [] };
    });
    const app = new Hono<{
        Variables: { user: { id: string; name: string; email: string } };
    }>();
    app.use('*', async (c, next) => {
        c.set('user', {
            id: 'student-account',
            name: 'Test Student',
            email: 'student@example.test',
        });
        await next();
    });
    app.route('/', records);

    const response = await app.request('/state');

    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).announcements, [
        announcement,
        { ...announcement, id: '13', imageUrl: null },
    ]);
});

void test('a prior school year must be opened by the clinic before an item is saved', async (context) => {
    const studentId = '17';
    const schoolYear = '2024-2025';
    let opened = false;
    const query = context.mock.fn(async (sql: string, values?: unknown[]) => {
        if (sql.includes('FROM public.clearances WHERE student_id')) {
            assert.deepEqual(values, [studentId, schoolYear]);
            return {
                rows: [
                    {
                        id: '43',
                        status: 'pending',
                        student_submission_open: opened,
                        physical_exam: false,
                        documents_received: false,
                        xray_verified: false,
                    },
                ],
            };
        }
        if (sql.includes('INSERT INTO public.clearance_submissions')) {
            assert.equal(values?.[0], '43');
            return { rows: [{ id: '58' }] };
        }
        return { rows: [] };
    });
    context.mock.method(pool, 'connect', async () => ({ query, release() {} }));
    const data = {
        schoolYear,
        requestKey: 'annual-form-attempt',
        previousId: null,
        payload: {
            ...emptyMedicalHistory,
            conditions: ['None reported'],
            answers: { family_history: 'None known' },
        },
    };

    await assert.rejects(
        submitClearance(studentId, 'medical_history', data),
        /clinic has not opened this school year/,
    );
    assert.equal(
        query.mock.calls.some(({ arguments: [sql] }) =>
            sql.includes('INSERT INTO public.clearance_submissions'),
        ),
        false,
    );
    opened = true;
    assert.deepEqual(
        await submitClearance(studentId, 'medical_history', data),
        { id: '58' },
    );
});

void test('viewing a submitted form selects the student and requested year together', async (context) => {
    const lookup = context.mock.method(
        pool,
        'query',
        async (sql: string, values: unknown[]) => {
            assert.match(sql, /student_id=\$1 AND c.school_year=\$2/);
            assert.deepEqual(values, ['17', '2024-2025', 'medical_history']);
            return {
                rows: [{ id: '5', payload: { allergies: 'Example answer' } }],
            };
        },
    );

    assert.equal(
        (await readSubmission('17', 'medical_history', '2024-2025')).id,
        '5',
    );
    await assert.rejects(
        readSubmission('17', 'medical_history', '2024-2026'),
        /valid school year/,
    );
    assert.equal(lookup.mock.callCount(), 1);
});

void test('the profile endpoint only updates permitted fields for the current account', async (context) => {
    const query = context.mock.method(
        pool,
        'query',
        async (sql: string, _values: unknown[]) => ({
            rows: sql.includes('INSERT INTO public.students')
                ? [{ id: '17' }]
                : [],
        }),
    );
    const app = new Hono<{
        Variables: { user: { id: string; name: string; email: string } };
    }>();
    app.use('*', async (c, next) => {
        c.set('user', {
            id: 'student-account',
            name: 'Test Student',
            email: 'login@example.test',
        });
        await next();
    });
    app.route('/', records);

    const patch = (payload: unknown) =>
        app.request('/profile', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
    const saved = await patch({
        name: 'Updated Student',
        age: 21,
        yearLevel: 4,
        email: 'contact@example.test',
    });
    assert.equal(saved.status, 200);
    assert.equal(
        (await patch({ neon_auth_id: 'another-account' })).status,
        422,
    );
    const updates = query.mock.calls.filter(({ arguments: [sql] }) =>
        sql.startsWith('UPDATE public.students'),
    );
    assert.equal(updates.length, 1);
    assert.match(
        updates[0].arguments[0],
        /SET name=\$2,age=\$3,year_level=\$4,email=\$5/,
    );
    assert.deepEqual(updates[0].arguments[1], [
        '17',
        'Updated Student',
        21,
        4,
        'contact@example.test',
    ]);
});

void test('requirement instructions belong to the authenticated student despite a different student ID in the request', async (context) => {
    context.mock.method(
        pool,
        'query',
        async (sql: string, values: unknown[]) => {
            if (sql.includes('INSERT INTO public.students')) {
                return {
                    rows: [{ id: values[0] === 'account-a' ? '17' : '22' }],
                };
            }
            if (sql.includes('SELECT name,student_number AS')) {
                return {
                    rows: [{ name: 'Student ' + values[0], theme: 'light' }],
                };
            }
            if (sql.includes('FROM public.clearances c')) {
                assert.match(sql, /WHERE c.student_id=\$1/);
                assert.match(
                    sql,
                    /c.requirement_instructions AS "requirementInstructions"/,
                );
                return {
                    rows: [
                        {
                            id: values[0],
                            schoolYear: '2026-2027',
                            status: 'pending',
                            requirementInstructions: {
                                xray:
                                    'Private instructions for student ' +
                                    values[0],
                            },
                            items: {
                                xray: {
                                    id: '8',
                                    status: 'submitted',
                                    reason: null,
                                },
                            },
                            exam: null,
                        },
                    ],
                };
            }
            return { rows: [] };
        },
    );
    const app = new Hono<{
        Variables: { user: { id: string; name: string; email: string } };
    }>();
    app.use('*', async (c, next) => {
        c.set('user', {
            id: c.req.header('Test-Account')!,
            name: 'Student',
            email: 'student@example.test',
        });
        await next();
    });
    app.route('/', records);

    for (const [account, ownId, otherId] of [
        ['account-a', '17', '22'],
        ['account-b', '22', '17'],
    ]) {
        const response = await app.request('/state?studentId=' + otherId, {
            headers: { 'Test-Account': account },
        });

        assert.equal(response.status, 200);
        const state = await response.json();
        assert.equal(state.clearances.length, 1);
        assert.equal(state.clearances[0].id, ownId);
        assert.equal(
            state.clearances[0].requirementInstructions.xray,
            'Private instructions for student ' + ownId,
        );
        assert.equal(state.clearances[0].items.xray.status, 'submitted');
    }
    const update = await app.request('/clearance/xray', {
        method: 'PATCH',
        headers: {
            'Test-Account': 'account-a',
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            status: 'approved',
            requirementInstructions: { xray: 'Forged' },
        }),
    });
    assert.equal(update.status, 404);
});
