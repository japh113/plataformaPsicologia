import { monthRange } from './episodeWorkspaceDates.js';

export function dateInMonth(month, day) {
  const { from, through } = monthRange(month);
  return from.slice(0, -2) + String(Math.min(day, Number(through.slice(-2)))).padStart(2, '0');
}

export function shiftCivilDay(value, days) {
  const date = new Date(value + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.getUTCFullYear() >= 1 && date.getUTCFullYear() <= 9999 ? date.toISOString().slice(0, 10) : null;
}

export function calendarWeeks(month) {
  const { from, through } = monthRange(month);
  const leading = (new Date(from + 'T00:00:00Z').getUTCDay() + 6) % 7;
  const days = Number(through.slice(-2));
  return Array.from({ length: Math.ceil((leading + days) / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday) => {
      const day = week * 7 + weekday - leading + 1;
      return day >= 1 && day <= days ? month + '-' + String(day).padStart(2, '0') : null;
    }));
}
