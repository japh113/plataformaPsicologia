import test from 'node:test';
import assert from 'node:assert/strict';
import { careQuickCounts, careQuickCriteria } from '../src/utils/careQuickFilters.js';

const now = Date.parse('2026-12-09T18:00:00Z');
const active = workspace => ({ phase: 'active', workspace });
const booking = startsAt => ({ startsAt });
const soon = booking('2026-12-10T18:00:00Z');
const expired = booking('2026-12-08T18:00:00Z');

test('quick counts use one visible agreement row even when a summary contains several episodes or sessions', () => {
  const rows = [
    [active({ documentationPending: 110, nextAppointment: soon }), { phase: 'pre-care', owner: 'professional' }],
    [active({ documentationPending: 2, nextAppointment: null }), active({ documentationPending: 0, nextAppointment: null })],
    [active({ documentationPending: 0, nextAppointment: null })],
    [{ phase: 'pre-care', owner: 'patient' }],
  ].map(stages => careQuickCriteria(stages, now));
  assert.deepEqual(careQuickCounts(rows, false), {
    active: 3, 'pre-care': 2, action: 1,
    'documentation-pending': 2, 'documentation-current': 1,
    'appointment-missing': 2, 'appointment-booked': 1,
  });
  assert.equal(careQuickCounts([], false).active, 0);
  assert.ok(Object.values(careQuickCounts(rows, true)).every(count => count === null));
});

test('missing, stale and unauthorized workspace data cannot prove a negative criterion', () => {
  const partial = careQuickCriteria([active({ documentationPending: 0, nextAppointment: expired }), { unavailable: true }], now);
  assert.equal(partial.active, true);
  assert.equal(partial['documentation-current'], null);
  assert.equal(partial['appointment-missing'], null);
  const noDocumentationAuthority = careQuickCriteria([active({ nextAppointment: null })], now);
  assert.equal(noDocumentationAuthority['appointment-missing'], true);
  assert.equal(noDocumentationAuthority['documentation-current'], null);
  assert.equal(careQuickCounts([noDocumentationAuthority], false)['documentation-current'], null);
  const closed = careQuickCriteria([{ phase: 'history' }], now);
  assert.equal(closed['documentation-current'], false);
  assert.equal(closed['appointment-missing'], false);
});
