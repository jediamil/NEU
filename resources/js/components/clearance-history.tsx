import { Form } from '@inertiajs/react';
import { ArrowUpRight, ClipboardCheck, LoaderCircle, Plus } from 'lucide-react';
import {
    dateLabel,
    EmptyState,
    Field,
    SectionHeading,
    StatusBadge,
} from '@/components/clinic-ui';
import TextLink from '@/components/text-link';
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
                    Add School Year
                </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Add School Year</DialogTitle>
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
        <section className="panel min-w-0">
            <SectionHeading title="School Year History">
                <AddSchoolYear
                    studentId={studentId}
                    activeSchoolYear={activeSchoolYear}
                />
            </SectionHeading>
            {records.length ? (
                <div className="@container overflow-x-auto">
                    <table className="clinic-table">
                        <thead>
                            <tr>
                                <th scope="col" className="@lg:w-1/2">
                                    School year
                                </th>
                                <th
                                    scope="col"
                                    className="hidden @lg:table-cell"
                                >
                                    Last reviewed
                                </th>
                                <th
                                    scope="col"
                                    className="w-px text-right @lg:w-36 @lg:text-left"
                                >
                                    Status
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {records.map((record) => {
                                const reviewed = record.reviewed_at
                                    ? dateLabel(record.reviewed_at)
                                    : null;

                                return (
                                    <tr key={record.id}>
                                        <td>
                                            <TextLink
                                                href={show(studentId, {
                                                    query: {
                                                        school_year:
                                                            record.school_year,
                                                    },
                                                })}
                                                className="inline-flex items-center gap-1.5 font-semibold text-primary"
                                                aria-label={`Open ${record.school_year} medical record`}
                                            >
                                                {record.school_year}
                                                <ArrowUpRight
                                                    className="size-3.5 shrink-0"
                                                    aria-hidden="true"
                                                />
                                            </TextLink>
                                            <p className="mt-2 text-xs text-muted-foreground @lg:hidden">
                                                {reviewed
                                                    ? `Reviewed ${reviewed}`
                                                    : 'Not yet reviewed'}
                                            </p>
                                        </td>
                                        <td className="hidden text-sm @lg:table-cell">
                                            {reviewed ?? 'Not yet reviewed'}
                                        </td>
                                        <td className="text-right align-top @lg:text-left @lg:align-middle">
                                            <StatusBadge
                                                status={record.status}
                                            />
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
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
