import { Pencil } from 'lucide-react';
import type { ReactNode } from 'react';
import { StudentAvatar } from '@/components/clinic-ui';
import { Button } from '@/components/ui/button';
import type { Student } from '@/types/clinic';

export function StudentRecordHeading({
    student,
    onEdit,
    actions,
}: {
    student: Pick<Student, 'name' | 'student_number' | 'avatar_url'>;
    onEdit?: () => void;
    actions?: ReactNode;
}) {
    return (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b bg-primary/3 px-5 py-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
                <StudentAvatar
                    name={student.name}
                    src={student.avatar_url}
                    className="size-11 rounded-xl bg-primary/10 text-sm text-primary"
                />
                <div className="min-w-0">
                    <h1
                        id="student-profile-heading"
                        className="text-xl leading-tight font-semibold tracking-tight wrap-anywhere sm:text-2xl"
                    >
                        {student.name}
                    </h1>
                    <p className="mt-1 text-xs wrap-anywhere text-muted-foreground">
                        Student no.{' '}
                        <span className="font-mono">
                            {student.student_number}
                        </span>
                    </p>
                </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                {onEdit && (
                    <Button size="sm" variant="outline" onClick={onEdit}>
                        <Pencil className="size-4" />
                        Edit student
                    </Button>
                )}
                {actions}
            </div>
        </header>
    );
}
