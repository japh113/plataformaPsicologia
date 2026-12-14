import { fail, uuid } from './admission.policy.js';

export const documentWrites = ['save-session-draft', 'finalize-session-note', 'add-session-addendum'];
export const documentOperations = ['session-documentation', ...documentWrites];
export const agendaWrites = ['reschedule', 'no-show', 'correct-attendance'];
export const agendaReads = ['slots', 'agenda-history'];
export const workspaceReads = ['session-documentation', 'history-page', 'calendar', ...agendaReads];

const documentFields = ['evolution', 'interventions', 'observations', 'plan'];
const invalid = () => fail('Entrada no válida.');
const validText = (value, max) => typeof value === 'string' && value.length <= max && !value.includes('\0');

function dateOnly(value) {
  if (typeof value !== 'string' || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) throw invalid();
  const day = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== value) throw invalid();
  return day.getTime();
}

export function validateWorkspaceInput(operation, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalid();
  if (operation === 'slots') {
    if (Object.keys(input).some(key => !['date', 'appointmentId'].includes(key)) ||
      (Object.hasOwn(input, 'appointmentId') && !uuid(input.appointmentId))) throw invalid();
    dateOnly(input.date);
    return;
  }
  if (operation === 'calendar' || operation === 'history-page') {
    const range = ['from', 'through'];
    const keys = operation === 'calendar' ? range : [
      ...range, 'view', 'status', 'documentation', 'beforeStart', 'beforeId', 'limit',
    ];
    if (Object.keys(input).some(key => !keys.includes(key) || typeof input[key] !== 'string')) throw invalid();
    const from = input.from === undefined ? null : dateOnly(input.from);
    const through = input.through === undefined ? null : dateOnly(input.through);
    if (from !== null && through !== null && from > through) throw invalid();
    if (operation === 'calendar') {
      if (from === null || through === null || through - from > 62 * 86400000) throw invalid();
      return;
    }
    if ((input.view !== undefined && !['upcoming', 'recent', 'history'].includes(input.view)) ||
      (input.status !== undefined && !['pending', 'completed', 'cancelled', 'no_show'].includes(input.status)) ||
      (input.documentation !== undefined && !['pending', 'draft', 'finalized', 'original'].includes(input.documentation)) ||
      (input.limit !== undefined && !/^(?:[1-9]|1[0-9]|2[0-5])$/.test(input.limit)) ||
      ((input.beforeId === undefined) !== (input.beforeStart === undefined)) ||
      (input.beforeId !== undefined && (!uuid(input.beforeId) || input.beforeStart.length > 40 ||
        !/^\d{4}-\d{2}-\d{2}T/.test(input.beforeStart) || !Number.isFinite(Date.parse(input.beforeStart))))) throw invalid();
    return;
  }
  if (['session-documentation', 'agenda-history'].includes(operation)) {
    if (Object.keys(input).length !== 1 || !uuid(input.appointmentId)) throw invalid();
    return;
  }
  const addendum = operation === 'add-session-addendum';
  const keys = ['confirmed', 'appointmentId', 'operationId', 'expectedRevision', ...(addendum ? ['reason', 'content'] : ['fields'])];
  if (Object.keys(input).length !== keys.length || !keys.every(key => Object.hasOwn(input, key)) ||
    input.confirmed !== true || !uuid(input.operationId) || !uuid(input.appointmentId) ||
    !Number.isInteger(input.expectedRevision) || input.expectedRevision < 0 || input.expectedRevision > 2147483646) throw invalid();
  if (addendum) {
    if (!validText(input.reason, 400) || !input.reason.trim() || !validText(input.content, 4000) || !input.content.trim()) throw invalid();
  } else if (!input.fields || typeof input.fields !== 'object' || Object.keys(input.fields).length !== documentFields.length ||
    !documentFields.every(key => Object.hasOwn(input.fields, key) && validText(input.fields[key], 4000)) ||
    (operation === 'finalize-session-note' && !documentFields.some(key => input.fields[key].trim()))) {
    throw invalid();
  }
}

export function validAgendaZone(value) {
  if (typeof value !== 'string' || value.length > 80 ||
    !/^(?:UTC|[A-Za-z_+-]+(?:\/[A-Za-z0-9_+-]+)+)$/.test(value)) return false;
  try {
    new Intl.DateTimeFormat('es-MX', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
