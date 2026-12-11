import test from 'node:test';
import assert from 'node:assert/strict';
import { adjacentMonth, agendaMonth, agendaMonthLabel, elapsedSince, episodeStartDisplay, monthRange } from '../src/components/episodeWorkspaceDates.js';

test('elapsed session dates use the agenda civil day across midnight and DST', () => {
  assert.equal(elapsedSince('2026-03-08', new Date('2026-03-09T06:59:59Z')), 'hoy');
  assert.equal(elapsedSince('2026-03-08', new Date('2026-03-09T07:00:00Z')), 'ayer');
  assert.equal(elapsedSince('2026-03-04', new Date('2026-03-09T08:00:00Z')), 'hace 5 días');
  assert.equal(elapsedSince('2026-02-16', new Date('2026-03-09T08:00:00Z')), 'hace 3 semanas');
  assert.equal(elapsedSince('2026-01-31', new Date('2026-02-28T08:00:00Z')), 'hace 1 mes');
  assert.equal(elapsedSince('2025-03-09', new Date('2026-03-09T08:00:00Z')), 'hace 1 año');
});

test('episode duration uses the activation instant and completed civil periods in the agenda zone', () => {
  const start = '2026-01-31T23:00:00-08:00';
  const at = iso => episodeStartDisplay(start, new Date(iso));
  assert.match(at('2026-02-01T07:10:00Z').date, /31.*2026/);
  assert.equal(at('2026-02-01T07:10:00Z').duration, 'Iniciado hoy');
  assert.equal(at('2026-02-01T08:30:00Z').duration, 'Menos de un día');
  assert.equal(at('2026-02-02T07:00:00Z').duration, '1 día');
  assert.equal(at('2026-02-04T07:00:00Z').duration, '3 días');
  assert.equal(at('2026-02-22T07:00:00Z').duration, '3 semanas');
  assert.equal(at('2026-03-01T06:59:59Z').duration, '3 semanas');
  assert.equal(at('2026-03-01T07:00:00Z').duration, '1 mes');
  assert.equal(at('2027-02-01T07:00:00Z').duration, '1 año');
  assert.equal(episodeStartDisplay('2026-03-08T01:30:00-08:00', new Date('2026-03-09T01:30:00-07:00')).duration, '1 día');
});

test('episode start stays unavailable for absent, undated or future activation data', () => {
  const now = new Date('2026-12-08T20:00:00Z');
  for (const start of [undefined, null, '', '2026-12-08', '2026-12-08T12:00:00', 'invalid', '2026-12-08T20:00:01Z']) {
    assert.equal(episodeStartDisplay(start, now), null);
  }
});

test('history month bounds are civil dates in the agenda zone and include leap days', () => {
  assert.equal(agendaMonth(new Date('2027-01-01T03:00:00Z')), '2026-12');
  assert.deepEqual(monthRange('2028-02'), { from: '2028-02-01', through: '2028-02-29' });
  assert.deepEqual(monthRange('2027-02'), { from: '2027-02-01', through: '2027-02-28' });
  assert.equal(monthRange('2027-13'), null);
  assert.equal(monthRange('0000-01'), null);
  assert.equal(adjacentMonth('2026-12', 1), '2027-01');
  assert.equal(adjacentMonth('2027-01', -1), '2026-12');
  assert.equal(adjacentMonth('0001-01', -1), null);
  assert.equal(adjacentMonth('9999-12', 1), null);
  assert.match(agendaMonthLabel('2026-12'), /^Diciembre.*2026$/);
});
