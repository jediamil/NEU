import { useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import {
    AccessibilityInfo,
    Keyboard,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    View,
} from 'react-native';
import {
    familyConditions,
    historyConditions,
    medicationFields,
    noCondition,
    otherCondition,
    pastFields,
    relatives,
    reportFamilyHistory,
    supplementFields,
} from './clearance';
import type { Answers, ClearanceField, MedicalHistory } from './clearance';
import { Choices, Fields } from './clearance-fields';
import {
    historyFields,
    historySections,
    historyStepErrors,
    visibleField,
} from './medical-history';
import type { FieldErrors, HistorySection } from './medical-history';
import { Button, Card, Icon, Sheet, T, row, useTheme } from './ui';

const conditionLabels: Record<string, string> = {
    [noCondition]: 'No diagnosed conditions',
    Hypertension: 'High blood pressure',
    'GERD / acid reflux': 'Acid reflux (GERD)',
    [otherCondition]: 'Another condition',
};

const familyLabels: Record<string, string> = {
    [reportFamilyHistory]: 'Yes, I know of a condition',
    'None known': 'None that I know of',
    Unknown: 'I’m not sure',
};

const descriptions: Record<HistorySection, string> = {
    health: 'Tell the clinic about your diagnoses, hospital stays, and allergies.',
    family: 'Share what you know about your close relatives.',
    lifestyle: 'Answer what you can. You can leave any field blank.',
    obgyn: 'Fill in the details that apply to you, or skip this step.',
    medications:
        'List any medications, over-the-counter products, or supplements you take.',
};

const reviewStep = historySections.length;
const conditionOptions = historyConditions.filter(
    (option) => option !== noCondition,
);

function toggle(selected: string[], choice: string): string[] {
    return selected.includes(choice)
        ? selected.filter((value) => value !== choice)
        : [...selected, choice];
}

type SectionFormProps = {
    history: MedicalHistory;
    onChange: (history: MedicalHistory) => void;
    errors: FieldErrors;
    disabled: boolean;
};

function fieldProps({ history, onChange, errors, disabled }: SectionFormProps) {
    return {
        values: history.answers,
        onChange: (answers: Answers) => onChange({ ...history, answers }),
        errors,
        disabled,
    };
}

function HealthQuestions(props: SectionFormProps) {
    const { history, onChange, errors, disabled } = props;
    const c = useTheme();
    const [showConditions, setShowConditions] = useState(
        history.conditions.some((condition) => condition !== noCondition),
    );
    const [showDetails, setShowDetails] = useState(
        pastFields.some((field) => Boolean(history.answers[field.name])),
    );
    const fields = historyFields('health', history);
    const followUps = fields.filter((field) => !pastFields.includes(field));

    return (
        <>
            <Card style={styles.card}>
                <T
                    size={15}
                    weight="600"
                    color={errors.conditions ? c.danger : undefined}
                >
                    Do you have any diagnosed medical conditions? *
                </T>
                <Choices
                    options={['Yes', noCondition]}
                    labels={conditionLabels}
                    selected={
                        showConditions
                            ? ['Yes']
                            : history.conditions.includes(noCondition)
                              ? [noCondition]
                              : []
                    }
                    onSelect={(answer) => {
                        const yes = answer === 'Yes';
                        setShowConditions(yes);
                        onChange({
                            ...history,
                            conditions: yes
                                ? history.conditions.filter(
                                      (condition) => condition !== noCondition,
                                  )
                                : [noCondition],
                        });
                    }}
                    disabled={disabled}
                />
                {showConditions && (
                    <>
                        <T size={13} color={c.muted}>
                            Select all that apply.
                        </T>
                        <Choices
                            options={conditionOptions}
                            labels={conditionLabels}
                            selected={history.conditions}
                            onSelect={(condition) =>
                                onChange({
                                    ...history,
                                    conditions: toggle(
                                        history.conditions,
                                        condition,
                                    ),
                                })
                            }
                            multiple
                            disabled={disabled}
                        />
                        {followUps.length > 0 && (
                            <Fields {...fieldProps(props)} fields={followUps} />
                        )}
                    </>
                )}
            </Card>
            <Card style={styles.card}>
                <Disclosure
                    title="Hospitalizations and allergies"
                    description="Optional"
                    open={showDetails}
                    onPress={() => setShowDetails(!showDetails)}
                />
                {showDetails && (
                    <Fields {...fieldProps(props)} fields={pastFields} />
                )}
            </Card>
        </>
    );
}

function Disclosure({
    title,
    description,
    open,
    onPress,
}: {
    title: string;
    description?: string;
    open: boolean;
    onPress: () => void;
}) {
    const c = useTheme();
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={
                description ? `${title}, ${description}` : title
            }
            accessibilityState={{ expanded: open }}
            onPress={onPress}
            style={[row, styles.disclosure]}
        >
            <View style={{ flex: 1 }}>
                <T size={15} weight="600">
                    {title}
                </T>
                {description && (
                    <T size={13} color={c.muted}>
                        {description}
                    </T>
                )}
            </View>
            <Icon
                name={open ? 'chevron-up-outline' : 'chevron-down-outline'}
                size={18}
                color={c.muted}
            />
        </Pressable>
    );
}

