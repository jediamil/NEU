import { Head, Link, usePage } from '@inertiajs/react';
import {
    ArrowRight,
    CalendarDays,
    Pencil,
    Plus,
    Trash2,
    Users,
} from 'lucide-react';
import { useState } from 'react';
import {
    EmptyState,
    dateLabel,
    Pagination,
    SearchFilters,
    StatusBadge,
    StudentAvatar,
} from '@/components/clinic-ui';
import { StudentDialog } from '@/components/student-dialog';
import {
    StudentDeleteDialog,
    StudentRestoreButton,
} from '@/components/student-management-actions';
import InputError from '@/components/input-error';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { show as clearanceShow } from '@/routes/clearances';
import { index, show } from '@/routes/students';
import type { Paginated, Student } from '@/types/clinic';

function StudentIdentity({
    student,
    index: avatarIndex,
}: {
    student: Student;
    index: number;
}) {
    return (
        <div className="flex min-w-0 items-center gap-3">
            <StudentAvatar
                name={student.name}
                src={student.avatar_url}
                index={avatarIndex}
                className="size-10 rounded-xl text-xs"
            />
            <div className="min-w-0">
                <Link
                    href={show(student.id)}
                    className="rounded-sm text-sm font-semibold text-primary underline decoration-primary/30 underline-offset-4 transition-colors hover:decoration-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                    aria-label={`View ${student.name}'s profile`}
                >
                    {student.name}
                </Link>
                <p className="mt-1.5 text-xs text-muted-foreground">
                    Student no.{' '}
                    <span className="font-mono">{student.student_number}</span>
                </p>
            </div>
        </div>
    );
}

function ReviewClearance({
    student,
    schoolYear,
}: {
    student: Student;
    schoolYear: string;
}) {
    return (
        <Button size="sm" variant="outline" asChild>
            <Link
                href={clearanceShow(student.id, {
                    query: { school_year: schoolYear },
                })}
                aria-label={`Review ${student.name} clearance for ${schoolYear}`}
            >
                Review clearance
                <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
        </Button>
    );
}

function StudentActions({
    student,
    schoolYear,
    onEdit,
    onDelete,
}: {
    student: Student;
    schoolYear: string;
    onEdit: (student: Student) => void;
    onDelete: (student: Student) => void;
}) {
    return student.deleted_at ? (
        <StudentRestoreButton student={student} />
    ) : (
        <div className="flex flex-wrap justify-end gap-2">
            <ReviewClearance student={student} schoolYear={schoolYear} />
            <Button
                size="sm"
                variant="outline"
                onClick={() => onEdit(student)}
                aria-label={`Edit ${student.name}`}
            >
                <Pencil className="size-3.5" /> Edit
            </Button>
            <Button
                size="sm"
                variant="outline"
                className="text-destructive hover:text-destructive"
                onClick={() => onDelete(student)}
                aria-label={`Delete ${student.name}`}
            >
                <Trash2 className="size-3.5" /> Delete
            </Button>
        </div>
    );
}

