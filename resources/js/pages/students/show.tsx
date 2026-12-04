import { Head, Link } from '@inertiajs/react';
import { ArrowLeft } from 'lucide-react';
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
    const studentDetails = [
        ['Name', student.name],
        ['Age', student.age],
        ['Year level', student.year_level],
        ['Course', student.program],
        ['College', student.college],
        ['Email', student.email],
        ['Contact number', student.phone],
    ] as const;

    return (
        <>
            <Head title={student.name} />
            <div className="clinic-page gap-5">
                <Link
                    href={index()}
                    className="flex w-fit items-center gap-2 text-sm font-medium text-muted-foreground hover:text-primary"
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
                >
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-4 border-t bg-muted/25 px-4 py-4 sm:px-5 @xl:grid-cols-3 @4xl:grid-cols-4">
                        {studentDetails.map(([label, value]) => (
                            <div key={label} className="min-w-0">
                                <dt className="text-xs font-medium text-muted-foreground">
                                    {label}
                                </dt>
                                <dd className="mt-1 text-sm wrap-anywhere">
                                    {value || 'Not provided'}
                                </dd>
                            </div>
                        ))}
                    </dl>
                    {mobile_account_linked && !password_reset_available && (
                        <p className="border-t px-4 py-3 text-xs text-muted-foreground sm:px-5">
                            Password resets require Neon Auth configuration.
                        </p>
                    )}
                </StudentRecordHeading>
                <ClearanceHistory
                    studentId={student.id}
                    activeSchoolYear={active_school_year}
                    records={clearance_history}
                />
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
