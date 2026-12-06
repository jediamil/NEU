import { Form, Link } from '@inertiajs/react';
import {
    ArrowRight,
    CalendarDays,
    ClipboardCheck,
    LoaderCircle,
    Plus,
} from 'lucide-react';
import {
    dateLabel,
    EmptyState,
    Field,
    StatusBadge,
} from '@/components/clinic-ui';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { show } from '@/routes/clearances';
import { store } from '@/routes/students/school-years';
import type { ClearanceRecord } from '@/types/clinic';

function AddSchoolYear({
    studentId,
    activeSchoolYear,
}: {
    studentId: number;
    activeSchoolYear: string;
}) {
    return (
        <Dialog>
            <DialogTrigger asChild>
                <Button size="sm" variant="outline">
                    <Plus className="size-4" />
                    Add school year
                </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Add school year</DialogTitle>
                    <DialogDescription>
                        Open a year for the student to submit their records.
                    </DialogDescription>
                </DialogHeader>
                <Form action={store(studentId)} className="grid gap-4">
                    {({ errors, processing }) => (
                        <>
                            <Field
                                label="School year"
                                htmlFor="new-school-year"
                                error={errors.school_year}
                            >
                                <Input
                                    id="new-school-year"
                                    name="school_year"
                                    placeholder={activeSchoolYear}
                                    maxLength={9}
                                    pattern="[0-9]{4}-[0-9]{4}"
                                    required
                                    aria-invalid={!!errors.school_year}
                                />
                            </Field>
                            <DialogFooter>
                                <DialogClose asChild>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        disabled={processing}
                                    >
                                        Cancel
                                    </Button>
                                </DialogClose>
                                <Button disabled={processing}>
                                    {processing && (
                                        <LoaderCircle className="size-4 animate-spin" />
                                    )}
                                    Open school year
                                </Button>
                            </DialogFooter>
                        </>
                    )}
                </Form>
            </DialogContent>
        </Dialog>
    );
}

export function ClearanceHistory({
    studentId,
    activeSchoolYear,
    records,
}: {
    studentId: number;
    activeSchoolYear: string;
    records: ClearanceRecord[];
}) {
    return (
        <section
            className="panel min-w-0"
            aria-labelledby="medical-history-heading"
        >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b px-5 py-4 sm:px-6">
                <div>
                    <h2
                        id="medical-history-heading"
                        className="text-base font-semibold"
                    >
                        Medical records by school year
                    </h2>
                    <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
                        View submissions and clearance reviews for each school
                        year.
                    </p>
                </div>
                <AddSchoolYear
                    studentId={studentId}
                    activeSchoolYear={activeSchoolYear}
                />
            </div>
            {records.length ? (
                <div className="divide-y">
                    {records.map((record) => (
                        <Link
                            key={record.id}
                            href={show(studentId, {
                                query: { school_year: record.school_year },
                            })}
                            className="group flex flex-wrap items-center justify-between gap-4 px-5 py-5 transition-colors hover:bg-primary/4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-6"
                            aria-label={`View medical record for school year ${record.school_year}`}
                        >
                            <div className="flex items-center gap-3">
                                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border bg-muted/30 text-muted-foreground transition-colors group-hover:border-primary/15 group-hover:bg-primary/5 group-hover:text-primary">
                                    <CalendarDays
                                        className="size-5"
                                        aria-hidden="true"
                                    />
                                </span>
                                <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <h3 className="font-semibold text-primary">
                                            {record.school_year}
                                        </h3>
                                        {record.school_year ===
                                            activeSchoolYear && (
                                            <span className="rounded border border-primary/15 bg-primary/5 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                                                Current year
                                            </span>
                                        )}
                                    </div>
                                    <p className="mt-1.5 text-xs text-muted-foreground">
                                        {record.reviewed_at
                                            ? `Last reviewed ${dateLabel(record.reviewed_at)}`
                                            : 'Not yet reviewed'}
                                    </p>
                                </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-4">
                                <StatusBadge status={record.status} />
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                                    View record{' '}
                                    <ArrowRight
                                        className="size-3.5 transition-transform group-hover:translate-x-0.5"
                                        aria-hidden="true"
                                    />
                                </span>
                            </div>
                        </Link>
                    ))}
                </div>
            ) : (
                <EmptyState
                    icon={ClipboardCheck}
                    title="No school-year records yet"
                    description="Add a school year to start this student’s history."
                />
            )}
        </section>
    );
}
