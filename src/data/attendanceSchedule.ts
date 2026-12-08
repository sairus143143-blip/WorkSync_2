import { format } from 'date-fns';
import type { WorkSchedule } from '../types/attendance';

/** Default work schedule; the current date is computed locally rather than pinned to demo data. */
export const workSchedule: WorkSchedule = {
  today: format(new Date(), 'yyyy-MM-dd'),
  expectedStart: '08:00',
  expectedEnd: '17:00',
  lunchStart: '12:00',
  lunchEnd: '13:00',
  expectedDailyMinutes: 8 * 60,
  halfDayThresholdMinutes: 5 * 60
};