export const clearanceComponents = [
    {
        key: 'physical_exam',
        title: 'Physical Examination',
        legacy: 'physicalExam',
        instructions:
            'Complete and submit your physical examination form for clinic verification.',
    },
    {
        key: 'xray',
        title: 'X-ray',
        legacy: 'xrayVerified',
        instructions:
            'Upload a clear image of your chest X-ray for clinic verification.',
    },
    {
        key: 'medical_history',
        title: 'Medical History',
        legacy: 'documentsReceived',
        instructions:
            'Complete and submit your medical history form for clinic verification.',
    },
] as const;

export const clearanceFollowUpLabels = {
    medical_treatment: 'For Medical Treatment',
    medication: 'Medication Required',
    pre_enrollment_requirements: 'Additional Requirements Needed',
    further_evaluation: 'For Further Medical Evaluation',
} as const;
export type ClearanceFollowUp = keyof typeof clearanceFollowUpLabels;
export const fitToEnroll = 'Fit to Enroll';

export function schoolYearAcceptsSubmissions(
    schoolYear: string,
    activeYear: string,
    openedByClinic: boolean,
): boolean {
    return (
        schoolYear === activeYear || (schoolYear < activeYear && openedByClinic)
    );
}

export type ClearanceComponent = (typeof clearanceComponents)[number]['key'];
export type SubmissionStatus = 'submitted' | 'approved' | 'returned';
export type ClearanceItemStatus =
    | SubmissionStatus
    | 'not_submitted'
    | 'previously_verified';
export type ClearanceItems = Partial<
    Record<
        ClearanceComponent,
        { id: string; status: SubmissionStatus; reason: string | null }
    >
>;

export const clearanceItemLabels: Record<ClearanceItemStatus, string> = {
    not_submitted: 'Not submitted',
    submitted: 'Under review',
    returned: 'Needs correction',
    approved: 'Approved',
    previously_verified: 'Previously verified',
};

export const maxXrayBytes = 4 * 1024 * 1024;

export type Answers = Record<string, string>;
export type MedicalHistory = {
    conditions: string[];
    answers: Answers;
    family: Record<string, string[]>;
    medications: Answers[];
    supplements: Answers[];
};

export const emptyMedicalHistory: MedicalHistory = {
    conditions: [],
    answers: {},
    family: {},
    medications: [],
    supplements: [],
};

export type ClearanceField = {
    name: string;
    label: string;
    choices?: readonly string[];
    input?: 'decimal' | 'integer' | 'date' | 'multiline';
    required?: boolean;
    maxLength?: number;
    min?: number;
    max?: number;
    when?: readonly [string, string];
};

export function clearanceAnswerError(
    field: ClearanceField,
    value: unknown,
): string | undefined {
    if (typeof value !== 'string' || value.length > (field.maxLength ?? 200))
        return `Enter a valid response for ${field.label}.`;

    const answer = value.trim();
    if (!answer) return field.required ? `Complete ${field.label}.` : undefined;
    if (field.choices && !field.choices.includes(answer))
        return `Select a valid option for ${field.label}.`;

    if (field.input === 'integer' || field.input === 'decimal') {
        const pattern =
            field.input === 'integer' ? /^\d{1,5}$/ : /^\d{1,5}(?:\.\d{1,2})?$/;
        const numeric = Number(answer);
        if (
            !pattern.test(answer) ||
            numeric < (field.min ?? 0) ||
            numeric > (field.max ?? Infinity)
        )
            return `Enter a valid number for ${field.label}.`;
    }

    if (field.input === 'date') {
        const date = new Date(`${answer}T00:00:00Z`);
        if (
            !/^\d{4}-\d{2}-\d{2}$/.test(answer) ||
            Number.isNaN(date.getTime()) ||
            date.toISOString().slice(0, 10) !== answer
        )
            return `Use YYYY-MM-DD for ${field.label}.`;
    }
}

export const noCondition = 'None reported';
export const otherCondition = 'Other';
export const historyConditions = [
    noCondition,
    'Hypertension',
    'Diabetes',
    'Heart disease',
    'Stroke',
    'Asthma',
    'Thyroid disorder',
    'Cancer',
    'High cholesterol',
    'Kidney disease',
    'Liver disease',
    'Obesity',
    'Gout',
    'GERD / acid reflux',
    otherCondition,
] as const;
export const familyConditions = [
    'Hypertension',
    'Diabetes',
    'Heart disease',
    'Stroke',
    'Cancer',
    'Kidney disease',
    'Obesity',
    otherCondition,
] as const;
export const relatives = [
    'Mother',
    'Father',
    'Sibling',
    'Grandparent',
    'Other relative',
] as const;
export const reportFamilyHistory = 'History to report';

