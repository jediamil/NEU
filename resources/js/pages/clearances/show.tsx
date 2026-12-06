import { Head, Link, setLayoutProps, useForm } from '@inertiajs/react';
import {
    ArrowLeft,
    ArrowUpRight,
    ChevronDown,
    ShieldCheck,
} from 'lucide-react';
import type { FormEvent } from 'react';
import { ClearanceSubmissionEditor } from '@/components/clearance-submission-editor';
import { dateLabel, Field, StatusBadge } from '@/components/clinic-ui';
import InputError from '@/components/input-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { update } from '@/routes/clearances';
import { update as updateFollowUp } from '@/routes/clearances/follow-up';
import { update as updateRequirement } from '@/routes/clearances/requirements';
import { image, update as review } from '@/routes/clearances/submissions';
import { index as studentsIndex, show as studentShow } from '@/routes/students';
import type { ClearanceRecord, ExamData, Student } from '@/types/clinic';
import {
    cancerField,
    clearanceComponents,
    clearanceFollowUpLabels,
    clearanceItemLabels,
    examFields,
    familyField,
    fitToEnroll,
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
    instructions: string | null;
    submission: {
        id: number;
        payload: MedicalHistory | Answers | null;
        submitted_at: string;
        reviewed_at: string | null;
        reviewer: string | null;
        editor: string | null;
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

function RequirementInstructions({
    studentId,
    schoolYear,
    requirement,
}: {
    studentId: number;
    schoolYear: string;
    requirement: Requirement;
}) {
    const form = useForm({
        school_year: schoolYear,
        instructions: requirement.instructions ?? '',
    });
    const component = clearanceComponents.find(
        (item) => item.key === requirement.component,
    )!;
    const inputId = 'instructions-' + component.key;

    function save(event: FormEvent) {
        event.preventDefault();
        form.submit(
            updateRequirement({ student: studentId, component: component.key }),
            {
                preserveScroll: true,
                onSuccess: () => form.setDefaults(),
            },
        );
    }

    return (
        <details className="border-t">
            <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-primary sm:px-5">
                Student submission instructions
            </summary>
            <form onSubmit={save} className="grid gap-3 px-4 pb-4 sm:px-5">
                <div className="grid gap-2">
                    <Label htmlFor={inputId}>
                        Instructions for the student
                    </Label>
                    <textarea
                        id={inputId}
                        className="field-input min-h-24 w-full"
                        value={form.data.instructions}
                        maxLength={1500}
                        placeholder={component.instructions}
                        disabled={form.processing}
                        onChange={(event) =>
                            form.setData('instructions', event.target.value)
                        }
                        aria-describedby={inputId + '-help'}
                        aria-invalid={Boolean(form.errors.instructions)}
                    />
                    <p
                        id={inputId + '-help'}
                        className="text-xs text-muted-foreground"
                    >
                        Shown in My Medical Requirements for {schoolYear}. Leave
                        blank to use the default instructions.
                    </p>
                    <InputError
                        message={
                            form.errors.instructions ?? form.errors.school_year
                        }
                    />
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <Button
                        type="submit"
                        size="sm"
                        className="w-fit"
                        disabled={form.processing || !form.isDirty}
                    >
                        {form.processing ? 'Saving…' : 'Save instructions'}
                    </Button>
                    {form.recentlySuccessful && (
                        <p role="status" className="text-sm text-primary">
                            Instructions saved.
                        </p>
                    )}
                </div>
            </form>
        </details>
    );
}

function ReviewItem({
    requirement,
    record,
    studentId,
    schoolYear,
}: {
    requirement: Requirement;
    record: ClearanceRecord | null;
    studentId: number;
    schoolYear: string;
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
                            {submission.editor
                                ? 'Edited by ' + submission.editor + ' · '
                                : 'Submitted '}
                            {dateLabel(submission.submitted_at)}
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
            <RequirementInstructions
                studentId={studentId}
                schoolYear={schoolYear}
                requirement={requirement}
            />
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
                        {record?.id && record.status !== 'cleared' && (
                            <div>
                                <ClearanceSubmissionEditor
                                    key={submission.id}
                                    clearance={record.id}
                                    component={component}
                                    payload={submission.payload}
                                    submission={submission.id}
                                />
                            </div>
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
            {component === 'physical_exam' && record?.exam_data && (
                <ExistingExam exam={record.exam_data} />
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
        <details className="border-t">
            <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-primary sm:px-5">
                Existing clinic examination
            </summary>
            <div className="px-4 pb-4 sm:px-5">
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

function AssessmentForm({
    studentId,
    record,
    verifiedCount,
}: {
    studentId: number;
    record: ClearanceRecord;
    verifiedCount: number;
}) {
    const confirmed = record.status === 'cleared';
    const ready = verifiedCount === clearanceComponents.length;
    const form = useForm({
        school_year: record.school_year,
        outcome:
            confirmed && ready
                ? 'fit_to_enroll'
                : (record.student_follow_up ?? ''),
        notes: record.notes ?? '',
        student_follow_up_note: record.student_follow_up_note ?? '',
    });

    const outcome = form.data.outcome;
    const confirming = outcome === 'fit_to_enroll';
    const clearing =
        !outcome && !confirmed && Boolean(record.student_follow_up);
    const noteField = confirming ? 'notes' : 'student_follow_up_note';
    const canSave = confirming
        ? ready && (!confirmed || form.isDirty)
        : Boolean(outcome || clearing);
    const actionLabel =
        confirming || (!outcome && !clearing)
            ? 'Confirm clearance'
            : 'Save assessment';

    function submit(event: FormEvent) {
        event.preventDefault();
        if (!canSave || form.processing) return;

        form.transform((data) => ({
            school_year: data.school_year,
            editing_confirmation: confirmed,
            ...(confirming
                ? { status: 'cleared', notes: data.notes }
                : {
                      student_follow_up: data.outcome,
                      student_follow_up_note: data.student_follow_up_note,
                  }),
        }));
        form.submit(
            confirming ? update(studentId) : updateFollowUp(studentId),
            { preserveScroll: true },
        );
    }

    return (
        <form onSubmit={submit} className="grid gap-4 border-t pt-4">
            <div className="max-w-xl">
                <Field
                    label="Medical Assessment Status"
                    htmlFor="medical-assessment-status"
                >
                    <select
                        id="medical-assessment-status"
                        className="field-input w-full"
                        value={outcome}
                        disabled={form.processing}
                        onChange={(event) =>
                            form.setData('outcome', event.target.value)
                        }
                    >
                        <option value="" disabled={confirmed}>
                            Choose an assessment
                        </option>
                        <option value="fit_to_enroll" disabled={!ready}>
                            {fitToEnroll}
                        </option>
                        {Object.entries(clearanceFollowUpLabels).map(
                            ([value, label]) => (
                                <option key={value} value={value}>
                                    {label}
                                </option>
                            ),
                        )}
                    </select>
                </Field>
            </div>
            <section
                className="panel grid gap-3 px-4 py-4 sm:px-5"
                aria-labelledby="clearance-confirmation-heading"
            >
                <div className="grid gap-1">
                    <h2
                        id="clearance-confirmation-heading"
                        className="text-sm font-semibold"
                    >
                        Final Clearance Confirmation
                    </h2>
                    <p className="text-sm text-muted-foreground">
                        {verifiedCount} of {clearanceComponents.length}{' '}
                        requirements verified
                    </p>
                    {confirmed && record.reviewed_at && (
                        <p className="text-sm text-muted-foreground">
                            Confirmed {dateLabel(record.reviewed_at)}
                            {record.reviewer && ' by ' + record.reviewer.name}
                        </p>
                    )}
                </div>
                <div className="max-w-xl">
                    <Field
                        label="Note to student (optional)"
                        htmlFor="clearance-confirmation-note"
                    >
                        <textarea
                            id="clearance-confirmation-note"
                            className="field-input min-h-20 w-full"
                            maxLength={confirming ? 3000 : 1500}
                            value={form.data[noteField]}
                            onChange={(event) =>
                                form.setData(noteField, event.target.value)
                            }
                            disabled={form.processing || !outcome}
                        />
                    </Field>
                </div>
                {confirmed && outcome && !confirming && (
                    <p className="text-sm text-muted-foreground">
                        Saving a follow-up assessment changes this school year’s
                        clearance status to Incomplete.
                    </p>
                )}
                <InputError message={Object.values(form.errors)[0]} />
                <Button
                    type="submit"
                    className="w-fit"
                    disabled={form.processing || !canSave}
                >
                    {confirming && <ShieldCheck className="size-4" />}
                    {form.processing ? 'Saving…' : actionLabel}
                </Button>
            </section>
        </form>
    );
}

export default function ClearanceRecordPage({
    student,
    record,
    requirements,
    school_year,
}: {
    student: Student;
    record: ClearanceRecord | null;
    requirements: Requirement[];
    school_year: string;
}) {
    const verifiedCount = requirements.filter(
        (item) =>
            item.status === 'approved' || item.status === 'previously_verified',
    ).length;
    const confirmed = record?.status === 'cleared';
    const profile = studentShow(student.id);
    setLayoutProps({
        breadcrumbs: [
            { title: 'Student records', href: studentsIndex() },
            { title: 'Student profile', href: profile },
            { title: school_year },
        ],
    });

    return (
        <>
            <Head title={'School year ' + school_year + ' · ' + student.name} />
            <div className="clinic-page gap-5">
                <Link
                    href={profile}
                    className="flex w-fit items-center gap-2 text-sm font-medium text-muted-foreground hover:text-primary"
                >
                    <ArrowLeft className="size-4" />
                    Back to student profile
                </Link>
                <header className="panel flex flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-5">
                    <div className="min-w-0">
                        <h1 className="text-xl font-semibold sm:text-2xl">
                            School year {school_year}
                        </h1>
                        <p className="mt-1 text-sm wrap-anywhere text-muted-foreground">
                            {student.name}
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                        {confirmed ? (
                            <Badge variant="secondary">
                                <ShieldCheck className="size-3.5" />
                                Confirmed
                            </Badge>
                        ) : (
                            <StatusBadge status={record?.status ?? 'pending'} />
                        )}
                    </div>
                </header>
                <div className="grid min-w-0 gap-3">
                    {requirements.map((item) => (
                        <ReviewItem
                            key={school_year + item.component}
                            record={record}
                            requirement={item}
                            studentId={student.id}
                            schoolYear={school_year}
                        />
                    ))}
                </div>
                {record && (
                    <AssessmentForm
                        key={[
                            student.id,
                            school_year,
                            record.status,
                            record.student_follow_up,
                            record.updated_at,
                        ].join(':')}
                        studentId={student.id}
                        record={record}
                        verifiedCount={verifiedCount}
                    />
                )}
            </div>
        </>
    );
}
