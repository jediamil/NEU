import { HTTPException } from 'hono/http-exception';
import {
    cancerField,
    clearanceAnswerError,
    clearanceComponents,
    examFields,
    familyConditions,
    familyField,
    historyConditions,
    maxXrayBytes,
    medicationFields,
    noCondition,
    obgynField,
    obgynFields,
    otherCondition,
    otherConditionField,
    otherFamilyField,
    pastFields,
    relatives,
    reportFamilyHistory,
    socialFields,
    supplementFields,
} from '../src/clearance.ts';
import type {
    Answers,
    ClearanceComponent,
    ClearanceField,
    MedicalHistory,
    SubmissionStatus,
} from '../src/clearance.ts';
import { ACTIVE_SCHOOL_YEAR } from '../src/domain.ts';
import { pool } from './db.ts';
import { schoolYearAcceptsSubmissions } from '../src/clearance.ts';

export const activeSchoolYear = () =>
    process.env.CLINIC_ACTIVE_SCHOOL_YEAR ?? ACTIVE_SCHOOL_YEAR;

function clearanceSchoolYear(value: unknown): string {
    const match =
        typeof value === 'string' &&
        /^(19\d{2}|20\d{2}|21\d{2})-(\d{4})$/.exec(value);
    if (!match || Number(match[2]) !== Number(match[1]) + 1)
        return invalid('Choose a valid school year.');
    return match[0];
}

function invalid(message: string): never {
    throw new HTTPException(422, { message });
}

function conflict(message: string): never {
    throw new HTTPException(409, { message });
}

export function clearanceComponent(value: string): ClearanceComponent {
    const component = clearanceComponents.find((item) => item.key === value);
    if (!component)
        throw new HTTPException(404, { message: 'Clearance item not found.' });
    return component.key;
}

function object(value: unknown, label: string): Record<string, unknown> {
    if (typeof value !== 'object' || !value || Array.isArray(value))
        return invalid(`Enter valid ${label}.`);
    return value as Record<string, unknown>;
}

function choices(
    value: unknown,
    allowed: readonly string[],
    label: string,
): string[] {
    if (
        !Array.isArray(value) ||
        value.length > allowed.length ||
        !value.every(
            (item) => typeof item === 'string' && allowed.includes(item),
        )
    )
        return invalid(`Select valid ${label}.`);
    return [...new Set(value as string[])];
}

function answers(
    data: Record<string, unknown>,
    fields: readonly ClearanceField[],
): Answers {
    const result: Answers = {};
    for (const field of fields) {
        if (field.when && result[field.when[0]] !== field.when[1]) continue;
        const value = data[field.name] ?? '';
        const error = clearanceAnswerError(field, value);
        if (error) return invalid(error);
        if (typeof value === 'string' && value.trim())
            result[field.name] = value.trim();
    }
    return result;
}

function entries(
    value: unknown,
    fields: readonly ClearanceField[],
    label: string,
): Answers[] {
    if (!Array.isArray(value) || value.length > 20)
        return invalid(`Enter up to 20 ${label}.`);
    return value.map((entry) => answers(object(entry, label), fields));
}

export function validateHistory(value: unknown): MedicalHistory {
    const data = object(value, 'medical history');
    const conditions = choices(
        data.conditions,
        historyConditions,
        'diagnosed conditions',
    );
    if (
        !conditions.length ||
        (conditions.includes(noCondition) && conditions.length > 1)
    )
        return invalid(
            'Select your diagnosed conditions or choose None reported.',
        );
    const fields = object(data.answers, 'medical history answers');
    const familyAnswers = answers(fields, [familyField]);
    const family: MedicalHistory['family'] = {};
    if (familyAnswers.family_history === reportFamilyHistory) {
        const selectedRelatives = object(data.family, 'family medical history');
        for (const condition of familyConditions) {
            const selected = choices(
                selectedRelatives[condition] ?? [],
                relatives,
                'family members',
            );
            if (selected.length) family[condition] = selected;
        }
        if (!Object.keys(family).length)
            return invalid('Choose at least one condition and family member.');
    }
    const obgyn = answers(fields, [obgynField]);
    return {
        conditions,
        answers: {
            ...answers(fields, [
                ...pastFields,
                ...(conditions.includes('Cancer') ? [cancerField] : []),
                ...(conditions.includes(otherCondition)
                    ? [otherConditionField]
                    : []),
                ...(family[otherCondition] ? [otherFamilyField] : []),
                ...socialFields,
            ]),
            ...familyAnswers,
            ...obgyn,
            ...(obgyn.obgyn === 'Yes' ? answers(fields, obgynFields) : {}),
        },
        family,
        medications: entries(data.medications, medicationFields, 'medications'),
        supplements: entries(data.supplements, supplementFields, 'supplements'),
    };
}

export function validateExam(value: unknown): Answers {
    return answers(object(value, 'physical examination results'), examFields);
}

