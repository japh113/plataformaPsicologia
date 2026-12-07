import test from 'node:test';
import assert from 'node:assert/strict';
import { elapsedSince } from '../src/components/episodeWorkspaceDates.js';

test('elapsed session dates use the agenda civil day across midnight and DST', () => {
  assert.equal(elapsedSince('2026-03-08', new Date('2026-03-09T06:59:59Z')), 'hoy');
  assert.equal(elapsedSince('2026-03-08', new Date('2026-03-09T07:00:00Z')), 'ayer');
  assert.equal(elapsedSince('2026-03-04', new Date('2026-03-09T08:00:00Z')), 'hace 5 días');
  assert.equal(elapsedSince('2026-02-16', new Date('2026-03-09T08:00:00Z')), 'hace 3 semanas');
  assert.equal(elapsedSince('2026-01-31', new Date('2026-02-28T08:00:00Z')), 'hace 1 mes');
  assert.equal(elapsedSince('2025-03-09', new Date('2026-03-09T08:00:00Z')), 'hace 1 año');
});
