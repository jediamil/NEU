import test from 'node:test';
import assert from 'node:assert/strict';
import {
    availability,
    bookVisit,
    cancelVisit,
    createInitialState,
    isBookableSlot,
    recommendBookingSlots,
} from '../src/domain.ts';
import type { PrototypeState } from '../src/domain.ts';

const now = new Date('2026-11-24T01:00:00Z');

function guideState(
    schedule: Record<string, [number, number]>,
): PrototypeState {
    return {
        ...createInitialState(now),
        connected: true,
        visits: [],
        slots: Object.fromEntries(
            Object.entries(schedule).map(([date, [morning, afternoon]]) => [
                date,
                {
                    morning,
                    afternoon,
                    reserved: {
                        morning: 24 - morning,
                        afternoon: 24 - afternoon,
                    },
                    dailyRemaining: morning + afternoon,
                },
            ]),
        ),
    };
}
void test('connected availability uses shared counts and never invents demo reservations', () => {
    const state = createInitialState(now);
    state.connected = true;
    state.slots = {
        '2026-11-25': {
            morning: 0,
            afternoon: 2,
            reserved: { morning: 24, afternoon: 22 },
            dailyRemaining: 2,
        },
    };
    assert.deepEqual(
        availability(state, '2026-11-25', now),
        state.slots['2026-11-25'],
    );
    assert.equal(availability(state, '2026-11-26', now).morning, 0);
    assert.equal(availability(state, '2026-11-26', now).afternoon, 0);
});
void test('an open Sunday is bookable during the afternoon until 4 PM Philippine time', () => {
    const duringPeriod = new Date('2026-11-29T05:56:00Z');
    const atCutoff = new Date('2026-11-29T08:00:00Z');
    const state = createInitialState(duringPeriod);
    state.connected = true;
    state.slots = {
        '2026-11-29': {
            morning: 24,
            afternoon: 24,
            reserved: { morning: 0, afternoon: 0 },
            dailyRemaining: 48,
        },
    };
    const input = {
        date: '2026-11-29',
        period: 'afternoon',
        service: 'physical_exam',
        notes: '',
    } as const;
    assert.equal(availability(state, input.date, duringPeriod).morning, 0);
    assert.equal(availability(state, input.date, duringPeriod).afternoon, 24);
    assert.ok(
        bookVisit(state, input, duringPeriod).visits.some(
            (visit) =>
                visit.date === input.date && visit.period === input.period,
        ),
    );
    assert.equal(availability(state, input.date, atCutoff).afternoon, 0);
    assert.throws(() => bookVisit(state, input, atCutoff), /has ended/);
});

void test('connected availability applies a staff cutoff to a previously loaded schedule', () => {
    const state = createInitialState(now);
    state.connected = true;
    const date = '2026-11-25';
    state.slots = {
        [date]: {
            morning: 24,
            afternoon: 24,
            reserved: { morning: 0, afternoon: 0 },
            dailyRemaining: 48,
            bookingCutoff: '14:30:00',
        },
    };
    const before = new Date('2026-11-25T06:29:59Z');
    const cutoff = new Date('2026-11-25T06:30:00Z');
    assert.equal(availability(state, date, before).afternoon, 24);
    assert.equal(availability(state, date, cutoff).afternoon, 0);
    assert.throws(
        () =>
            bookVisit(
                state,
                {
                    date,
                    period: 'afternoon',
                    service: 'physical_exam',
                    notes: '',
                },
                cutoff,
            ),
        /has ended/,
    );
});

