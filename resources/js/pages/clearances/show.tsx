import { Form, Head, Link, useForm } from '@inertiajs/react';
import {
    ArrowLeft,
    ArrowUpRight,
    ChevronDown,
    ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import { ClearanceHistory } from '@/components/clearance-history';
import { dateLabel, SectionHeading, StatusBadge } from '@/components/clinic-ui';
import InputError from '@/components/input-error';
import { StudentDialog } from '@/components/student-dialog';
import { StudentRecordHeading } from '@/components/student-record-heading';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { index, update } from '@/routes/clearances';
import { image, update as review } from '@/routes/clearances/submissions';
import type { ClearanceRecord, ExamData, Student } from '@/types/clinic';
import {
    cancerField,
    clearanceComponents,
    clearanceItemLabels,
    examFields,
    familyField,
    medicationFields,
    obgynField,
    obgynFields,
    otherConditionField,
    otherFamilyField,
    pastFields,
    socialFields,
    supplementFields,
} from '../../../../mobile/src/clearance';
import type {
    Answers,
    ClearanceComponent,
    ClearanceField,
    ClearanceItemStatus,
    MedicalHistory,
} from '../../../../mobile/src/clearance';

type Requirement = {
    component: ClearanceComponent;
    status: ClearanceItemStatus;
    submission: {
        id: number;
        payload: MedicalHistory | Answers | null;
        submitted_at: string;
        reviewed_at: string | null;
        reviewer: string | null;
        review_reason: string | null;
    } | null;
};

function AnswerList({
    fields,
    values,
}: {
    fields: readonly ClearanceField[];
    values: Answers;
}) {
    const present = fields.filter((field) => values[field.name]);
    return present.length ? (
        <dl className="grid gap-3 sm:grid-cols-2">
            {present.map((field) => (
                <div key={field.name} className="min-w-0">
                    <dt className="text-xs font-medium text-muted-foreground">
                        {field.label}
                    </dt>
                    <dd className="mt-1 text-sm wrap-anywhere whitespace-pre-wrap">
                        {values[field.name]}
                    </dd>
                </div>
            ))}
        </dl>
    ) : null;
}

function HistoryAnswers({ history }: { history: MedicalHistory }) {
    const sections = [
        ['Personal and social history', socialFields],
        ['OB-GYN history', [obgynField, ...obgynFields]],
    ] as const;
    return (
        <div className="grid gap-5">
            <section className="grid gap-2">
                <h3 className="text-sm font-semibold">Past medical history</h3>
                <p className="text-sm wrap-anywhere">
                    {history.conditions.join(', ')}
                </p>
                <AnswerList
                    fields={[cancerField, otherConditionField, ...pastFields]}
                    values={history.answers}
                />
            </section>
            <section className="grid gap-2 border-t pt-4">
                <h3 className="text-sm font-semibold">
                    Family medical history
                </h3>
                <AnswerList
                    fields={[familyField, otherFamilyField]}
                    values={history.answers}
                />
                {Object.keys(history.family).length > 0 && (
                    <ul className="grid gap-1 text-sm">
                        {Object.entries(history.family).map(
                            ([condition, relatives]) => (
                                <li key={condition}>
                                    <span className="font-medium">
                                        {condition}
                                    </span>{' '}
                                    · {relatives.join(', ')}
                                </li>
                            ),
                        )}
                    </ul>
                )}
            </section>
            {sections.map(
                ([title, fields]) =>
                    fields.some((field) => history.answers[field.name]) && (
                        <section
                            key={title}
                            className="grid gap-2 border-t pt-4"
                        >
                            <h3 className="text-sm font-semibold">{title}</h3>
                            <AnswerList
                                fields={fields}
                                values={history.answers}
                            />
                        </section>
                    ),
            )}
            {(
                [
                    [
                        'Current medications',
                        history.medications,
                        medicationFields,
                    ],
                    [
                        'Over-the-counter products and supplements',
                        history.supplements,
                        supplementFields,
                    ],
                ] as const
            ).map(([title, entries, fields]) => (
                <section key={title} className="grid gap-2 border-t pt-4">
                    <h3 className="text-sm font-semibold">{title}</h3>
                    {entries.length ? (
                        entries.map((values, index) => (
                            <div key={index} className="rounded-lg border p-3">
                                <AnswerList fields={fields} values={values} />
                            </div>
                        ))
                    ) : (
                        <p className="text-sm text-muted-foreground">
                            None listed
                        </p>
                    )}
                </section>
            ))}
        </div>
    );
}

function ReviewForm({
    clearance,
    submission,
}: {
    clearance: number;
    submission: number;
}) {
    const form = useForm({ decision: '', reason: '' });
    const reasonId = 'reason-' + submission;
    function decide(decision: 'approved' | 'returned') {
        form.transform((data) => ({ ...data, decision }));
        form.submit(review({ clearance, submission }), {
            preserveScroll: true,
        });
    }
    return (
        <div className="grid gap-3 border-t pt-4">
            <div className="grid gap-2">
                <Label htmlFor={reasonId}>Reason for return</Label>
                <textarea
                    id={reasonId}
                    className="field-input min-h-20 w-full"
                    value={form.data.reason}
                    maxLength={1500}
                    placeholder="Tell the student what to correct."
                    onChange={(event) =>
                        form.setData('reason', event.target.value)
                    }
                    disabled={form.processing}
                />
                <InputError
                    message={form.errors.reason ?? form.errors.decision}
                />
            </div>
            <div className="flex flex-wrap gap-2">
                <Button
                    type="button"
                    disabled={form.processing}
                    onClick={() => decide('approved')}
                >
                    Approve
                </Button>
                <Button
                    type="button"
                    variant="outline"
                    disabled={form.processing}
                    onClick={() => decide('returned')}
                >
                    Return for correction
                </Button>
            </div>
        </div>
    );
}

function ReviewItem({
    requirement,
    record,
}: {
    requirement: Requirement;
    record: ClearanceRecord | null;
}) {
    const { component, status, submission } = requirement;
    const title = clearanceComponents.find(
        (item) => item.key === component,
    )?.title;
    const canReview = status === 'submitted' && record?.status !== 'cleared';
    const imageUrl =
        component === 'xray' && submission && record?.id
            ? image.url({ clearance: record.id, submission: submission.id })
            : null;
    return (
        <section className="panel min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-2 px-4 py-4 sm:px-5">
                <div className="min-w-0">
                    <h2 className="font-semibold">{title}</h2>
                    {submission && (
                        <p className="mt-1 text-xs text-muted-foreground">
                            Submitted {dateLabel(submission.submitted_at)}
                            {submission.reviewer &&
                                ' · Reviewed by ' + submission.reviewer}
                        </p>
                    )}
                </div>
                <Badge
                    variant={
                        status === 'approved' ||
                        status === 'previously_verified'
                            ? 'secondary'
                            : 'outline'
                    }
                >
                    {clearanceItemLabels[status]}
                </Badge>
            </div>
            {submission?.review_reason && (
                <p className="mx-4 mb-4 rounded-lg bg-muted px-3 py-2 text-sm wrap-anywhere whitespace-pre-wrap sm:mx-5">
                    {submission.review_reason}
                </p>
            )}
            {submission && (
                <details className="group border-t">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-medium text-primary sm:px-5">
                        {component === 'xray'
                            ? 'View X-ray'
                            : 'View submitted answers'}
                        <ChevronDown
                            className="size-4 group-open:rotate-180"
                            aria-hidden
                        />
                    </summary>
                    <div className="grid gap-4 px-4 pb-4 sm:px-5">
                        {imageUrl && (
                            <div className="grid gap-2">
                                <img
                                    src={imageUrl}
                                    alt="X-ray submitted by the student"
                                    loading="lazy"
                                    className="max-h-96 w-full rounded-lg border bg-muted object-contain"
                                />
                                <Button
                                    asChild
                                    variant="outline"
                                    size="sm"
                                    className="w-fit"
                                >
                                    <a
                                        href={imageUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                    >
                                        Open full-size image{' '}
                                        <ArrowUpRight className="size-4" />
                                    </a>
                                </Button>
                            </div>
                        )}
                        {component === 'medical_history' &&
                            submission.payload && (
                                <HistoryAnswers
                                    history={
                                        submission.payload as MedicalHistory
                                    }
                                />
                            )}
                        {component === 'physical_exam' &&
                            submission.payload && (
                                <AnswerList
                                    fields={examFields}
                                    values={submission.payload as Answers}
                                />
                            )}
                        {canReview && record?.id && (
                            <ReviewForm
                                key={submission.id}
                                clearance={record.id}
                                submission={submission.id}
                            />
                        )}
                    </div>
                </details>
            )}
        </section>
    );
}

const existingExamLabels: Record<keyof ExamData, string> = {
    height_cm: 'Height (cm)',
    weight_kg: 'Weight (kg)',
    bp_systolic: 'Systolic blood pressure (mmHg)',
    bp_diastolic: 'Diastolic blood pressure (mmHg)',
    temperature_c: 'Temperature (°C)',
    eye_left: 'Visual acuity, left eye',
    eye_right: 'Visual acuity, right eye',
    last_menstrual_period: 'Last menstrual period',
    has_cough: 'Cough',
    has_colds: 'Colds',
    has_allergies: 'Allergies',
    allergy_details: 'Allergy details',
    physician_notes: 'Physician notes',
};

function ExistingExam({ exam }: { exam: ExamData }) {
    const values = Object.fromEntries(
        Object.entries(exam)
            .filter(([, value]) => value != null)
            .map(([key, value]) => [
                key,
                typeof value === 'boolean'
                    ? value
                        ? 'Yes'
                        : 'No'
                    : String(value),
            ]),
    );
    return (
        <details className="panel min-w-0">
            <summary className="cursor-pointer px-4 py-3 text-sm font-medium sm:px-5">
                Existing clinic examination
            </summary>
            <div className="border-t px-4 py-4 sm:px-5">
                <AnswerList
                    fields={Object.entries(existingExamLabels).map(
                        ([name, label]) => ({ name, label }),
                    )}
                    values={values}
                />
            </div>
        </details>
    );
}

export default function ClearanceRecordPage({
    student,
    record,
    requirements,
    school_year,
    history,
}: {
    student: Student;
    record: ClearanceRecord | null;
    requirements: Requirement[];
    school_year: string;
    history: ClearanceRecord[];
}) {
    const [editing, setEditing] = useState(false);
    const ready = requirements.filter(
        (item) =>
            item.status === 'approved' || item.status === 'previously_verified',
    ).length;
    const details = record?.student_snapshot ?? student;
    const signedOff = record?.status === 'cleared';

    return (
        <>
            <Head title={student.name + ' · Medical clearance'} />
            <div className="clinic-page gap-5">
                <Link
                    href={index({ query: { school_year } })}
                    className="flex w-fit items-center gap-2 text-sm font-medium text-muted-foreground hover:text-primary"
                >
                    <ArrowLeft className="size-4" /> Medical clearances
                </Link>
                <StudentRecordHeading
                    student={student}
                    onEdit={() => setEditing(true)}
                >
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t bg-muted/25 px-4 py-3 text-sm sm:px-5">
                        <span className="font-medium">
                            School year {school_year}
                        </span>
                        <span className="text-muted-foreground">
                            {details.program} · Year {details.year_level}
                        </span>
                        <StatusBadge status={record?.status ?? 'pending'} />
                    </div>
                </StudentRecordHeading>
                <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
                    <div className="grid min-w-0 gap-3">
                        {requirements.map((item) => (
                            <ReviewItem
                                key={item.component}
                                record={record}
                                requirement={item}
                            />
                        ))}
                        {record?.exam_data && (
                            <ExistingExam exam={record.exam_data} />
                        )}
                    </div>
                    <div className="grid min-w-0 gap-4">
                        <section className="panel min-w-0">
                            <SectionHeading
                                title="Final clinic sign-off"
                                description={
                                    signedOff
                                        ? 'Cleared for enrollment'
                                        : ready +
                                          ' of 3 items ready for sign-off'
                                }
                            />
                            <div className="grid gap-3 px-4 py-4 sm:px-5">
                                {signedOff ? (
                                    <>
                                        {record.reviewed_at && (
                                            <p className="text-sm text-muted-foreground">
                                                Signed off{' '}
                                                {dateLabel(record.reviewed_at)}
                                                {record.reviewer &&
                                                    ' by ' +
                                                        record.reviewer.name}
                                            </p>
                                        )}
                                        {record.notes && (
                                            <p className="text-sm wrap-anywhere whitespace-pre-wrap">
                                                {record.notes}
                                            </p>
                                        )}
                                    </>
                                ) : (
                                    <Form
                                        key={school_year}
                                        action={update(student.id)}
                                        options={{ preserveScroll: true }}
                                        className="grid gap-3"
                                    >
                                        {({ errors, processing }) => (
                                            <>
                                                <input
                                                    type="hidden"
                                                    name="school_year"
                                                    value={school_year}
                                                />
                                                <input
                                                    type="hidden"
                                                    name="status"
                                                    value="cleared"
                                                />
                                                <div className="grid gap-2">
                                                    <Label htmlFor="clearance-notes">
                                                        Note to student
                                                        (optional)
                                                    </Label>
                                                    <textarea
                                                        id="clearance-notes"
                                                        name="notes"
                                                        defaultValue={
                                                            record?.notes ?? ''
                                                        }
                                                        maxLength={3000}
                                                        className="field-input min-h-20 w-full"
                                                    />
                                                    <InputError
                                                        message={
                                                            errors.notes ??
                                                            errors.status ??
                                                            errors.school_year
                                                        }
                                                    />
                                                </div>
                                                <Button
                                                    type="submit"
                                                    className="w-fit"
                                                    disabled={
                                                        ready !== 3 ||
                                                        processing ||
                                                        !record
                                                    }
                                                >
                                                    <ShieldCheck className="size-4" />{' '}
                                                    Sign off clearance
                                                </Button>
                                            </>
                                        )}
                                    </Form>
                                )}
                            </div>
                        </section>
                        <ClearanceHistory
                            studentId={student.id}
                            records={history}
                        />
                    </div>
                </div>
            </div>
            {editing && (
                <StudentDialog
                    onClose={() => setEditing(false)}
                    student={student}
                />
            )}
        </>
    );
}