function FamilyQuestions(props: SectionFormProps) {
    const { history, onChange, errors, disabled } = props;
    const c = useTheme();
    const [open, setOpen] = useState<string | null>(null);
    const fields = historyFields('family', history);
    const familyQuestion = fields[0];
    const selectedAnswer = history.answers.family_history;

    return (
        <>
            <Card style={styles.card}>
                <T
                    size={15}
                    weight="600"
                    color={errors.family_history ? c.danger : undefined}
                >
                    Do you know of any conditions in your family? *
                </T>
                <Choices
                    options={familyQuestion.choices ?? []}
                    selected={selectedAnswer ? [selectedAnswer] : []}
                    labels={familyLabels}
                    stacked
                    disabled={disabled}
                    onSelect={(family_history) =>
                        onChange({
                            ...history,
                            answers: { ...history.answers, family_history },
                        })
                    }
                />
            </Card>
            {selectedAnswer === reportFamilyHistory && (
                <Card style={styles.card}>
                    <T size={14} color={errors.family ? c.danger : undefined}>
                        Open a condition and choose all relatives who have or
                        had it.
                    </T>
                    {familyConditions.map((condition) => {
                        const selected = history.family[condition] ?? [];
                        return (
                            <View
                                key={condition}
                                style={[
                                    styles.divided,
                                    { borderColor: c.border },
                                ]}
                            >
                                <Disclosure
                                    title={
                                        conditionLabels[condition] ?? condition
                                    }
                                    description={
                                        selected.length
                                            ? selected.join(', ')
                                            : undefined
                                    }
                                    open={open === condition}
                                    onPress={() =>
                                        setOpen(
                                            open === condition
                                                ? null
                                                : condition,
                                        )
                                    }
                                />
                                {open === condition && (
                                    <Choices
                                        options={relatives}
                                        selected={selected}
                                        multiple
                                        disabled={disabled}
                                        onSelect={(relative) =>
                                            onChange({
                                                ...history,
                                                family: {
                                                    ...history.family,
                                                    [condition]: toggle(
                                                        selected,
                                                        relative,
                                                    ),
                                                },
                                            })
                                        }
                                    />
                                )}
                            </View>
                        );
                    })}
                    {fields.length > 1 && (
                        <Fields
                            {...fieldProps(props)}
                            fields={fields.slice(1)}
                        />
                    )}
                </Card>
            )}
        </>
    );
}

