import test from 'node:test';
import assert from 'node:assert/strict';
import { agendaCounts, agendaDocumentation, agendaPage, agendaStatus } from '../src/utils/agendaIndicators.js';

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
