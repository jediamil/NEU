import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { pool } from './db.ts';
import { uploadStudentAvatar } from './avatars.ts';
import { maxAvatarBytes } from '../src/avatar.ts';
import {
    activeSchoolYear,
    clearanceComponent,
    readSubmission,
    submitClearance,
} from './clearance.ts';
import {
    maxXrayBytes,
    schoolYearAcceptsSubmissions,
} from '../src/clearance.ts';
import {
    bookingDates,
    bookingClosesAt,
    PERIODS,
    bookingServices,
    validateStudentProfile,
} from '../src/domain.ts';
import type { EditableProfile, Period } from '../src/domain.ts';

type Identity = { id: string; name: string; email: string };
type Variables = { user: Identity; studentId: string };
export const records = new Hono<{ Variables: Variables }>();
const fail = (status: 400 | 404 | 409 | 422, message: string): never => {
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
async function body(request: Request): Promise<Record<string, unknown>> {
    try {
        const value: unknown = await request.json();
        if (!value || Array.isArray(value) || typeof value !== 'object')
            return fail(400, 'Enter valid request data.');
        return value as Record<string, unknown>;
    } catch {
        return fail(400, 'Enter valid request data.');
    }
}

records.use('*', async (c, next) => {
    const user = c.get('user');
    // Only an exact managed identity is linked. An unverified email must never claim an existing clinic record.
    const student = await pool.query(
        `INSERT INTO public.students(neon_auth_id,student_number,name,email,program,year_level,created_at,updated_at)
         VALUES($1,$2,$3,$4,'Awaiting clinic verification',1,(now() AT TIME ZONE 'Asia/Manila'),(now() AT TIME ZONE 'Asia/Manila'))
         ON CONFLICT(neon_auth_id) DO NOTHING RETURNING id,deleted_at`,
        [
            user.id,
            'PENDING-' + user.id.replaceAll('-', '').slice(0, 20),
            user.name,
            user.email,
        ],
    );
    const account =
        student.rows[0] ??
        (
            await pool.query(
                'SELECT id,deleted_at FROM public.students WHERE neon_auth_id=$1',
                [user.id],
            )
        ).rows[0];
    if (!account || account.deleted_at != null) {
        throw new HTTPException(403, {
            message:
                'Your student account is inactive. Please contact the clinic.',
        });
    }
    const id = account.id as string;
    await pool.query(
        `INSERT INTO public.clearances(student_id,school_year,status,student_snapshot,created_at,updated_at)
         SELECT id,$2,'pending',NULL,(now() AT TIME ZONE 'Asia/Manila'),(now() AT TIME ZONE 'Asia/Manila')
         FROM public.students WHERE id=$1 ON CONFLICT(student_id,school_year) DO NOTHING`,
        [id, activeSchoolYear()],
    );
    c.set('studentId', id);
    await next();
});

records.get('/state', async (c) => {
    const id = c.get('studentId');
    const activeYear = activeSchoolYear();
    const dates = bookingDates();
    const [
        students,
        visits,
        clearances,
        reads,
        announcements,
        counts,
        schedules,
    ] = await Promise.all([
        pool.query(
            `SELECT name,student_number AS "studentNumber",age,program,college,year_level AS "yearLevel",
             COALESCE(email,'') AS email,COALESCE(phone,'') AS phone,avatar_url AS "avatarUrl",theme FROM public.students WHERE id=$1`,
            [id],
        ),
        pool.query(
            `SELECT a.mobile_id::text AS id,a.reference,s.date::text,
            COALESCE(t.period,CASE WHEN t.starts_at::time < '12:00'::time THEN 'morning' ELSE 'afternoon' END) AS period,
            a.service,to_jsonb(a)->'services' AS services,a.status,COALESCE(a.notes,'') AS notes,
            to_char(t.starts_at,'FMHH12:MI AM') || ' to ' || to_char(t.ends_at,'FMHH12:MI AM') AS "timeRange"
            FROM public.appointments a JOIN public.appointment_slots t ON t.id=a.appointment_slot_id
            JOIN public.clinic_schedules s ON s.id=t.clinic_schedule_id WHERE a.student_id=$1 ORDER BY a.created_at DESC LIMIT 200`,
            [id],
        ),
        pool.query(
            `SELECT c.id::text,c.school_year AS "schoolYear",COALESCE((c.student_snapshot->>'year_level')::int,(SELECT year_level FROM public.students WHERE id=$1)) AS "yearLevel",
            c.status,COALESCE(items.value->'physical_exam'->>'status' = 'approved',c.physical_exam) AS "physicalExam",
            COALESCE(items.value->'medical_history'->>'status' = 'approved',c.documents_received) AS "documentsReceived",
            COALESCE(items.value->'xray'->>'status' = 'approved',c.xray_verified) AS "xrayVerified",
            c.reviewed_at::date::text AS "reviewedAt",COALESCE(c.notes,'') AS notes,c.exam_data AS exam,COALESCE(items.value,'{}'::jsonb) AS items,
            c.student_submission_open AS "openedByClinic",c.student_follow_up AS "followUp",c.student_follow_up_note AS "followUpNote",
            c.requirement_instructions AS "requirementInstructions"
            FROM public.clearances c LEFT JOIN LATERAL (
              SELECT jsonb_object_agg(component,jsonb_build_object('id',id::text,'status',status,'reason',review_reason)) AS value
              FROM (
                SELECT DISTINCT ON (component) component,id,status,review_reason FROM public.clearance_submissions
                WHERE clearance_id=c.id ORDER BY component,id DESC
              ) latest
            ) items ON TRUE WHERE c.student_id=$1 ORDER BY c.school_year DESC`,
            [id],
        ),
        pool.query(
            'SELECT announcement_id::text FROM public.student_announcement_reads WHERE student_id=$1',
            [id],
        ),
        pool.query(`SELECT id::text,'CLINIC UPDATE' AS category,title,left(body,140) AS summary,body,image_url AS "imageUrl",
            'megaphone-outline' AS icon,'green' AS color FROM public.announcements
            WHERE audience IN ('students','everyone') AND published_at<=(now() AT TIME ZONE 'Asia/Manila') ORDER BY published_at DESC LIMIT 100`),
        pool.query(
            `SELECT s.date::text,COALESCE(t.period,CASE WHEN t.starts_at::time < '12:00'::time THEN 'morning' ELSE 'afternoon' END) AS period,count(*)::int AS count
            FROM public.appointments a JOIN public.appointment_slots t ON t.id=a.appointment_slot_id JOIN public.clinic_schedules s ON s.id=t.clinic_schedule_id
            WHERE s.date BETWEEN $1 AND $2 AND a.status<>'cancelled' GROUP BY s.date,2`,
            [dates[0], dates.at(-1)],
        ),
        pool.query(
            `SELECT s.id,s.date::text,s.morning_capacity AS morning,s.afternoon_capacity AS afternoon,s.daily_capacity AS daily,s.is_open,s.booking_cutoff,
            t.period,t.capacity,t.starts_at::text,t.ends_at::text FROM public.clinic_schedules s
            LEFT JOIN public.appointment_slots t ON t.clinic_schedule_id=s.id AND t.period IS NOT NULL WHERE s.date BETWEEN $1 AND $2`,
            [dates[0], dates.at(-1)],
        ),
    ]);
    const slots = Object.fromEntries(
        dates.map((date) => {
            const day = schedules.rows.filter((row) => row.date === date);
            const schedule = day[0];
            const reserved = { morning: 0, afternoon: 0 };
            for (const row of counts.rows)
                if (row.date === date)
                    reserved[row.period as Period] = row.count;
            const dailyRemaining = schedule?.is_open
                ? Math.max(
                      0,
                      schedule.daily - reserved.morning - reserved.afternoon,
                  )
                : 0;
            const remaining = (period: Period) => {
                const slot = day.find((row) => row.period === period);
                if (
                    !slot ||
                    bookingClosesAt(date, period, schedule.booking_cutoff) <=
                        Date.now()
                )
                    return 0;
                return Math.max(
                    0,
                    Math.min(
                        schedule[period] - reserved[period],
                        slot.capacity - reserved[period],
                        dailyRemaining,
                    ),
                );
            };
            return [
                date,
                {
                    morning: remaining('morning'),
                    afternoon: remaining('afternoon'),
                    reserved,
                    dailyRemaining,
                    bookingCutoff: schedule?.booking_cutoff,
                },
            ];
        }),
    );
    const { theme, ...profile } = students.rows[0];
    const medicalRecords = clearances.rows.map(
        ({ openedByClinic, ...record }) => {
            const exam = record.exam;
            return {
                ...record,
                submissionsOpen: schoolYearAcceptsSubmissions(
                    record.schoolYear,
                    activeYear,
                    openedByClinic,
                ),
                exam: exam
                    ? {
                          height: exam.height_cm ?? null,
                          weight: exam.weight_kg ?? null,
                          bp:
                              exam.bp_systolic && exam.bp_diastolic
                                  ? `${exam.bp_systolic}/${exam.bp_diastolic}`
                                  : '',
                          temperature: exam.temperature_c ?? null,
                          leftEye: exam.eye_left ?? '',
                          rightEye: exam.eye_right ?? '',
                          physicianNotes: exam.physician_notes ?? '',
                      }
                    : null,
            };
        },
    );
    return c.json({
        version: 1,
        started: true,
        connected: true,
        profile,
        theme,
        activeSchoolYear: activeYear,
        visits: visits.rows,
        clearances: medicalRecords,
        announcements: announcements.rows,
        readAnnouncements: reads.rows.map((row) => row.announcement_id),
        slots,
    });
});

const clearanceFormLimit = bodyLimit({
    maxSize: 160 * 1024,
    onError: (c) =>
        c.json(
            {
                error: 'This form is too large. Shorten your responses and try again.',
            },
            413,
        ),
});
const xrayLimit = bodyLimit({
    maxSize: 4 * Math.ceil(maxXrayBytes / 3) + 1024,
    onError: (c) =>
        c.json({ error: 'Choose a JPEG or PNG image up to 4 MB.' }, 413),
});

records.get('/clearance/:component', async (c) => {
    const component = clearanceComponent(c.req.param('component'));
    return c.json(
        await readSubmission(
            c.get('studentId'),
            component,
            c.req.query('schoolYear'),
        ),
    );
});
records.post(
    '/clearance/:component',
    (c, next) =>
        (clearanceComponent(c.req.param('component')) === 'xray'
            ? xrayLimit
            : clearanceFormLimit)(c, next),
    async (c) => {
        const component = clearanceComponent(c.req.param('component'));
        return c.json(
            await submitClearance(
                c.get('studentId'),
                component,
                await body(c.req.raw),
            ),
        );
    },
);

records.post('/visits', async (c) => {
    const data = await body(c.req.raw);
    if (
        Object.keys(data).some(
            (key) =>
                !['date', 'period', 'service', 'services', 'notes'].includes(
                    key,
                ),
        )
    )
        fail(422, 'Only reservation details can be submitted.');
    const date = text(data.date, 'clinic date', 10, 10);
    const period = text(data.period, 'booking period', 12) as Period;
    const services = bookingServices(data.services ?? [data.service]);
    if (!services)
        return fail(422, 'Choose one or more available clinic services.');
    const notes = text(data.notes ?? '', 'appointment notes', 1000);
    if (!Object.hasOwn(PERIODS, period) || !bookingDates().includes(date))
        fail(422, 'Choose an open clinic date and period within four weeks.');
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        // Both Laravel and mobile lock the same clinic-day row before its slots.
        const schedule = (
            await client.query(
                'SELECT * FROM public.clinic_schedules WHERE date=$1 FOR UPDATE',
                [date],
            )
        ).rows[0];
        if (!schedule?.is_open)
            fail(409, 'The clinic has not opened this date for appointments.');
        const slot = (
            await client.query(
                'SELECT * FROM public.appointment_slots WHERE clinic_schedule_id=$1 AND period=$2 FOR UPDATE',
                [schedule.id, period],
            )
        ).rows[0];
        if (!slot) fail(409, 'This booking period is unavailable.');
        if (
            bookingClosesAt(date, period, schedule.booking_cutoff) <= Date.now()
        )
            fail(409, 'Booking has ended for this period.');
        const reservations = await client.query(
            `SELECT a.student_id,a.appointment_slot_id,
            COALESCE(t.period,CASE WHEN t.starts_at::time < '12:00'::time THEN 'morning' ELSE 'afternoon' END) AS period
            FROM public.appointments a JOIN public.appointment_slots t ON t.id=a.appointment_slot_id
            WHERE t.clinic_schedule_id=$1 AND a.status<>'cancelled'`,
            [schedule.id],
        );
        if (
            reservations.rows.some(
                (row) => String(row.student_id) === String(c.get('studentId')),
            )
        )
            fail(
                409,
                'You already have an appointment on this date. Cancel it before booking a different period.',
            );
        const periodRows = reservations.rows.filter(
            (row) => row.period === period,
        );
        if (
            reservations.rows.length >= schedule.daily_capacity ||
            periodRows.length >= schedule[period + '_capacity'] ||
            reservations.rows.filter(
                (row) => row.appointment_slot_id === slot.id,
            ).length >= slot.capacity
        )
            fail(409, 'This booking period is full. Please choose another.');
        const id = randomUUID();
        const reference = 'NEU-' + id.slice(0, 8).toUpperCase();
        await client.query(
            `INSERT INTO public.appointments(mobile_id,student_id,appointment_slot_id,reference,service,services,status,notes,created_at,updated_at)
            VALUES($1,$2,$3,$4,$5,$6,'scheduled',$7,(now() AT TIME ZONE 'Asia/Manila'),(now() AT TIME ZONE 'Asia/Manila'))`,
            [
                id,
                c.get('studentId'),
                slot.id,
                reference,
                services[0] === 'medical_clearance_submission'
                    ? 'document_submission'
                    : services[0],
                JSON.stringify(services),
                notes,
            ],
        );
        await client.query('COMMIT');
        return c.json({ id, reference }, 201);
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
});

records.post('/visits/:id/cancel', async (c) => {
    const id = c.req.param('id');
    if (!/^[0-9a-f-]{36}$/i.test(id)) fail(404, 'Visit not found.');
    const result = await pool.query(
        `UPDATE public.appointments a SET status='cancelled',updated_at=(now() AT TIME ZONE 'Asia/Manila')
        FROM public.appointment_slots t WHERE a.appointment_slot_id=t.id AND a.mobile_id=$1 AND a.student_id=$2 AND a.status='scheduled'
        AND t.starts_at > (now() AT TIME ZONE 'Asia/Manila') RETURNING a.id`,
        [id, c.get('studentId')],
    );
    if (!result.rowCount) {
        const exists = await pool.query(
            'SELECT id FROM public.appointments WHERE mobile_id=$1 AND student_id=$2',
            [id, c.get('studentId')],
        );
        if (!exists.rowCount) fail(404, 'Visit not found.');
        fail(409, 'Only a future scheduled visit can be cancelled.');
    }
    return c.json({ ok: true });
});

const profileColumns = {
    name: 'name',
    age: 'age',
    yearLevel: 'year_level',
    program: 'program',
    college: 'college',
    email: 'email',
    phone: 'phone',
    theme: 'theme',
} satisfies Record<keyof EditableProfile | 'theme', string>;

records.post(
    '/profile/avatar',
    bodyLimit({
        maxSize: 4 * Math.ceil(maxAvatarBytes / 3) + 1024,
        onError: (c) =>
            c.json({ error: 'Choose a JPEG or PNG image up to 2 MB.' }, 413),
    }),
    async (c) => {
        const input = await body(c.req.raw);
        return c.json(
            await uploadStudentAvatar(c.get('studentId'), input.image),
        );
    },
);

records.patch('/profile', async (c) => {
    const { theme, ...input } = await body(c.req.raw);
    if (theme != null && !['system', 'light', 'dark'].includes(theme as string))
        fail(422, 'Choose a valid appearance.');

    let profile: Partial<EditableProfile>;
    try {
        profile = validateStudentProfile(input);
    } catch (error) {
        return fail(
            422,
            error instanceof Error
                ? error.message
                : 'Enter valid student information.',
        );
    }
    const changes = Object.entries({
        ...profile,
        ...(theme != null ? { theme } : {}),
    });
    if (!changes.length) return c.json({ ok: true });

    const assignments = changes.map(
        ([field], index) =>
            profileColumns[field as keyof typeof profileColumns] +
            '=$' +
            (index + 2),
    );
    await pool.query(
        `UPDATE public.students SET ${assignments.join(',')},updated_at=(now() AT TIME ZONE 'Asia/Manila') WHERE id=$1`,
        [c.get('studentId'), ...changes.map(([, value]) => value)],
    );
    return c.json({ ok: true });
});
records.post('/announcements/:id/read', async (c) => {
    const id = c.req.param('id');
    if (!/^\d{1,18}$/.test(id)) fail(404, 'Announcement not found.');
    const result = await pool.query(
        `INSERT INTO public.student_announcement_reads(student_id,announcement_id)
        SELECT $1,id FROM public.announcements WHERE id=$2 AND audience IN ('students','everyone') AND published_at<=(now() AT TIME ZONE 'Asia/Manila')
        ON CONFLICT(student_id,announcement_id) DO NOTHING RETURNING id`,
        [c.get('studentId'), id],
    );
    if (!result.rowCount) {
        const exists = await pool.query(
            "SELECT id FROM public.announcements WHERE id=$1 AND audience IN ('students','everyone') AND published_at<=(now() AT TIME ZONE 'Asia/Manila')",
            [id],
        );
        if (!exists.rowCount) fail(404, 'Announcement not found.');
    }
    return c.json({ ok: true });
});
