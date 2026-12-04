import { useForm } from '@inertiajs/react';
import { Pencil } from 'lucide-react';
import { useId, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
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
import { revise } from '@/routes/clearances/submissions';
import {
    emptyMedicalHistory,
    examFields,
    familyConditions,
    historyConditions,
    medicationFields,
    noCondition,
    relatives,
    reportFamilyHistory,
    supplementFields,
} from '../../../mobile/src/clearance';
import type {
    Answers,
    ClearanceComponent,
    ClearanceField,
    MedicalHistory,
} from '../../../mobile/src/clearance';
import {
    historyFields,
    historySections,
    visibleField,
} from '../../../mobile/src/medical-history';

function AnswerFields({
    fields,
    values,
    onChange,
}: {
    fields: readonly ClearanceField[];
    values: Answers;
    onChange: (values: Answers) => void;
}) {
    const id = useId();
    return (
        <div className="grid gap-3 sm:grid-cols-2">
            {fields
                .filter((field) => visibleField(field, values))
                .map((field) => {
                    const fieldId = id + '-' + field.name;
                    const numeric =
                        field.input === 'decimal' || field.input === 'integer';
                    const props = {
                        id: fieldId,
                        required: field.required,
                        value: values[field.name] ?? '',
                        onChange: (
                            event: ChangeEvent<
                                | HTMLInputElement
                                | HTMLSelectElement
                                | HTMLTextAreaElement
                            >,
                        ) =>
                            onChange({
                                ...values,
                                [field.name]: event.target.value,
                            }),
                    };
                    return (
                        <Field
                            key={field.name}
                            label={field.label}
                            htmlFor={fieldId}
                        >
                            {field.choices ? (
                                <select
                                    {...props}
                                    className="field-input w-full"
                                >
                                    <option value="">Select an option</option>
                                    {field.choices.map((choice) => (
                                        <option key={choice} value={choice}>
                                            {choice}
                                        </option>
                                    ))}
                                </select>
                            ) : field.input === 'multiline' ? (
                                <textarea
                                    {...props}
                                    className="field-input min-h-20 w-full"
                                    maxLength={field.maxLength ?? 200}
                                />
                            ) : (
                                <Input
                                    {...props}
                                    type={
                                        numeric
                                            ? 'number'
                                            : field.input === 'date'
                                              ? 'date'
                                              : 'text'
                                    }
                                    min={numeric ? (field.min ?? 0) : undefined}
                                    max={numeric ? field.max : undefined}
                                    maxLength={
                                        numeric
                                            ? undefined
                                            : (field.maxLength ?? 200)
                                    }
                                    step={
                                        numeric
                                            ? field.input === 'integer'
                                                ? 1
                                                : 0.01
                                            : undefined
                                    }
                                />
                            )}
                        </Field>
                    );
                })}
        </div>
    );
}

function ChoiceChecks({
    choices,
    values,
    onChange,
}: {
    choices: readonly string[];
    values: string[];
    onChange: (values: string[]) => void;
}) {
    return (
        <div className="grid gap-2 sm:grid-cols-2">
            {choices.map((choice) => (
                <label key={choice} className="flex items-center gap-2 text-sm">
                    <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={values.includes(choice)}
                        onChange={(event) =>
                            onChange(
                                event.target.checked
                                    ? [...values, choice]
                                    : values.filter((item) => item !== choice),
                            )
                        }
                    />
                    {choice}
                </label>
            ))}
        </div>
    );
}

function RepeatableAnswers({
    title,
    entries,
    fields,
    onChange,
}: {
    title: string;
    entries: Answers[];
    fields: readonly ClearanceField[];
    onChange: (entries: Answers[]) => void;
}) {
    return (
        <fieldset className="grid gap-3">
            <legend className="mb-2 text-sm font-semibold">{title}</legend>
            {entries.map((values, index) => (
                <div key={index} className="grid gap-2 rounded-lg border p-3">
                    <AnswerFields
                        fields={fields}
                        values={values}
                        onChange={(next) =>
                            onChange(
                                entries.map((entry, position) =>
                                    position === index ? next : entry,
                                ),
                            )
                        }
                    />
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="w-fit"
                        onClick={() =>
                            onChange(
                                entries.filter(
                                    (_, position) => position !== index,
                                ),
                            )
                        }
                    >
                        Remove entry
                    </Button>
                </div>
            ))}
            <Button
                type="button"
                size="sm"
                variant="outline"
                className="w-fit"
                disabled={entries.length >= 20}
                onClick={() => onChange([...entries, {}])}
            >
                Add entry
            </Button>
        </fieldset>
    );
}

function HistoryEditor({
    history,
    onChange,
}: {
    history: MedicalHistory;
    onChange: (history: MedicalHistory) => void;
}) {
    return (
        <div className="grid gap-5">
            {historySections
                .filter(({ key }) => key !== 'medications')
                .map(({ key, title }) => (
                    <fieldset key={key} className="grid gap-3 border-b pb-4">
                        <legend className="mb-2 text-sm font-semibold">
                            {title === 'Your health'
                                ? 'Diagnosed conditions and history'
                                : title}
                        </legend>
                        {key === 'health' && (
                            <ChoiceChecks
                                choices={historyConditions}
                                values={history.conditions}
                                onChange={(conditions) => {
                                    const selected = conditions.at(-1);
                                    onChange({
                                        ...history,
                                        conditions:
                                            selected === noCondition
                                                ? [noCondition]
                                                : conditions.filter(
                                                      (item) =>
                                                          item !== noCondition,
                                                  ),
                                    });
                                }}
                            />
                        )}
                        <AnswerFields
                            fields={historyFields(key, history)}
                            values={history.answers}
                            onChange={(answers) =>
                                onChange({ ...history, answers })
                            }
                        />
                        {key === 'family' &&
                            history.answers.family_history ===
                                reportFamilyHistory && (
                                <div className="grid gap-2 sm:grid-cols-2">
                                    {familyConditions.map((condition) => (
                                        <fieldset
                                            key={condition}
                                            className="rounded-lg border px-3 pb-3"
                                        >
                                            <legend className="px-1 text-xs font-medium">
                                                {condition}
                                            </legend>
                                            <ChoiceChecks
                                                choices={relatives}
                                                values={
                                                    history.family[condition] ??
                                                    []
                                                }
                                                onChange={(selected) =>
                                                    onChange({
                                                        ...history,
                                                        family: {
                                                            ...history.family,
                                                            [condition]:
                                                                selected,
                                                        },
                                                    })
                                                }
                                            />
                                        </fieldset>
                                    ))}
                                </div>
                            )}
                    </fieldset>
                ))}
            <RepeatableAnswers
                title="Medications"
                entries={history.medications}
                fields={medicationFields}
                onChange={(medications) =>
                    onChange({ ...history, medications })
                }
            />
            <RepeatableAnswers
                title="Over-the-counter products and supplements"
                entries={history.supplements}
                fields={supplementFields}
                onChange={(supplements) =>
                    onChange({ ...history, supplements })
                }
            />
        </div>
    );
}

function activeAnswers(history: MedicalHistory): MedicalHistory {
    const answers = Object.fromEntries(
        historySections.flatMap(({ key }) =>
            historyFields(key, history)
                .filter(
                    (field) =>
                        visibleField(field, history.answers) &&
                        history.answers[field.name],
                )
                .map(({ name }) => [name, history.answers[name]]),
        ),
    );
    const family =
        history.answers.family_history === reportFamilyHistory
            ? Object.fromEntries(
                  Object.entries(history.family).filter(
                      ([, selected]) => selected.length,
                  ),
              )
            : {};
    return { ...history, answers, family };
}

export function ClearanceSubmissionEditor({
    clearance,
    submission,
    component,
    payload,
}: {
    clearance: number;
    submission: number;
    component: ClearanceComponent;
    payload: MedicalHistory | Answers | null;
}) {
    const [open, setOpen] = useState(false);
    const isHistory = component === 'medical_history';
    const isXray = component === 'xray';
    const form = useForm<{
        payload: MedicalHistory | Answers | null;
        image: File | null;
    }>({
        payload: isHistory
            ? { ...emptyMedicalHistory, ...(payload as MedicalHistory | null) }
            : payload,
        image: null,
    });
    const title = isXray ? 'Replace X-ray' : 'Edit submitted answers';

    function submit(event: FormEvent) {
        event.preventDefault();
        form.transform((data) =>
            isHistory
                ? {
                      ...data,
                      payload: activeAnswers(data.payload as MedicalHistory),
                  }
                : data,
        );
        form.submit(revise({ clearance, submission }), {
            preserveScroll: true,
            onSuccess: () => setOpen(false),
        });
    }

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button size="sm" variant="outline">
                    <Pencil className="size-4" />
                    {title}
                </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>{title}</DialogTitle>
                    <DialogDescription>
                        Saving creates an updated submission for clinic review.
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={submit} className="grid gap-4">
                    <fieldset disabled={form.processing} className="min-w-0">
                        {isHistory ? (
                            <HistoryEditor
                                history={form.data.payload as MedicalHistory}
                                onChange={(history) =>
                                    form.setData('payload', history)
                                }
                            />
                        ) : isXray ? (
                            <Field
                                label="New X-ray image"
                                htmlFor="revised-xray"
                            >
                                <Input
                                    id="revised-xray"
                                    type="file"
                                    accept="image/jpeg,image/png"
                                    onChange={(event) =>
                                        form.setData(
                                            'image',
                                            event.target.files?.[0] ?? null,
                                        )
                                    }
                                    required
                                />
                            </Field>
                        ) : (
                            <AnswerFields
                                fields={examFields}
                                values={(form.data.payload ?? {}) as Answers}
                                onChange={(answers) =>
                                    form.setData('payload', answers)
                                }
                            />
                        )}
                    </fieldset>
                    <InputError message={Object.values(form.errors)[0]} />
                    <DialogFooter>
                        <DialogClose asChild>
                            <Button
                                type="button"
                                variant="outline"
                                disabled={form.processing}
                            >
                                Cancel
                            </Button>
                        </DialogClose>
                        <Button disabled={form.processing}>
                            {form.processing ? 'Saving…' : 'Save changes'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
