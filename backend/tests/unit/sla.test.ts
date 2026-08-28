import { describe, it, expect } from 'vitest';
import { addBusinessHours, getSLAState } from '../../sla.js';

describe('addBusinessHours', () => {
    it('handles a normal weekday calculation', async () => {
        // Wednesday 10:00 AM + 2 hours = Wednesday 12:00 PM
        const start = new Date('2026-08-19T10:00:00');
        const result = await addBusinessHours(start, 2);
        expect(result.getHours()).toBe(12);
    });

    it('rolls over the weekend correctly (Friday 17:00 + 4 hours -> Monday 12:00)', async () => {
        // pick a real Friday date
        const start = new Date('2026-08-21T17:00:00'); // confirm this is actually a Friday
        const result = await addBusinessHours(start, 4);
        expect(result.getDay()).toBe(1); // Monday
        expect(result.getHours()).toBe(12);
    });

    it('pushes a ticket created before business hours to 9am same day', async () => {
        const start = new Date('2026-08-19T07:00:00'); // 7am, before business hours
        const result = await addBusinessHours(start, 1);
        expect(result.getHours()).toBe(10); // 9am + 1 hour
    });

    it('pushes a ticket created after business hours to 9am next day', async () => {
        const start = new Date('2026-08-19T20:00:00'); // 8pm, after hours
        const result = await addBusinessHours(start, 1);
        expect(result.getHours()).toBe(10);
        expect(result.getDate()).toBe(20); // next day
    });
    it('a completed SLA never becomes breached, even long after the deadline', () => {
        const dueAt = new Date('2020-01-01T00:00:00'); // long-past deadline
        const completedAt = new Date('2019-12-31T00:00:00'); // completed before deadline
        const state = getSLAState(dueAt, 4, completedAt);
        expect(state).toBe('ON_TRACK');
    });
});