import { Link } from '@inertiajs/react';
import { ArrowRight, CalendarDays } from 'lucide-react';
import { dateLabel, StatusBadge } from '@/components/clinic-ui';
import { show } from '@/routes/clearances';
import type { ClearanceRecord } from '@/types/clinic';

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
            <div className="border-b px-5 py-3 sm:px-6">
                <h2
                    id="medical-history-heading"
                    className="text-base font-semibold"
                >
                    Medical records by school year
                </h2>
            </div>
            {records.length ? (
                <div className="divide-y">
                    {records.map((record) => (
                        <Link
                            key={record.id}
                            href={show(studentId, {
                                query: { school_year: record.school_year },
                            })}
                            className="group flex flex-wrap items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-primary/4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-6"
                            aria-label={`View medical record for school year ${record.school_year}`}
                        >
                            <div className="flex items-center gap-3">
                                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-muted/30 text-muted-foreground transition-colors group-hover:border-primary/15 group-hover:bg-primary/5 group-hover:text-primary">
                                    <CalendarDays
                                        className="size-4"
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
                <p className="px-5 py-4 text-sm text-muted-foreground sm:px-6">
                    No school-year records yet.
                </p>
            )}
        </section>
    );
}
