import assert from 'node:assert/strict';
import test from 'node:test';
import {
    validateExam,
    validateHistory,
    validateXray,
} from '../backend/clearance.ts';
import { emptyMedicalHistory, maxXrayBytes } from '../src/clearance.ts';
import type { MedicalHistory } from '../src/clearance.ts';
import { historySections, historyStepErrors } from '../src/medical-history.ts';

const exam = {
    height_cm: '170.5',
    weight_kg: '63',
    bmi: '21.67',
    bp_systolic: '120',
    bp_diastolic: '80',
    temperature_c: '36.5',
    pulse_rate: '72',
    oxygen_saturation: '98',
    ishihara: '14/14',
    eye_left: '20/20',
    eye_right: '20/25',
};
const png =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVZkAAAAASUVORK5CYII=';

void test('physical examination preserves each submitted measurement and both vision results', () => {
    assert.deepEqual(validateExam({ ...exam, administrator: 'ignored' }), exam);
    assert.throws(() => validateExam({ ...exam, height_cm: '0' }), /Height/);
    assert.throws(
        () => validateExam({ ...exam, bp_systolic: '120.5' }),
        /Systolic/,
    );
    assert.throws(
        () => validateExam({ ...exam, oxygen_saturation: '101' }),
        /Oxygen/,
    );
    assert.throws(() => validateExam({ ...exam, eye_right: '' }), /right eye/);
});

void test('medical history saves conditional and repeatable fields while clearing inactive answers', () => {
    const result = validateHistory({
        ...emptyMedicalHistory,
        conditions: ['Cancer', 'Other'],
        answers: {
            cancer_type: 'Example type',
            other_condition: 'Example condition',
            family_history: 'History to report',
            smoking: 'Former',
            packs_per_day: '2',
            obgyn: 'Not applicable',
            last_menstrual_period: '2026-11-29',
        },
        family: { Hypertension: ['Mother', 'Sibling'] },
        medications: [
            { name: 'Example medication', start_date: '2026-11-15' },
            { name: 'Another medication', dose_frequency: 'Once daily' },
        ],
        supplements: [{ name: 'Example supplement', reason: 'Example reason' }],
    });
    assert.deepEqual(result, {
        conditions: ['Cancer', 'Other'],
        answers: {
            cancer_type: 'Example type',
            other_condition: 'Example condition',
            family_history: 'History to report',
            smoking: 'Former',
            obgyn: 'Not applicable',
        },
        family: { Hypertension: ['Mother', 'Sibling'] },
        medications: [
            { name: 'Example medication', start_date: '2026-11-15' },
            { name: 'Another medication', dose_frequency: 'Once daily' },
        ],
        supplements: [{ name: 'Example supplement', reason: 'Example reason' }],
    });
});

void test('medical history accepts explicit none or unknown answers and validates follow-up entries', () => {
    const history = {
        ...emptyMedicalHistory,
        conditions: ['None reported'],
        answers: { family_history: 'Unknown' },
    };
    assert.deepEqual(validateHistory(history), history);
    assert.throws(
        () =>
            validateHistory({
                ...history,
                conditions: ['None reported', 'Asthma'],
            }),
        /diagnosed conditions/,
    );
    assert.throws(
        () => validateHistory({ ...history, conditions: ['Cancer'] }),
        /Cancer type/,
    );
    assert.throws(
        () =>
            validateHistory({
                ...history,
                answers: { family_history: 'History to report' },
            }),
        /family member/,
    );
    assert.throws(
        () =>
            validateHistory({
                ...history,
                medications: [{ name: 'Example', start_date: '2026-02-30' }],
            }),
        /Start date/,
    );
});

void test('medical history steps stop at missing diagnoses or family information', () => {
    const incomplete = {
        ...emptyMedicalHistory,
        conditions: ['Cancer'],
        answers: { family_history: 'History to report' },
    };
    assert.ok(historyStepErrors('health', emptyMedicalHistory).conditions);
    assert.deepEqual(Object.keys(historyStepErrors('health', incomplete)), [
        'cancer_type',
    ]);
    assert.deepEqual(Object.keys(historyStepErrors('family', incomplete)), [
        'family',
    ]);
    assert.deepEqual(
        Object.keys(
            historyStepErrors('family', {
                ...incomplete,
                family: { Other: ['Father'] },
            }),
        ),
        ['other_family_condition'],
    );
});

void test('history steps validate the correct repeat entry and ignore inactive follow-up fields', () => {
    const history: MedicalHistory = {
        ...emptyMedicalHistory,
        conditions: ['None reported'],
        answers: {
            family_history: 'Unknown',
            smoking: 'Former',
            packs_per_day: 'unknown',
            obgyn: 'Not applicable',
            last_menstrual_period: 'unknown',
        },
        medications: [
            { name: 'Example' },
            { name: ' ', start_date: '2026-02-30' },
        ],
    };
    assert.deepEqual(Object.keys(historyStepErrors('medications', history)), [
        'medications.1.name',
        'medications.1.start_date',
    ]);
    const ready = { ...history, medications: [{ name: 'Example' }] };
    for (const { key } of historySections)
        assert.deepEqual(historyStepErrors(key, ready), {});
    assert.deepEqual(validateHistory(ready).answers, {
        family_history: 'Unknown',
        smoking: 'Former',
        obgyn: 'Not applicable',
    });
});

void test('X-ray upload validates the image bytes and the decoded size', () => {
    const image = validateXray(png);
    assert.equal(image.type, 'image/png');
    assert.deepEqual(image.content, Buffer.from(png, 'base64'));
    assert.throws(() => validateXray('%%%'), /JPEG or PNG/);
    assert.throws(
        () => validateXray(Buffer.from('<svg></svg>').toString('base64')),
        /JPEG or PNG/,
    );
    assert.throws(
        () => validateXray(Buffer.alloc(maxXrayBytes + 1).toString('base64')),
        /4 MB/,
    );
});
