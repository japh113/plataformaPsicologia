import test from 'node:test';
import assert from 'node:assert/strict';
import { careQuickCounts, careQuickCriteria, careRowMatch } from '../src/utils/careQuickFilters.js';

const now = Date.parse('2026-12-09T18:00:00Z');
const soon = { startsAt: '2026-12-10T18:00:00Z' };
const expired = { startsAt: '2026-12-08T18:00:00Z' };
const active = (documentationPending, nextAppointment) =>
  ({ phase: 'active', workspace: { documentationPending, nextAppointment } });
const criteria = (...stages) => stages.map(stage => careQuickCriteria(stage, now));

test('each confirmed facet counts an agreement once and can cover several episodes', () => {
  const rows = [
    criteria(active(110, soon), { phase: 'pre-care', owner: 'professional' }),
    criteria(active(2, null), active(0, null), active(1, null)),
    criteria(active(0, null)),
    criteria({ phase: 'pre-care', owner: 'patient' }),
  ];
  assert.deepEqual(careQuickCounts(rows, false), {
    active: 3, 'pre-care': 2, action: 1,
    'documentation-pending': 2, 'documentation-current': 2,
    'appointment-missing': 2, 'appointment-booked': 1,
  });
  assert.equal(careQuickCounts([], false).active, 0);
  assert.ok(Object.values(careQuickCounts(rows, true)).every(count => count === null));
});

test('combined criteria must be true for the same episode and each facet varies its own filter', () => {
  const split = criteria(active(2, soon), active(0, null), { phase: 'pre-care', owner: 'professional' });
  const match = criteria(active(1, null));
  const filters = { status: 'active', documentation: 'documentation-pending', appointment: 'appointment-missing' };
  assert.equal(careRowMatch(split, filters), false);
  assert.equal(careRowMatch(match, filters), true);
  assert.equal(careRowMatch(split, { status: 'action', appointment: 'appointment-missing' }), false);
  assert.deepEqual(careQuickCounts([split, match], false, filters), {
    active: 1, 'pre-care': 0, action: 0,
    'documentation-pending': 1, 'documentation-current': 1,
    'appointment-missing': 1, 'appointment-booked': 1,
  });
});

test('uncertain criteria stay unknown unless the same episode already contradicts another filter', () => {
  const partial = criteria(active(0, expired), { unavailable: true });
  assert.equal(careRowMatch(partial, { status: 'active' }), true);
  assert.equal(careRowMatch(partial, { documentation: 'documentation-current' }), true);
  assert.equal(careRowMatch(partial, { appointment: 'appointment-missing' }), null);
  const noDocumentationAuthority = criteria(active(undefined, null));
  assert.equal(careRowMatch(noDocumentationAuthority, { appointment: 'appointment-missing' }), true);
  assert.equal(careQuickCounts([noDocumentationAuthority], false)['documentation-current'], null);
  assert.equal(careQuickCounts([noDocumentationAuthority], false, { appointment: 'appointment-booked' })['documentation-current'], 0);
  assert.equal(careRowMatch(criteria({ phase: 'history' }), { documentation: 'documentation-current' }), false);
  assert.equal(careRowMatch(criteria(null), { status: 'active' }), null);
});
