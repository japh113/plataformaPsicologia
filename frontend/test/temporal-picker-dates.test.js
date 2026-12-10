import assert from 'node:assert/strict';
import test from 'node:test';
import { agendaToday } from '../src/components/episodeWorkspaceDates.js';
import { calendarWeeks, dateInMonth, shiftCivilDay } from '../src/components/temporalPickerDates.js';

test('the calendar uses Monday as the first column and includes only valid civil dates', () => {
  const weeks = calendarWeeks('2024-02');
  assert.deepEqual(weeks[0], [null, null, null, '2024-02-01', '2024-02-02', '2024-02-03', '2024-02-04']);
  assert.equal(weeks.flat().filter(Boolean).length, 29);
  assert.equal(calendarWeeks('2100-02').flat().filter(Boolean).length, 28);
  assert.equal(calendarWeeks('2026-12').flat().filter(Boolean).at(-1), '2026-12-31');
});

test('day and month movement follow civil dates within the input range', () => {
  assert.equal(dateInMonth('2024-02', 31), '2024-02-29');
  assert.equal(dateInMonth('0001-02', 31), '0001-02-28');
  assert.equal(shiftCivilDay('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftCivilDay('2026-03-08', 1), '2026-03-09');
  assert.equal(shiftCivilDay('0001-01-01', -1), null);
  assert.equal(shiftCivilDay('9999-12-31', 1), null);
  assert.equal(agendaToday(new Date('2026-12-10T01:00:00Z')), '2026-12-09');
});
