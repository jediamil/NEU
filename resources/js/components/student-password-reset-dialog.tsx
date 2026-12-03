import { Form } from '@inertiajs/react';
import { KeyRound } from 'lucide-react';
import { useState } from 'react';
import { Field } from '@/components/clinic-ui';
import InputError from '@/components/input-error';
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
import { reset } from '@/routes/students/password';
import type { Student } from '@/types/clinic';

export function StudentPasswordResetDialog({
    student,
}: {
    student: Pick<Student, 'id' | 'name' | 'student_number'>;
}) {
    const [open, setOpen] = useState(false);

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button variant="outline">
                    <KeyRound className="size-4" />
                    Reset password
                </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Reset student password</DialogTitle>
                    <DialogDescription>
                        Set a new mobile sign-in password for {student.name} (
                        {student.student_number}). Use 8–128 characters.
                    </DialogDescription>
                </DialogHeader>
                <Form
                    {...reset.form(student.id)}
                    className="grid gap-4"
                    options={{ preserveScroll: true }}
                    resetOnSuccess
                    disableWhileProcessing
                    onSuccess={() => setOpen(false)}
                >
                    {({ errors, processing }) => (
                        <>
                            <Field
                                label="New password"
                                htmlFor="student-new-password"
                                error={errors.password}
                            >
                                <Input
                                    id="student-new-password"
                                    name="password"
                                    type="password"
                                    autoComplete="new-password"
                                    minLength={8}
                                    maxLength={128}
                                    aria-invalid={!!errors.password}
                                    required
                                />
                            </Field>
                            <Field
                                label="Confirm new password"
                                htmlFor="student-password-confirmation"
                            >
                                <Input
                                    id="student-password-confirmation"
                                    name="password_confirmation"
                                    type="password"
                                    autoComplete="new-password"
                                    minLength={8}
                                    maxLength={128}
                                    required
                                />
                            </Field>
                            <InputError message={errors.account} role="alert" />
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
                                <Button type="submit" disabled={processing}>
                                    {processing
                                        ? 'Resetting…'
                                        : 'Reset password'}
                                </Button>
                            </DialogFooter>
                        </>
                    )}
                </Form>
            </DialogContent>
        </Dialog>
    );
}
