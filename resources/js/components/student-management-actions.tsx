import { useForm } from '@inertiajs/react';
import { LoaderCircle, RotateCcw, Trash2 } from 'lucide-react';
import type { FormEvent } from 'react';
import { Field } from '@/components/clinic-ui';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { destroy, restore } from '@/routes/students';
import type { Student } from '@/types/clinic';

export function StudentDeleteDialog({
    student,
    onClose,
}: {
    student: Student;
    onClose: () => void;
}) {
    const form = useForm({ student_number: '' });
    function submit(event: FormEvent) {
        event.preventDefault();
        form.delete(destroy.url(student.id), {
            preserveScroll: true,
            onSuccess: onClose,
        });
    }
    return (
        <Dialog
            open
            onOpenChange={(open) => {
                if (!open && !form.processing) onClose();
            }}
        >
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Delete student?</DialogTitle>
                    <DialogDescription>
                        {student.name} will move to Deleted students and lose
                        access to the student app. Appointment and medical
                        history will be kept. You can restore this student
                        later.
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={submit} className="mt-2 space-y-5">
                    <p className="rounded-lg border bg-muted/30 p-3 text-sm">
                        Confirm student number:{' '}
                        <strong className="font-mono">
                            {student.student_number}
                        </strong>
                    </p>
                    <Field
                        label="Type the student number to confirm"
                        htmlFor="delete-student-number"
                        error={form.errors.student_number}
                    >
                        <Input
                            id="delete-student-number"
                            value={form.data.student_number}
                            onChange={(event) =>
                                form.setData(
                                    'student_number',
                                    event.target.value,
                                )
                            }
                            autoComplete="off"
                            disabled={form.processing}
                            required
                        />
                    </Field>
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={onClose}
                            disabled={form.processing}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            variant="destructive"
                            disabled={
                                form.processing ||
                                form.data.student_number !==
                                    student.student_number
                            }
                        >
                            {form.processing ? (
                                <LoaderCircle className="size-4 animate-spin" />
                            ) : (
                                <Trash2 className="size-4" />
                            )}
                            {form.processing ? 'Deleting…' : 'Delete student'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

export function StudentRestoreButton({ student }: { student: Student }) {
    const form = useForm({});
    return (
        <Button
            size="sm"
            variant="outline"
            disabled={form.processing}
            onClick={() =>
                form.patch(restore.url(student.id), { preserveScroll: true })
            }
            aria-label={`Restore ${student.name}`}
        >
            {form.processing ? (
                <LoaderCircle className="size-4 animate-spin" />
            ) : (
                <RotateCcw className="size-4" />
            )}
            {form.processing ? 'Restoring…' : 'Restore student'}
        </Button>
    );
}
