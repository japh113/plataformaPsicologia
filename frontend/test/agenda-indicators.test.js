import test from 'node:test';
import assert from 'node:assert/strict';
import { agendaCounts, agendaStatus } from '../src/utils/agendaIndicators.js';

test('Agenda distinguishes attendance, resolution, cancelled and absent appointments', () => {
  const pending = { estado: 'pendiente', episodeAppointment: {} };
  assert.equal(agendaStatus(pending), 'programada');
  assert.equal(agendaStatus({ ...pending, episodeAppointment: { canMarkNoShow: true } }), 'transcurrida');
  assert.equal(agendaStatus({ ...pending, episodeAppointment: { needsResolution: true } }), 'resolucion');
  assert.equal(agendaStatus({ estado: 'cancelada' }), 'cancelada');
  assert.equal(agendaStatus({ estado: 'no asistio' }), 'no asistio');
});

test('The indicator counts only distinct records and signals incomplete coverage', () => {
  const slot = { id: 'one', estado: 'completada' };
  assert.equal(agendaCounts([slot], false), null);
  assert.deepEqual(agendaCounts([slot, slot], true), { completada: 1 });
  assert.deepEqual(agendaCounts([], true), {});
});
