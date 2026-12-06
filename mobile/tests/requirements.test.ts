import assert from 'node:assert/strict';
import test from 'node:test';
import {
    clearanceOutcome,
    medicalRequirementChecklist,
} from '../src/domain.ts';
import type { Clearance } from '../src/domain.ts';

const record: Clearance = {
    id: '17',
    schoolYear: '2026-2027',
    yearLevel: 1,
    status: 'pending',
    physicalExam: false,
    xrayVerified: false,
    documentsReceived: false,
    reviewedAt: null,
    notes: '',
    exam: null,
};

void test('submitted requirements stay missing until clinic verification and display staff instructions', () => {
    const checklist = medicalRequirementChecklist({
        ...record,
        items: { xray: { id: '3', status: 'submitted', reason: null } },
        requirementInstructions: {
            xray: 'Upload a clear image showing your name.',
        },
    });

    assert.deepEqual(
        checklist.map((item) => item.completed),
        [false, false, false],
    );
    assert.equal(checklist[1].status, 'submitted');
    assert.equal(
        checklist[1].instructions,
        'Upload a clear image showing your name.',
    );
    assert.match(checklist[0].instructions, /physical examination form/);
});

void test('the latest returned or submitted version overrides an earlier verification', () => {
    const checklist = medicalRequirementChecklist({
        ...record,
        status: 'cleared',
        physicalExam: true,
        xrayVerified: true,
        documentsReceived: true,
        items: {
            xray: {
                id: '4',
                status: 'returned',
                reason: 'The image is blurry.',
            },
            medical_history: { id: '5', status: 'submitted', reason: null },
        },
    });

    assert.deepEqual(
        checklist.map((item) => item.completed),
        [true, false, false],
    );
    assert.equal(checklist[1].reason, 'The image is blurry.');
});

void test('all clinic approvals complete the checklist while final clearance remains separate', () => {
    const verified: Clearance = {
        ...record,
        physicalExam: true,
        items: {
            xray: { id: '6', status: 'approved', reason: null },
            medical_history: { id: '7', status: 'approved', reason: null },
        },
    };

    assert.equal(
        medicalRequirementChecklist(verified).every((item) => item.completed),
        true,
    );
    assert.equal(clearanceOutcome(verified), 'Pending');
    assert.equal(
        clearanceOutcome({ ...verified, status: 'cleared' }),
        'Fit to Enroll',
    );
});