export default function Students({
    students,
    filters,
    counts,
    directory_counts,
}: {
    students: Paginated<Student>;
    filters: Record<string, string>;
    directory_counts: { active: number; deleted: number };
    counts: {
        all: number;
        pending: number;
        incomplete: number;
        cleared: number;
    };
}) {
    const { errors } = usePage().props;
    const [adding, setAdding] = useState(false);
    const [editing, setEditing] = useState<Student | undefined>();
    const [deleting, setDeleting] = useState<Student | null>(null);
    const deletedView = filters.records === 'deleted';
    function edit(student?: Student) {
        setEditing(student);
        setAdding(true);
    }
    const summary = [
        {
            label: 'Students on record',
            value: counts.all,
            color: 'text-foreground',
        },
        {
            label: 'Cleared for enrollment',
            value: counts.cleared,
            color: 'text-primary',
        },
        {
            label: 'Pending review',
            value: counts.pending,
            color: 'text-amber-700 dark:text-amber-400',
        },
        {
            label: 'Incomplete requirements',
            value: counts.incomplete,
            color: 'text-amber-700 dark:text-amber-400',
        },
    ];
    return (
        <>
            <Head title="Student management" />
            <div className="clinic-page">
                <header className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                            Student management
                        </h1>
                        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                            Add students, view their profiles, edit their
                            details, and manage deleted records.
                        </p>
                    </div>
                    <Button onClick={() => edit()}>
                        <Plus className="size-4" />
                        Add student
                    </Button>
                </header>
                {!deletedView && (
                    <dl
                        className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-4"
                        aria-label={`Clearance summary for school year ${filters.school_year}`}
                    >
                        {summary.map(({ label, value, color }) => (
                            <div
                                key={label}
                                className="bg-card px-5 py-4 sm:px-6"
                            >
                                <dt className="text-xs font-medium text-muted-foreground">
                                    {label}
                                </dt>
                                <dd
                                    className={`mt-2 text-2xl font-semibold tracking-tight tabular-nums ${color}`}
                                >
                                    {value.toLocaleString()}
                                </dd>
                            </div>
                        ))}
                    </dl>
                )}
                <section
                    className="panel"
                    aria-labelledby="student-directory-heading"
                >
                    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
                        <h2
                            id="student-directory-heading"
                            className="text-base font-semibold"
                        >
                            {deletedView
                                ? 'Deleted students'
                                : 'Student directory'}
                        </h2>
                        <span className="inline-flex items-center gap-2 rounded-md border bg-muted/30 px-2.5 py-1.5 text-xs font-medium text-muted-foreground">
                            <CalendarDays
                                className="size-3.5"
                                aria-hidden="true"
                            />
                            School year {filters.school_year}
                        </span>
                    </div>
                    <nav
                        aria-label="Student directory views"
                        className="flex flex-wrap gap-2 border-t px-5 py-3 sm:px-6"
                    >
                        {(['active', 'deleted'] as const).map((records) => (
                            <Button
                                key={records}
                                size="sm"
                                variant={
                                    (filters.records ?? 'active') === records
                                        ? 'default'
                                        : 'outline'
                                }
                                asChild
                            >
                                <Link
                                    href={index({
                                        query: { ...filters, records },
                                    })}
                                    aria-current={
                                        (filters.records ?? 'active') ===
                                        records
                                            ? 'page'
                                            : undefined
                                    }
                                >
                                    {records === 'active'
                                        ? 'Active students'
                                        : 'Deleted students'}{' '}
                                    (
                                    {directory_counts[records].toLocaleString()}
                                    )
                                </Link>
                            </Button>
                        ))}
                    </nav>
                    {(errors.search ||
                        errors.school_year ||
                        errors.status ||
                        errors.records) && (
                        <div className="grid gap-1 px-4 pt-4">
                            <InputError message={errors.search} />
                            <InputError message={errors.school_year} />
                            <InputError message={errors.status} />
                            <InputError message={errors.records} />
                        </div>
                    )}
                    <SearchFilters
                        url={index.url()}
                        filters={filters}
                        searchLabel="Find a student"
                        placeholder="Name, student number, or program"
                        className="items-end border-t bg-muted/20 p-5 sm:px-6"
                    >
                        <input
                            type="hidden"
                            name="records"
                            value={filters.records ?? 'active'}
                        />
                        <div className="grid flex-1 gap-2 sm:flex-none">
                            <Label htmlFor="records-school-year">
                                School year
                            </Label>
                            <Input
                                id="records-school-year"
                                key={filters.school_year}
                                name="school_year"
                                aria-label="School year"
                                aria-invalid={!!errors.school_year}
                                defaultValue={filters.school_year}
                                pattern="[0-9]{4}-[0-9]{4}"
                                maxLength={9}
                                className="h-10 w-36"
                                required
                            />
                        </div>
                        <div className="grid flex-1 gap-2 sm:flex-none">
                            <Label htmlFor="records-clearance-status">
                                Clearance status
                            </Label>
                            <select
                                id="records-clearance-status"
                                key={filters.status ?? ''}
                                name="status"
                                defaultValue={filters.status ?? ''}
                                aria-label="Clearance status"
                                className="field-input w-full sm:w-auto"
                            >
                                <option value="">All clearance statuses</option>
                                <option value="pending">Pending review</option>
                                <option value="incomplete">Incomplete</option>
                                <option value="cleared">Cleared</option>
                            </select>
                        </div>
                    </SearchFilters>
                    {students.data.length ? (
                        <>
                            <div className="hidden overflow-x-auto md:block">
                                <table className="clinic-table">
                                    <thead>
                                        <tr>
                                            <th scope="col">Student</th>
                                            <th scope="col">
                                                Academic details
                                            </th>
                                            <th scope="col">
                                                Medical clearance
                                            </th>
                                            <th scope="col">Last reviewed</th>
                                            <th
                                                scope="col"
                                                className="text-right"
                                            >
                                                Actions
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {students.data.map((student, i) => (
                                            <tr key={student.id}>
                                                <td>
                                                    <StudentIdentity
                                                        student={student}
                                                        index={i}
                                                    />
                                                </td>
                                                <td className="max-w-72">
                                                    <p className="text-sm">
                                                        {student.program}
                                                    </p>
                                                    <p className="mt-1.5 text-xs text-muted-foreground">
                                                        Year{' '}
                                                        {student.year_level}
                                                    </p>
                                                </td>
                                                <td>
                                                    <StatusBadge
                                                        status={
                                                            student.clearance
                                                                ?.status ??
                                                            'pending'
                                                        }
                                                    />
                                                </td>
                                                <td className="text-xs whitespace-nowrap text-muted-foreground">
                                                    {student.clearance
                                                        ?.reviewed_at
                                                        ? dateLabel(
                                                              student.clearance
                                                                  .reviewed_at,
                                                          )
                                                        : 'Not yet reviewed'}
                                                </td>
                                                <td className="text-right">
                                                    <StudentActions
                                                        student={student}
                                                        schoolYear={
                                                            filters.school_year
                                                        }
                                                        onEdit={edit}
                                                        onDelete={setDeleting}
                                                    />
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            <div className="divide-y md:hidden">
                                {students.data.map((student, i) => (
                                    <article
                                        key={student.id}
                                        className="grid gap-4 p-5"
                                    >
                                        <StudentIdentity
                                            student={student}
                                            index={i}
                                        />
                                        <div className="border-l-2 border-primary/15 pl-3">
                                            <p className="text-sm">
                                                {student.program}
                                            </p>
                                            <p className="mt-1 text-xs text-muted-foreground">
                                                Year {student.year_level}
                                            </p>
                                        </div>
                                        <div className="flex flex-wrap items-end justify-between gap-3">
                                            <div>
                                                <p className="mb-1.5 text-xs text-muted-foreground">
                                                    Medical clearance
                                                </p>
                                                <StatusBadge
                                                    status={
                                                        student.clearance
                                                            ?.status ??
                                                        'pending'
                                                    }
                                                />
                                            </div>
                                            <StudentActions
                                                student={student}
                                                schoolYear={filters.school_year}
                                                onEdit={edit}
                                                onDelete={setDeleting}
                                            />
                                        </div>
                                    </article>
                                ))}
                            </div>
                        </>
                    ) : (
                        <EmptyState
                            icon={Users}
                            title={
                                deletedView
                                    ? 'No deleted students found'
                                    : 'No students found'
                            }
                            description={
                                deletedView
                                    ? 'Deleted student records appear here. Adjust your filters to find a record to restore.'
                                    : 'Adjust your search, school year, or clearance status, or add a student record to get started.'
                            }
                        />
                    )}
                    <Pagination data={students} />
                </section>
            </div>
            {adding && (
                <StudentDialog
                    key={editing?.id ?? 'new'}
                    student={editing}
                    onClose={() => setAdding(false)}
                />
            )}
            {deleting && (
                <StudentDeleteDialog
                    student={deleting}
                    onClose={() => setDeleting(null)}
                />
            )}
        </>
    );
}
Students.layout = {
    breadcrumbs: [{ title: 'Student management', href: index() }],
};
