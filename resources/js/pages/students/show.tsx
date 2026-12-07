import { Head, Link } from '@inertiajs/react';
import { ArrowLeft, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ClearanceHistory } from '@/components/clearance-history';
import { StudentDialog } from '@/components/student-dialog';
import {
    StudentDeleteDialog,
    StudentRestoreButton,
} from '@/components/student-management-actions';
import { StudentPasswordResetDialog } from '@/components/student-password-reset-dialog';
import { StudentRecordHeading } from '@/components/student-record-heading';
import { Button } from '@/components/ui/button';
import { index } from '@/routes/students';
import type { ClearanceRecord, Student } from '@/types/clinic';

export default function StudentProfile({
    student,
    clearance_history,
    active_school_year,
    mobile_account_linked,
    password_reset_available,
}: {
    student: Student;
    clearance_history: ClearanceRecord[];
    active_school_year: string;
    mobile_account_linked: boolean;
    password_reset_available: boolean;
}) {
    const [editing, setEditing] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const canResetPassword = mobile_account_linked && password_reset_available;
    const details = [
        { label: 'Program', value: student.program },
        { label: 'College', value: student.college },
        { label: 'Year level', value: `Year ${student.year_level}` },
        { label: 'Section', value: student.section },
        { label: 'Email address', value: student.email, wide: true },
        { label: 'Contact number', value: student.phone },
        {
            label: 'Age',
            value: student.age != null ? `${student.age} years old` : null,
        },
    ];

    return (
        <>
            <Head title={student.name} />
            <div className="clinic-page">
                <Link
                    href={index()}
                    className="flex w-fit items-center gap-2 rounded-sm text-sm font-medium text-muted-foreground transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                >
                    <ArrowLeft className="size-4" />
                    Back to student management
                </Link>
                {student.deleted_at && (
                    <div
                        role="status"
                        className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 text-sm"
                    >
                        This student is deleted and mobile access is disabled.
                        Restore the student to manage their profile and
                        preserved medical records.
                    </div>
                )}
                <section
                    className="panel @container"
                    aria-labelledby="student-profile-heading"
                >
                    <StudentRecordHeading
                        student={student}
                        onEdit={
                            student.deleted_at
                                ? undefined
                                : () => setEditing(true)
                        }
                        actions={
                            student.deleted_at ? (
                                <StudentRestoreButton student={student} />
                            ) : (
                                <>
                                    {canResetPassword && (
                                        <StudentPasswordResetDialog
                                            student={student}
                                        />
                                    )}
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        className="text-destructive hover:text-destructive"
                                        onClick={() => setDeleting(true)}
                                    >
                                        <Trash2 className="size-4" />
                                        Delete student
                                    </Button>
                                </>
                            )
                        }
                    />
                    <div className="px-5 py-4 sm:px-6">
                        <h2 className="mb-3 text-sm font-semibold">
                            Student information
                        </h2>
                        <dl className="grid grid-cols-2 gap-x-5 gap-y-3 @2xl:grid-cols-[1.25fr_1.25fr_0.75fr_0.75fr]">
                            {details.map(({ label, value, wide }) => (
                                <div
                                    key={label}
                                    className={
                                        wide ? 'col-span-2 min-w-0' : 'min-w-0'
                                    }
                                >
                                    <dt className="text-xs text-muted-foreground">
                                        {label}
                                    </dt>
                                    <dd className="mt-1 text-sm font-medium wrap-anywhere">
                                        {value || 'Not provided'}
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    </div>
                    {!student.deleted_at &&
                        mobile_account_linked &&
                        !password_reset_available && (
                            <p className="border-t px-5 py-2.5 text-xs text-muted-foreground sm:px-6">
                                Password reset is currently unavailable for this
                                account.
                            </p>
                        )}
                </section>
                {!student.deleted_at && (
                    <ClearanceHistory
                        studentId={student.id}
                        activeSchoolYear={active_school_year}
                        records={clearance_history}
                    />
                )}
            </div>
            {editing && (
                <StudentDialog
                    student={student}
                    onClose={() => setEditing(false)}
                />
            )}
            {deleting && (
                <StudentDeleteDialog
                    student={student}
                    onClose={() => setDeleting(false)}
                />
            )}
        </>
    );
}

StudentProfile.layout = {
    breadcrumbs: [
        { title: 'Student management', href: index() },
        { title: 'Student profile' },
    ],
};