void test('the guide prioritizes selected preferences and sorts matching openings by day and period', () => {
    const day = '2026-11-25';
    const later = '2026-11-26';
    const state = guideState({ [later]: [2, 2], [day]: [2, 2] });

    assert.deepEqual(recommendBookingSlots(state, {}, now), [
        { date: day, period: 'morning', reason: 'earliest' },
        { date: day, period: 'afternoon', reason: 'earliest' },
        { date: later, period: 'morning', reason: 'earliest' },
    ]);
    assert.deepEqual(recommendBookingSlots(state, { date: day }, now), [
        { date: day, period: 'morning', reason: 'match' },
        { date: day, period: 'afternoon', reason: 'match' },
    ]);
    assert.deepEqual(
        recommendBookingSlots(state, { period: 'afternoon' }, now),
        [
            { date: day, period: 'afternoon', reason: 'match' },
            { date: later, period: 'afternoon', reason: 'match' },
        ],
    );
    assert.deepEqual(
        recommendBookingSlots(state, { date: later, period: 'afternoon' }, now),
        [{ date: later, period: 'afternoon', reason: 'match' }],
    );
});

void test('a full preferred period returns the same day and next same period when both are open', () => {
    const day = '2026-11-25';
    const later = '2026-11-26';
    const state = guideState({
        '2026-11-24': [0, 2],
        [day]: [2, 0],
        [later]: [1, 3],
    });
    const preferences = { date: day, period: 'afternoon' } as const;

    assert.deepEqual(recommendBookingSlots(state, preferences, now), [
        { date: day, period: 'morning', reason: 'same_day' },
        { date: later, period: 'afternoon', reason: 'same_period' },
    ]);
    assert.deepEqual(
        recommendBookingSlots(
            guideState({ [later]: [0, 2] }),
            preferences,
            now,
        ),
        [{ date: later, period: 'afternoon', reason: 'same_period' }],
    );
    assert.deepEqual(
        recommendBookingSlots(
            guideState({ [later]: [2, 0] }),
            preferences,
            now,
        ),
        [{ date: later, period: 'morning', reason: 'other' }],
    );
});

void test('recommendations respect published capacity, the campus cutoff, and an existing visit', () => {
    const atCutoff = new Date('2026-11-24T06:30:00Z');
    const bookedDay = '2026-11-25';
    const sunday = '2026-11-29';
    const state = guideState({
        '2026-11-23': [1, 0],
        '2026-11-24': [0, 1],
        [bookedDay]: [2, 2],
        '2026-11-26': [0, 0],
        [sunday]: [0, 1],
        '2026-12-23': [2, 2],
    });
    state.slots!['2026-11-24'].bookingCutoff = '14:30:00';
    const reserved = bookVisit(
        state,
        {
            date: bookedDay,
            period: 'morning',
            service: 'physical_exam',
            notes: '',
        },
        atCutoff,
        'test-booking',
    );

    assert.deepEqual(recommendBookingSlots(reserved, {}, atCutoff), [
        { date: sunday, period: 'afternoon', reason: 'earliest' },
    ]);
    const cancelled = cancelVisit(reserved, 'test-booking', atCutoff);
    assert.deepEqual(
        recommendBookingSlots(cancelled, { date: bookedDay }, atCutoff),
        [
            { date: bookedDay, period: 'morning', reason: 'match' },
            { date: bookedDay, period: 'afternoon', reason: 'match' },
        ],
    );
});

void test('a slot that filled after a suggestion can no longer be opened or reserved', () => {
    const date = '2026-11-25';
    const [suggestion] = recommendBookingSlots(
        guideState({ [date]: [1, 0] }),
        {},
        now,
    );
    const full = guideState({ [date]: [0, 0] });

    assert.equal(isBookableSlot(full, suggestion, now), false);
    assert.throws(
        () =>
            bookVisit(
                full,
                { ...suggestion, service: 'physical_exam', notes: '' },
                now,
            ),
        /booking period is full/i,
    );
});

void test('the guide returns no suggestions when the clinic schedule is missing or empty', () => {
    const demo = createInitialState(now);

    assert.deepEqual(recommendBookingSlots(demo, {}, now), []);
    assert.deepEqual(
        recommendBookingSlots({ ...demo, connected: true }, {}, now),
        [],
    );
    assert.deepEqual(recommendBookingSlots(guideState({}), {}, now), []);
});