export const cancerField: ClearanceField = {
    name: 'cancer_type',
    label: 'Cancer type',
    required: true,
};
export const otherConditionField: ClearanceField = {
    name: 'other_condition',
    label: 'Other diagnosed condition',
    required: true,
};
export const otherFamilyField: ClearanceField = {
    name: 'other_family_condition',
    label: 'Other family condition',
    required: true,
};
export const pastFields: ClearanceField[] = [
    {
        name: 'hospitalizations',
        label: 'Hospitalizations or surgeries, with year',
        input: 'multiline',
        maxLength: 1600,
    },
    {
        name: 'allergies',
        label: 'Drug, food, or environmental allergies',
        input: 'multiline',
        maxLength: 1600,
    },
];
export const familyField: ClearanceField = {
    name: 'family_history',
    label: 'Family medical history',
    choices: [reportFamilyHistory, 'None known', 'Unknown'],
    required: true,
};
export const socialFields: ClearanceField[] = [
    { name: 'occupation', label: 'Occupation' },
    {
        name: 'activity',
        label: 'Physical activity',
        choices: ['Sedentary', 'Moderate', 'Active'],
    },
    {
        name: 'smoking',
        label: 'Smoking',
        choices: ['None', 'Former', 'Current'],
    },
    {
        name: 'packs_per_day',
        label: 'Packs per day',
        input: 'decimal',
        when: ['smoking', 'Current'],
    },
    {
        name: 'smoking_years',
        label: 'Years of smoking',
        input: 'decimal',
        when: ['smoking', 'Current'],
    },
    {
        name: 'alcohol',
        label: 'Alcohol intake',
        choices: ['None', 'Occasional', 'Regular'],
    },
    { name: 'drinks_per_week', label: 'Drinks per week', input: 'decimal' },
    {
        name: 'sleep_hours',
        label: 'Average sleep per night (hours)',
        input: 'decimal',
        max: 24,
    },
    {
        name: 'sleep_quality',
        label: 'Sleep quality',
        choices: ['Good', 'Fair', 'Poor'],
    },
    {
        name: 'diet',
        label: 'Diet type',
        choices: ['Omnivore', 'Pescatarian', 'Vegetarian', 'Vegan', 'Other'],
    },
    {
        name: 'other_diet',
        label: 'Other diet type',
        when: ['diet', 'Other'],
        required: true,
    },
    { name: 'caffeine', label: 'Caffeine (cups per day)', input: 'decimal' },
];
const yesNo = ['Yes', 'No'] as const;
export const obgynField: ClearanceField = {
    name: 'obgyn',
    label: 'Does OB-GYN history apply to you?',
    choices: ['Yes', 'Not applicable'],
};
export const obgynFields: ClearanceField[] = [
    {
        name: 'menstrual_cycle',
        label: 'Menstrual cycle',
        choices: ['Regular', 'Irregular'],
    },
    {
        name: 'last_menstrual_period',
        label: 'Last menstrual period',
        input: 'date',
    },
    { name: 'gravidity', label: 'Pregnancies (G)', input: 'integer' },
    { name: 'parity', label: 'Births (P)', input: 'integer' },
    { name: 'pregnancy_details', label: 'Pregnancy details' },
    { name: 'pregnant', label: 'Currently pregnant?', choices: yesNo },
    {
        name: 'planning_pregnancy',
        label: 'Planning to get pregnant?',
        choices: yesNo,
    },
    { name: 'menopause', label: 'Menopause?', choices: yesNo },
    {
        name: 'menopause_age',
        label: 'Age at menopause onset',
        input: 'integer',
        when: ['menopause', 'Yes'],
    },
    {
        name: 'other_obgyn',
        label: 'Other OB-GYN conditions',
        input: 'multiline',
        maxLength: 1000,
    },
];
export const medicationFields: ClearanceField[] = [
    { name: 'name', label: 'Medication name', required: true },
    { name: 'dose_frequency', label: 'Dose and frequency' },
    { name: 'purpose', label: 'Purpose or condition' },
    { name: 'prescriber', label: 'Prescribed by' },
    { name: 'start_date', label: 'Start date', input: 'date' },
    {
        name: 'notes',
        label: 'Notes or side effects',
        input: 'multiline',
        maxLength: 600,
    },
];
export const supplementFields: ClearanceField[] = [
    { name: 'name', label: 'Product name', required: true },
    { name: 'dose_frequency', label: 'Dose and frequency' },
    { name: 'reason', label: 'Reason for taking' },
    { name: 'notes', label: 'Notes', input: 'multiline', maxLength: 600 },
];
export const examFields: ClearanceField[] = [
    { name: 'height_cm', label: 'Height (cm)', input: 'decimal', min: 0.01 },
    { name: 'weight_kg', label: 'Weight (kg)', input: 'decimal', min: 0.01 },
    { name: 'bmi', label: 'BMI (kg/m²)', input: 'decimal', min: 0.01 },
    {
        name: 'bp_systolic',
        label: 'Systolic blood pressure (mmHg)',
        input: 'integer',
        min: 1,
    },
    {
        name: 'bp_diastolic',
        label: 'Diastolic blood pressure (mmHg)',
        input: 'integer',
        min: 1,
    },
    {
        name: 'temperature_c',
        label: 'Temperature (°C)',
        input: 'decimal',
        min: 0.01,
    },
    { name: 'pulse_rate', label: 'Pulse rate (bpm)', input: 'integer', min: 1 },
    {
        name: 'oxygen_saturation',
        label: 'Oxygen saturation (SpO₂ %)',
        input: 'decimal',
        max: 100,
    },
    { name: 'ishihara', label: 'Ishihara test result', maxLength: 150 },
    { name: 'eye_left', label: 'Visual acuity, left eye', maxLength: 50 },
    { name: 'eye_right', label: 'Visual acuity, right eye', maxLength: 50 },
].map((field) => ({ ...field, required: true })) as ClearanceField[];
