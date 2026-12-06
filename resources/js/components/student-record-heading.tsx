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
    student: Pick<
        Student,
        'name' | 'student_number' | 'program' | 'year_level'
    >;
    onEdit: () => void;
    actions?: ReactNode;
}) {
    return (
        <section
            className="panel relative"
            aria-labelledby="student-profile-heading"
        >
            <div
                className="absolute inset-y-0 left-0 w-1 bg-primary"
                aria-hidden="true"
            />
            <div className="flex flex-wrap items-center justify-between gap-5 bg-primary/3 px-6 py-6 sm:px-8 sm:py-7">
                <div className="flex min-w-0 flex-[1_1_18rem] items-center gap-4">
                    <StudentAvatar
                        name={student.name}
                        className="size-14 rounded-2xl border border-primary/10 bg-primary/10 text-lg text-primary sm:size-16"
                    />
                    <div className="min-w-0">
                        <p className="mb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                            Student profile
                        </p>
                        <h1
                            id="student-profile-heading"
                            className="text-xl leading-tight font-semibold tracking-tight wrap-anywhere sm:text-3xl"
                        >
                            {student.name}
                        </h1>
                        <p className="mt-2 text-sm wrap-anywhere text-muted-foreground">
                            Student no.{' '}
                            <span className="font-mono">
                                {student.student_number}
                            </span>
                        </p>
                        <p className="mt-1.5 text-sm wrap-anywhere text-muted-foreground">
                            {student.program}{' '}
                            <span
                                className="px-1 text-border"
                                aria-hidden="true"
                            >
                                /
                            </span>{' '}
                            Year {student.year_level}
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button variant="outline" onClick={onEdit}>
                        <Pencil className="size-4" />
                        Edit student
                    </Button>
                    {actions}
                </div>
            </div>
        </section>
    );
}
