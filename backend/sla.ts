import { prisma } from './prisma/db.js';

const BUSINESS_START_HOUR = 9;
const BUSINESS_END_HOUR = 18;

export const SLA_POLICIES = {
  URGENT: { firstResponse: 1, resolution: 4 },
  HIGH: { firstResponse: 4, resolution: 24 },
  MEDIUM: { firstResponse: 8, resolution: 48 },
  LOW: { firstResponse: 24, resolution: 72 },
};

async function isHoliday(date: Date): Promise<boolean> {
  const holidays = await prisma.holiday.findMany();
  return holidays.some(h => 
    h.date.getFullYear() === date.getFullYear() &&
    h.date.getMonth() === date.getMonth() &&
    h.date.getDate() === date.getDate()
  );
}

function isWeekend(date: Date): boolean {
  const day = date.getDay(); // 0 = Sunday, 6 = Saturday
  return day === 0 || day === 6;
}

function setToBusinessStart(date: Date): Date {
  const d = new Date(date);
  d.setHours(BUSINESS_START_HOUR, 0, 0, 0);
  return d;
}

export async function addBusinessHours(startDate: Date, hoursToAdd: number): Promise<Date> {
  let cursor = new Date(startDate);
  let remainingHours = hoursToAdd;

  // if created before business hours, jump to 9am same day
  if (cursor.getHours() < BUSINESS_START_HOUR) {
    cursor = setToBusinessStart(cursor);
  }
  // if created after business hours, jump to 9am next day
  if (cursor.getHours() >= BUSINESS_END_HOUR) {
    cursor.setDate(cursor.getDate() + 1);
    cursor = setToBusinessStart(cursor);
  }

  while (remainingHours > 0) {
    // skip weekends and holidays
    while (isWeekend(cursor) || await isHoliday(cursor)) {
      cursor.setDate(cursor.getDate() + 1);
      cursor = setToBusinessStart(cursor);
    }

    const hoursLeftToday = BUSINESS_END_HOUR - cursor.getHours();

    if (hoursLeftToday >= remainingHours) {
      cursor.setHours(cursor.getHours() + remainingHours);
      remainingHours = 0;
    } else {
      remainingHours -= hoursLeftToday;
      cursor.setDate(cursor.getDate() + 1);
      cursor = setToBusinessStart(cursor);
    }
  }

  return cursor;
}

export function getSLAState(dueAt: Date, totalBudgetHours: number, completedAt: Date | null): 'ON_TRACK' | 'AT_RISK' | 'BREACHED' {
  if (completedAt) return 'ON_TRACK'; // frozen — already happened, can't breach retroactively

  const now = new Date();
  if (now > dueAt) return 'BREACHED';

  const totalBudgetMs = totalBudgetHours * 60 * 60 * 1000;
  const remainingMs = dueAt.getTime() - now.getTime();
  const consumedRatio = 1 - (remainingMs / totalBudgetMs);

  return consumedRatio > 0.75 ? 'AT_RISK' : 'ON_TRACK';
}