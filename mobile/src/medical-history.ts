import {
    cancerField,
    clearanceAnswerError,
    familyField,
    medicationFields,
    noCondition,
    obgynField,
    obgynFields,
    otherCondition,
    otherConditionField,
    otherFamilyField,
    pastFields,
    reportFamilyHistory,
    socialFields,
    supplementFields,
} from './clearance.ts';
import type { Answers, ClearanceField, MedicalHistory } from './clearance.ts';

export const historySections = [
    { key: 'health', title: 'Your health', optional: false },
    { key: 'family', title: 'Family history', optional: false },
    { key: 'lifestyle', title: 'Daily habits', optional: true },
    { key: 'obgyn', title: 'OB-GYN history', optional: true },
    { key: 'medications', title: 'Medications', optional: true },
] as const;

export type HistorySection = (typeof historySections)[number]['key'];
export type FieldErrors = Record<string, string>;

export function visibleField(field: ClearanceField, values: Answers): boolean {
    return !field.when || values[field.when[0]]?.trim() === field.when[1];
}

export function historyFields(
    section: HistorySection,
    history: MedicalHistory,
): readonly ClearanceField[] {
    switch (section) {
        case 'health':
            return [
                ...(history.conditions.includes('Cancer') ? [cancerField] : []),
                ...(history.conditions.includes(otherCondition)
                    ? [otherConditionField]
                    : []),
                ...pastFields,
            ];
        case 'family':
            return [
                familyField,
                ...(history.answers.family_history === reportFamilyHistory &&
                history.family[otherCondition]?.length
                    ? [otherFamilyField]
                    : []),
            ];
        case 'lifestyle':
            return socialFields;
        case 'obgyn':
            return history.answers.obgyn === 'Yes'
                ? [obgynField, ...obgynFields]
                : [obgynField];
        case 'medications':
            return [];
    }
}

export function historyStepErrors(
    section: HistorySection,
    history: MedicalHistory,
): FieldErrors {
    const errors: FieldErrors = {};
    function check(
        fields: readonly ClearanceField[],
        values: Answers,
        prefix = '',
    ) {
        for (const field of fields) {
            if (!visibleField(field, values)) continue;
            const error = clearanceAnswerError(field, values[field.name] ?? '');
            if (error) errors[prefix + field.name] = error;
        }
    }

    if (
        section === 'health' &&
        (!history.conditions.length ||
            (history.conditions.includes(noCondition) &&
                history.conditions.length > 1))
    )
        errors.conditions =
            'Select a diagnosed condition or choose No diagnosed conditions.';

    if (
        section === 'family' &&
        history.answers.family_history === reportFamilyHistory &&
        !Object.values(history.family).some((selected) => selected.length)
    )
        errors.family = 'Choose a condition and at least one family member.';

    check(historyFields(section, history), history.answers);

    if (section === 'medications') {
        history.medications.forEach((entry, index) =>
            check(medicationFields, entry, `medications.${index}.`),
        );
        history.supplements.forEach((entry, index) =>
            check(supplementFields, entry, `supplements.${index}.`),
        );
    }

    return errors;
}