function MedicationEntries({
    kind,
    entries,
    onChange,
    errors,
    disabled,
}: {
    kind: 'medications' | 'supplements';
    entries: Answers[];
    onChange: (entries: Answers[]) => void;
    errors: FieldErrors;
    disabled: boolean;
}) {
    const c = useTheme();
    const [open, setOpen] = useState<number | null>(null);
    const isMedication = kind === 'medications';
    const fields = isMedication ? medicationFields : supplementFields;
    const label = isMedication ? 'medication' : 'product';

    return (
        <Card style={styles.card}>
            <T size={16} weight="700">
                {isMedication
                    ? 'Current medications'
                    : 'Over-the-counter products and supplements'}
            </T>
            {entries.map((entry, index) => {
                const errorPrefix = `${kind}.${index}.`;
                const hasError = Object.keys(errors).some((key) =>
                    key.startsWith(errorPrefix),
                );
                const expanded = open === index;
                return (
                    <View
                        key={index}
                        style={[styles.divided, { borderColor: c.border }]}
                    >
                        <Disclosure
                            title={entry.name?.trim() || `New ${label}`}
                            description={
                                hasError && !expanded
                                    ? 'Check this entry'
                                    : undefined
                            }
                            open={expanded}
                            onPress={() =>
                                setOpen(open === index ? null : index)
                            }
                        />
                        {expanded && (
                            <>
                                <Fields
                                    fields={fields}
                                    values={entry}
                                    errors={errors}
                                    errorPrefix={errorPrefix}
                                    disabled={disabled}
                                    onChange={(updated) =>
                                        onChange(
                                            entries.map((value, position) =>
                                                position === index
                                                    ? updated
                                                    : value,
                                            ),
                                        )
                                    }
                                />
                                <Button
                                    secondary
                                    disabled={disabled}
                                    onPress={() => {
                                        if (open === index) setOpen(null);
                                        else if (open !== null && open > index)
                                            setOpen(open - 1);
                                        onChange(
                                            entries.filter(
                                                (_, position) =>
                                                    position !== index,
                                            ),
                                        );
                                    }}
                                >
                                    {`Remove ${label}`}
                                </Button>
                            </>
                        )}
                    </View>
                );
            })}
            {entries.length < 20 && (
                <Button
                    secondary
                    icon="add-outline"
                    disabled={disabled}
                    onPress={() => {
                        setOpen(entries.length);
                        onChange([...entries, {}]);
                    }}
                >
                    {`Add ${label}`}
                </Button>
            )}
        </Card>
    );
}

function HistoryQuestions({
    section,
    ...props
}: SectionFormProps & { section: HistorySection }) {
    const { history, onChange, errors, disabled } = props;

    switch (section) {
        case 'health':
            return <HealthQuestions {...props} />;
        case 'family':
            return <FamilyQuestions {...props} />;
        case 'medications':
            return (
                <>
                    <MedicationEntries
                        kind="medications"
                        entries={history.medications}
                        onChange={(medications) =>
                            onChange({ ...history, medications })
                        }
                        disabled={disabled}
                        errors={errors}
                    />
                    <MedicationEntries
                        kind="supplements"
                        entries={history.supplements}
                        onChange={(supplements) =>
                            onChange({ ...history, supplements })
                        }
                        disabled={disabled}
                        errors={errors}
                    />
                </>
            );
        default:
            return (
                <Card style={styles.card}>
                    <Fields
                        {...fieldProps(props)}
                        fields={historyFields(section, history)}
                    />
                </Card>
            );
    }
}

function writtenAnswers(
    fields: readonly ClearanceField[],
    values: Answers,
): { label: string; value: string }[] {
    return fields.flatMap((field) => {
        const value = values[field.name]?.trim();
        return value && visibleField(field, values)
            ? [
                  {
                      label: field.label,
                      value:
                          field.name === 'family_history'
                              ? (familyLabels[value] ?? value)
                              : value,
                  },
              ]
            : [];
    });
}

function ReviewAnswers({ rows }: { rows: { label: string; value: string }[] }) {
    const c = useTheme();
    return rows.map(({ label, value }) => (
        <View key={label} style={{ gap: 2 }}>
            <T size={13} color={c.muted}>
                {label}
            </T>
            <T size={14}>{value}</T>
        </View>
    ));
}

