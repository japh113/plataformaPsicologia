import test from 'node:test';
import assert from 'node:assert/strict';
import { agendaCounts, agendaDocumentation, agendaPage, agendaStatus } from '../src/utils/agendaIndicators.js';
import { agendaDayWindow, appointmentsOnAgendaDay } from '../src/components/episodeWorkspaceDates.js';

const booking = (id, fecha, startsAt, estado = 'pendiente') => ({
  id, source: 'episode', fecha, estado, episodeAppointment: { startsAt },
});

test('Inicio and Agenda select the same exact instants across midnight and keep the original dates', () => {
  const rows = [
    booking('la', '2026-12-18', '2026-12-19T02:00:00Z'),
    booking('utc', '2026-12-19', '2026-12-19T10:00:00Z'),
    booking('tokyo', '2026-12-20', '2026-12-19T21:00:00Z'),
    booking('next', '2026-12-19', '2026-12-20T00:00:00Z'),
    booking('withdrawn', '2026-12-19', '2026-12-19T01:00:00Z', 'cancelada'),
    { ...booking('legacy', '2026-12-19', '2026-12-19T01:00:00Z'), source: 'legacy' },
  ];
  const selected = appointmentsOnAgendaDay(rows, { date: '2026-12-19', timeZone: 'UTC' });
  assert.equal(selected.incomplete, false);
  assert.deepEqual(selected.rows.map(row => [row.id, row.fecha]),
    [['la', '2026-12-18'], ['utc', '2026-12-19'], ['tokyo', '2026-12-20']]);
  assert.deepEqual(rows.filter(row => row.fecha === '2026-12-19').map(row => row.id), ['utc', 'next', 'withdrawn', 'legacy']);
});

test('The civil day window crosses month and week boundaries and covers extreme zone offsets', () => {
  const date = '2026-11-01';
  assert.deepEqual(agendaDayWindow(date), { from: '2026-10-30', through: '2026-11-03' });
  const rows = [
    booking('utc-minus-12', '2026-10-30', '2026-10-31T10:00:00Z'),
    booking('unknown', '2026-10-31', undefined),
    ...Array.from({ length: 12 }, (_, i) => booking('slot-' + i, '2026-10-31',
      `2026-10-31T${String(i + 11).padStart(2, '0')}:00:00Z`)),
  ];
  const { rows: selected, incomplete } = appointmentsOnAgendaDay(rows, { date, timeZone: 'Pacific/Kiritimati' });
  assert.equal(incomplete, true);
  const at = offset => agendaPage(selected.length, 5, offset).firstRow;
  const ids = offset => selected.slice(at(offset), at(offset) + 5).map(row => row.id);
  assert.deepEqual([0, 5, 10].flatMap(ids), ['utc-minus-12', ...Array.from({ length: 12 }, (_, i) => 'slot-' + i)]);
});

test('Agenda distinguishes attendance, resolution, cancelled and absent appointments', () => {
  const pending = { estado: 'pendiente', episodeAppointment: {} };
  assert.equal(agendaStatus(pending), 'programada');
  assert.equal(agendaStatus({ ...pending, episodeAppointment: { canMarkNoShow: true } }), 'transcurrida');
  assert.equal(agendaStatus({ ...pending, episodeAppointment: { needsResolution: true } }), 'resolucion');
  assert.equal(agendaStatus({ estado: 'cancelada' }), 'cancelada');
  assert.equal(agendaStatus({ estado: 'no asistio' }), 'no asistio');
});

test('Agenda preserves the page anchor on layout changes and locates an exact target on another page', () => {
  assert.deepEqual(agendaPage(37, 10, 10), { page: 1, pageCount: 4, firstRow: 10 });
  assert.deepEqual(agendaPage(37, 5, 10), { page: 2, pageCount: 8, firstRow: 10 });
  assert.deepEqual(agendaPage(37, 5, 0, 26), { page: 5, pageCount: 8, firstRow: 25 });
  assert.deepEqual(agendaPage(9, 5, 35), { page: 1, pageCount: 2, firstRow: 5 });
  assert.deepEqual(agendaPage(0, 5, 35), { page: 0, pageCount: 1, firstRow: 0 });
});

test('The professional dashboard distinguishes unknown documentation from a confirmed zero', () => {
  const active = (documentationPending) => ({ status: 'active', workspace: { documentationPending } });
  assert.deepEqual(agendaDocumentation([active(0), { status: 'prepared' }], false), { pending: 0, unknown: false });
  assert.deepEqual(agendaDocumentation([active(3), { status: 'active' }, active(null)], false), { pending: 3, unknown: true });
  assert.deepEqual(agendaDocumentation([], true), { pending: 0, unknown: true });
});

test('The indicator counts only distinct records and signals incomplete coverage', () => {
  const slot = { id: 'one', estado: 'completada' };
  assert.equal(agendaCounts([slot], false), null);
  assert.deepEqual(agendaCounts([slot, slot], true), { completada: 1 });
  assert.deepEqual(agendaCounts([], true), {});
});
