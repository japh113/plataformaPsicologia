import { fail, uuid } from './admission.policy.js';
import { validAgendaZone } from './consultation-workspace.js';

export const episodeAgendaWrites = [
  'series-confirm', 'waitlist-add', 'waitlist-priority', 'waitlist-withdraw', 'waitlist-assign', 'set-frequency',
];
export const episodeAgendaOperations = ['series-preview', 'waitlist-window', ...episodeAgendaWrites];

function dateOnly(value) {
  if (typeof value !== 'string' || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const slotKeys = ['date', 'time', 'timeZone'];
const revision = value => Number.isInteger(value) && value >= 0 && value <= 2147483646;
const integerBetween = (value, from, through) => Number.isInteger(value) && value >= from && value <= through;
const position = value => ['first', 'last'].includes(value);
const time = value => typeof value === 'string' && /^([01][0-9]|2[0-3]):00$/.test(value);

function validateSeries(operation, input) {
  const confirm = operation === 'series-confirm';
  const keys = ['action', ...(confirm ? ['proposalToken'] : [])];
  if (confirm && (typeof input.proposalToken !== 'string' || !/^[0-9a-f]{64}$/.test(input.proposalToken))) {
    throw fail('Revisa la propuesta antes de confirmar.');
  }
  if (input.action === 'create') {
    if (!dateOnly(input.through) || !integerBetween(input.everyWeeks, 1, 52)) throw fail('Repetición no válida.');
    return [...keys, ...slotKeys, 'through', 'everyWeeks'];
  }
  if (!['edit', 'cancel'].includes(input.action) || !uuid(input.appointmentId) || !['one', 'future'].includes(input.scope)) {
    throw fail('Alcance de la serie no válido.');
  }
  return [...keys, 'appointmentId', 'scope', ...(input.action === 'edit' ? slotKeys : [])];
}

function validFrequency({ unit, amount }) {
  if (unit === 'per_week') return integerBetween(amount, 1, 7);
  if (unit === 'every_weeks') return integerBetween(amount, 2, 2147483647);
  return [null, 'monthly', 'as_needed'].includes(unit) && amount === null;
}

export function validateEpisodeAgenda(operation, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw fail('Entrada no válida.');
  const write = episodeAgendaWrites.includes(operation);
  const shared = write ? ['confirmed', 'operationId'] : [];
  if (write && (input.confirmed !== true || !uuid(input.operationId))) throw fail('Se requiere una acción expresa.');

  let fields;
  if (operation === 'waitlist-window') {
    fields = ['from', 'through'];
    if (!dateOnly(input.from) || input.through !== input.from) throw fail('Selecciona un día de Agenda.');
  } else if (operation.startsWith('series-')) {
    fields = validateSeries(operation, input);
  } else if (operation === 'set-frequency') {
    fields = ['unit', 'amount', 'expectedRevision'];
    if (!validFrequency(input)) throw fail('Frecuencia no válida.');
  } else if (operation === 'waitlist-add') {
    fields = [...slotKeys, 'position', 'kind'];
    if (!['first', 'follow_up'].includes(input.kind)) throw fail('Selecciona una atención elegible.');
  } else {
    fields = ['entryId', 'expectedRevision', ...(operation === 'waitlist-priority' ? ['position'] : [])];
    if (!uuid(input.entryId)) throw fail('Entrada no válida.');
  }
  if (Object.keys(input).length !== fields.length + shared.length ||
      ![...fields, ...shared].every(key => Object.hasOwn(input, key)) ||
      (fields.includes('date') && (!dateOnly(input.date) || !time(input.time) || !validAgendaZone(input.timeZone))) ||
      (fields.includes('position') && !position(input.position)) ||
      (fields.includes('expectedRevision') && !revision(input.expectedRevision))) throw fail('Entrada no válida.');
}

export function projectWaitlistDay(rows, incomplete) {
  const entries = rows.flatMap(({ id, patientName, entries }) =>
    entries.map(entry => ({ ...entry, assignmentId: id, patientName })));
  entries.sort((a, b) => {
    const chronological = Date.parse(a.startsAt) - Date.parse(b.startsAt);
    if (chronological) return chronological;
    const order = BigInt(a.priority) - BigInt(b.priority);
    return order < 0n ? -1 : order > 0n ? 1 : a.id.localeCompare(b.id);
  });
  const positions = new Map();
  const items = entries.map(({ priority, ...entry }) => {
    if (entry.status !== 'active' || entry.state === 'elapsed') return { ...entry, priority: null };
    const next = (positions.get(entry.startsAt) ?? 0) + 1;
    positions.set(entry.startsAt, next);
    return { ...entry, priority: next };
  });
  return { entries: items, incomplete };
}
