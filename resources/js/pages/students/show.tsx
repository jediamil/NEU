import { Head, Link } from '@inertiajs/react';
import { ArrowLeft, GraduationCap, Mail, UserRound } from 'lucide-react';
import { useState } from 'react';
import { ClearanceHistory } from '@/components/clearance-history';
import { StudentDialog } from '@/components/student-dialog';
import { StudentPasswordResetDialog } from '@/components/student-password-reset-dialog';
import { StudentRecordHeading } from '@/components/student-record-heading';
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
    const canResetPassword = mobile_account_linked && password_reset_available;
    const detailGroups = [
        {
            title: 'Personal information',
            icon: UserRound,
            details: [
                ['Full name', student.name],
                [
                    'Age',
                    student.age != null ? `${student.age} years old` : null,
                ],
            ],
        },
        {
            title: 'Academic information',
            icon: GraduationCap,
            details: [
                ['College', student.college],
                ['Program', student.program],
                ['Year level', `Year ${student.year_level}`],
                ['Section', student.section],
            ],
        },
        {
            title: 'Contact information',
            icon: Mail,
            details: [
                ['Email address', student.email],
                ['Contact number', student.phone],
            ],
        },
    ] as const;

    return (
        <>
            <Head title={student.name} />
            <div className="clinic-page gap-5">
                <Link
                    href={index()}
                    className="flex w-fit items-center gap-2 rounded-sm text-sm font-medium text-muted-foreground transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                >
                    <ArrowLeft className="size-4" />
                    Back to student records
                </Link>
                <StudentRecordHeading
                    student={student}
                    onEdit={() => setEditing(true)}
                    actions={
                        canResetPassword && (
                            <StudentPasswordResetDialog student={student} />
                        )
                    }
                />
                <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
                    <section
                        className="panel"
                        aria-labelledby="student-information-heading"
                    >
                        <div className="border-b px-5 py-4 sm:px-6">
                            <h2
                                id="student-information-heading"
                                className="text-base font-semibold"
                            >
                                Student information
                            </h2>
                            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                                Personal, academic, and contact details.
                            </p>
                        </div>
                        <div className="divide-y px-5 sm:px-6">
                            {detailGroups.map(
                                ({ title, icon: Icon, details }) => (
                                    <div key={title} className="py-5">
                                        <h3 className="mb-4 flex items-center gap-2 text-xs font-semibold text-primary">
                                            <Icon
                                                className="size-4"
                                                aria-hidden="true"
                                            />
                                            {title}
                                        </h3>
                                        <dl className="grid grid-cols-2 gap-x-5 gap-y-4">
                                            {details.map(([label, value]) => (
                                                <div
                                                    key={label}
                                                    className={
                                                        label === 'College' ||
                                                        label === 'Program' ||
                                                        label ===
                                                            'Email address'
                                                            ? 'col-span-2 min-w-0'
                                                            : 'min-w-0'
                                                    }
                                                >
                                                    <dt className="text-xs text-muted-foreground">
                                                        {label}
                                                    </dt>
                                                    <dd className="mt-1.5 text-sm font-medium wrap-anywhere">
                                                        {value ||
                                                            'Not provided'}
                                                    </dd>
                                                </div>
                                            ))}
                                        </dl>
                                    </div>
                                ),
                            )}
                        </div>
                        {mobile_account_linked && !password_reset_available && (
                            <p className="border-t bg-muted/20 px-5 py-4 text-xs leading-relaxed text-muted-foreground sm:px-6">
                                Password reset is currently unavailable for this
                                account.
                            </p>
                        )}
                    </section>
                    <ClearanceHistory
                        studentId={student.id}
                        activeSchoolYear={active_school_year}
                        records={clearance_history}
                    />
                </div>
            </div>
            {editing && (
                <StudentDialog
                    student={student}
                    onClose={() => setEditing(false)}
                />
            )}
        </>
    );
}

StudentProfile.layout = {
    breadcrumbs: [
        { title: 'Student records', href: index() },
        { title: 'Student profile' },
    ],
};