export function validateXray(value: unknown) {
    if (
        typeof value !== 'string' ||
        !value.length ||
        value.length > 4 * Math.ceil(maxXrayBytes / 3) ||
        value.length % 4 !== 0 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(value)
    )
        return invalid('Choose a JPEG or PNG image up to 4 MB.');
    const content = Buffer.from(value, 'base64');
    if (content.length > maxXrayBytes)
        return invalid('Choose an image up to 4 MB.');
    const jpeg =
        content.length > 16 &&
        content.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) &&
        content.subarray(-2).equals(Buffer.from([0xff, 0xd9]));
    const png =
        content.length >= 45 &&
        content
            .subarray(0, 8)
            .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
        content.toString('ascii', 12, 16) === 'IHDR' &&
        content.toString('ascii', content.length - 8, content.length - 4) ===
            'IEND';
    if (!jpeg && !png) return invalid('Choose a JPEG or PNG image.');
    return { content, type: jpeg ? 'image/jpeg' : 'image/png' };
}

const legacyColumns = {
    medical_history: 'documents_received',
    physical_exam: 'physical_exam',
    xray: 'xray_verified',
} as const satisfies Record<ClearanceComponent, string>;

type ClearanceRow = {
    id: string;
    status: string;
    physical_exam: boolean;
    documents_received: boolean;
    xray_verified: boolean;
    student_submission_open: boolean;
};

export async function readSubmission(
    studentId: string,
    component: ClearanceComponent,
    requestedYear = activeSchoolYear(),
) {
    const result = await pool.query<{
        id: string;
        payload: MedicalHistory | Answers | null;
    }>(
        `SELECT s.id::text, s.payload FROM public.clearance_submissions s
         JOIN public.clearances c ON c.id=s.clearance_id
         WHERE c.student_id=$1 AND c.school_year=$2 AND s.component=$3
         ORDER BY s.id DESC LIMIT 1`,
        [studentId, clearanceSchoolYear(requestedYear), component],
    );
    return result.rows[0] ?? { id: null, payload: null };
}

export async function submitClearance(
    studentId: string,
    component: ClearanceComponent,
    data: Record<string, unknown>,
) {
    const schoolYear = clearanceSchoolYear(data.schoolYear);
    const { requestKey, previousId } = data;
    if (
        typeof requestKey !== 'string' ||
        !/^[A-Za-z0-9_-]{12,64}$/.test(requestKey) ||
        (previousId !== null &&
            (typeof previousId !== 'string' ||
                !/^[1-9]\d{0,18}$/.test(previousId)))
    )
        return invalid(
            'Open this clearance item again and retry the submission.',
        );
    const payload =
        component === 'medical_history'
            ? validateHistory(data.payload)
            : component === 'physical_exam'
              ? validateExam(data.payload)
              : null;
    const image = component === 'xray' ? validateXray(data.image) : null;
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const {
            rows: [record],
        } = await client.query<ClearanceRow>(
            `SELECT id::text,status,physical_exam,documents_received,xray_verified,student_submission_open
             FROM public.clearances WHERE student_id=$1 AND school_year=$2 FOR UPDATE`,
            [studentId, schoolYear],
        );
        if (
            !record ||
            !schoolYearAcceptsSubmissions(
                schoolYear,
                activeSchoolYear(),
                record.student_submission_open,
            )
        )
            return conflict(
                'The clinic has not opened this school year for submissions.',
            );
        const {
            rows: [repeat],
        } = await client.query<{ id: string }>(
            'SELECT id::text FROM public.clearance_submissions WHERE clearance_id=$1 AND component=$2 AND request_key=$3',
            [record.id, component, requestKey],
        );
        if (repeat) {
            await client.query('COMMIT');
            return repeat;
        }
        const {
            rows: [current],
        } = await client.query<{ id: string; status: SubmissionStatus }>(
            'SELECT id::text,status FROM public.clearance_submissions WHERE clearance_id=$1 AND component=$2 ORDER BY id DESC LIMIT 1',
            [record.id, component],
        );
        if (
            record.status === 'cleared' ||
            (current
                ? current.status !== 'returned'
                : record[legacyColumns[component]]) ||
            previousId !== (current?.id ?? null)
        )
            return conflict(
                'This item has changed. Refresh your clearance and try again.',
            );
        const {
            rows: [submission],
        } = await client.query<{ id: string }>(
            `INSERT INTO public.clearance_submissions(clearance_id,component,request_key,payload,created_at,updated_at)
             VALUES($1,$2,$3,$4,now() AT TIME ZONE 'Asia/Manila',now() AT TIME ZONE 'Asia/Manila') RETURNING id::text`,
            [
                record.id,
                component,
                requestKey,
                payload ? JSON.stringify(payload) : null,
            ],
        );
        if (image)
            await client.query(
                'INSERT INTO public.clearance_images(clearance_submission_id,content_type,content) VALUES($1,$2,$3)',
                [submission.id, image.type, image.content],
            );
        await client.query(
            `UPDATE public.clearances c SET
             status=CASE WHEN EXISTS(
               SELECT 1 FROM (
                 SELECT DISTINCT ON (component) component,status FROM public.clearance_submissions
                 WHERE clearance_id=c.id ORDER BY component,id DESC
               ) latest WHERE status='returned'
             ) THEN 'incomplete' ELSE 'pending' END,
             student_snapshot=COALESCE(c.student_snapshot,(
               SELECT json_build_object('name',name,'student_number',student_number,'program',program,'year_level',year_level)
               FROM public.students WHERE id=c.student_id
             )),
             updated_at=now() AT TIME ZONE 'Asia/Manila' WHERE c.id=$1`,
            [record.id],
        );
        await client.query('COMMIT');
        return submission;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}