function HistoryReview({
    history,
    onEdit,
}: {
    history: MedicalHistory;
    onEdit?: (index: number) => void;
}) {
    const c = useTheme();
    return historySections.map(({ key, title }, index) => {
        const answers = writtenAnswers(
            historyFields(key, history),
            history.answers,
        );
        if (key === 'health' && history.conditions.length)
            answers.unshift({
                label: 'Diagnosed conditions',
                value: history.conditions
                    .map((condition) => conditionLabels[condition] ?? condition)
                    .join(', '),
            });
        if (
            key === 'family' &&
            history.answers.family_history === reportFamilyHistory
        ) {
            for (const condition of familyConditions) {
                const selected = history.family[condition];
                if (selected?.length)
                    answers.push({
                        label: conditionLabels[condition] ?? condition,
                        value: selected.join(', '),
                    });
            }
        }

        const entries =
            key === 'medications'
                ? [
                      ...history.medications.map((values) =>
                          writtenAnswers(medicationFields, values),
                      ),
                      ...history.supplements.map((values) =>
                          writtenAnswers(supplementFields, values),
                      ),
                  ]
                : [];

        return (
            <Card key={key} style={styles.card}>
                <View
                    style={[row, { justifyContent: 'space-between', gap: 12 }]}
                >
                    <T size={16} weight="700" style={{ flex: 1 }}>
                        {title}
                    </T>
                    {onEdit && (
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Edit ${title.toLowerCase()}`}
                            onPress={() => onEdit(index)}
                            style={[row, styles.edit]}
                        >
                            <Icon name="pencil-outline" size={16} />
                            <T weight="600" color={c.green}>
                                Edit
                            </T>
                        </Pressable>
                    )}
                </View>
                <ReviewAnswers rows={answers} />
                {entries.map((entry, position) => (
                    <View
                        key={position}
                        style={[styles.divided, { borderColor: c.border }]}
                    >
                        <ReviewAnswers rows={entry} />
                    </View>
                ))}
                {!answers.length && !entries.length && (
                    <T size={13} color={c.muted}>
                        {key === 'medications'
                            ? 'None listed'
                            : 'No answers provided'}
                    </T>
                )}
            </Card>
        );
    });
}

export function MedicalHistoryForm({
    initialHistory,
    schoolYear,
    readOnly,
    reason,
    saving,
    error,
    submitLabel,
    onClose,
    onSubmit,
}: {
    initialHistory: MedicalHistory;
    schoolYear: string;
    readOnly: boolean;
    reason?: string | null;
    saving: boolean;
    error: string | null;
    submitLabel: string;
    onClose: () => void;
    onSubmit: (history: MedicalHistory) => void;
}) {
    const c = useTheme();
    const [history, setHistory] = useState(initialHistory);
    const [index, setIndex] = useState(0);
    const [fromReview, setFromReview] = useState(false);
    const [checked, setChecked] = useState(false);
    const [leaving, setLeaving] = useState(false);
    const heading = useRef<ComponentRef<typeof View>>(null);
    const section = historySections[index];
    const reviewing = readOnly || index === reviewStep;
    const errors =
        checked && section ? historyStepErrors(section.key, history) : {};
    const firstError = Object.values(errors)[0];
    const title = leaving
        ? 'Leave medical history?'
        : readOnly
          ? 'Submitted answers'
          : reviewing
            ? 'Review your answers'
            : section.title;

    useEffect(() => {
        if (Platform.OS === 'web') heading.current?.focus();
        if (Platform.OS === 'ios' && !readOnly && !leaving)
            AccessibilityInfo.announceForAccessibility(
                `Step ${index + 1} of ${reviewStep + 1}. ${title}`,
            );
    }, [index, leaving, readOnly, title]);

    function goTo(next: number, check = false) {
        Keyboard.dismiss();
        setChecked(check);
        setIndex(next);
    }

    function continueForm() {
        if (!reviewing) {
            if (Object.keys(historyStepErrors(section.key, history)).length) {
                Keyboard.dismiss();
                setChecked(true);
                return;
            }
            goTo(fromReview ? reviewStep : index + 1);
            setFromReview(false);
            return;
        }
        const invalid = historySections.findIndex(
            ({ key }) =>
                Object.keys(historyStepErrors(key, history)).length > 0,
        );
        if (invalid !== -1) {
            setFromReview(true);
            goTo(invalid, true);
            return;
        }
        onSubmit(history);
    }

    function closeForm() {
        if (leaving) {
            setLeaving(false);
            return;
        }
        if (!readOnly && history !== initialHistory) {
            Keyboard.dismiss();
            setLeaving(true);
            return;
        }
        onClose();
    }

    const stepHasAnswers =
        !reviewing &&
        (section.key === 'medications'
            ? history.medications.length > 0 || history.supplements.length > 0
            : writtenAnswers(
                  historyFields(section.key, history),
                  history.answers,
              ).length > 0);
    const canSkip = !reviewing && section.optional && !stepHasAnswers;

    return (
        <Sheet
            title={'Medical History · ' + schoolYear}
            fullScreen
            onClose={closeForm}
            disabled={saving}
        >
            {!readOnly && !leaving && (
                <View style={[styles.progress, { borderColor: c.border }]}>
                    <View accessibilityLiveRegion="polite">
                        <T size={13} weight="600" color={c.green}>
                            Step {index + 1} of {reviewStep + 1}
                        </T>
                    </View>
                    <View style={[row, { gap: 5 }]} aria-hidden>
                        {Array.from({ length: reviewStep + 1 }, (_, step) => (
                            <View
                                key={step}
                                style={[
                                    styles.segment,
                                    {
                                        backgroundColor:
                                            step <= index ? c.green : c.border,
                                    },
                                ]}
                            />
                        ))}
                    </View>
                </View>
            )}
            <ScrollView
                key={leaving ? 'leaving' : index}
                style={styles.scroll}
                contentContainerStyle={styles.body}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode={Platform.OS === 'web' ? 'none' : 'on-drag'}
            >
                <View style={{ gap: 5 }}>
                    <View
                        ref={heading}
                        accessibilityRole="header"
                        tabIndex={-1}
                    >
                        <T size={25} weight="700">
                            {title}
                        </T>
                    </View>
                    <T color={c.muted}>
                        {leaving
                            ? 'Your unsent changes will be lost.'
                            : readOnly
                              ? 'These are the answers you sent to the clinic.'
                              : reviewing
                                ? 'Check your answers before sending them to the clinic.'
                                : descriptions[section.key]}
                    </T>
                </View>
                {leaving ? (
                    <View style={{ gap: 10 }}>
                        <Button onPress={() => setLeaving(false)}>
                            Keep editing
                        </Button>
                        <Button secondary onPress={onClose}>
                            Discard changes
                        </Button>
                    </View>
                ) : (
                    <>
                        {reason && (index === 0 || reviewing) && (
                            <Card
                                style={[
                                    styles.card,
                                    { backgroundColor: c.amberSoft },
                                ]}
                            >
                                <T size={14} weight="700">
                                    Clinic feedback
                                </T>
                                <T>{reason}</T>
                            </Card>
                        )}
                        {reviewing ? (
                            <HistoryReview
                                history={history}
                                onEdit={
                                    readOnly || saving
                                        ? undefined
                                        : (next) => {
                                              setFromReview(true);
                                              goTo(next);
                                          }
                                }
                            />
                        ) : (
                            <HistoryQuestions
                                section={section.key}
                                history={history}
                                onChange={setHistory}
                                errors={errors}
                                disabled={saving}
                            />
                        )}
                    </>
                )}
            </ScrollView>
            {!readOnly && !leaving && (
                <View
                    style={[
                        styles.footer,
                        { backgroundColor: c.surface, borderColor: c.border },
                    ]}
                >
                    {(firstError || (reviewing && error)) && (
                        <View accessibilityRole="alert">
                            <T size={13} color={c.danger}>
                                {firstError || error}
                            </T>
                        </View>
                    )}
                    <View style={[row, styles.actions]}>
                        {(index > 0 || fromReview) && (
                            <Button
                                secondary
                                icon="arrow-back-outline"
                                disabled={saving}
                                onPress={() => {
                                    goTo(fromReview ? reviewStep : index - 1);
                                    setFromReview(false);
                                }}
                            >
                                Back
                            </Button>
                        )}
                        <Button
                            onPress={continueForm}
                            loading={saving}
                            style={styles.primary}
                        >
                            {saving
                                ? 'Submitting…'
                                : reviewing
                                  ? submitLabel
                                  : fromReview
                                    ? 'Return to review'
                                    : canSkip
                                      ? 'Skip'
                                      : 'Continue'}
                        </Button>
                    </View>
                </View>
            )}
        </Sheet>
    );
}

const styles = StyleSheet.create({
    progress: {
        paddingHorizontal: 20,
        paddingVertical: 12,
        gap: 8,
        borderBottomWidth: 1,
    },
    segment: { flex: 1, height: 4, borderRadius: 2 },
    scroll: { flex: 1 },
    body: { padding: 20, gap: 14 },
    card: { padding: 16, gap: 12 },
    disclosure: { minHeight: 44, gap: 10 },
    divided: { borderTopWidth: 1, paddingTop: 6, gap: 8 },
    edit: { gap: 6, minHeight: 44, paddingHorizontal: 8 },
    footer: {
        paddingHorizontal: 20,
        paddingVertical: 12,
        gap: 8,
        borderTopWidth: 1,
    },
    actions: { gap: 10, flexWrap: 'wrap' },
    primary: { flexGrow: 1 },
});
