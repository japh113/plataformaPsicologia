import {createHmac, randomUUID} from 'node:crypto';
import env from '../../config/env.js';
import {directoryLocations} from '../professional/directory.catalog.js';
import {binding, configuration, transaction} from './bilateral.service.js';
import {conditionsText, conditionsVersion, fail, fingerprint, openEmail, sealEmail, sha256, uuid} from './bilateral.policy.js';

const places = Object.entries(directoryLocations).flatMap(([state, cities]) => cities.map(city => ({state, city})));
const transitions = new Set(['accept', 'decline', 'cancel', 'withdraw', 'confirm']);
const consent = new Set(['accept', 'confirm']);
const publicId = value => typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);

export const publicRequestsEnabled = () => env.directoryEnabled && process.env.PUBLIC_CARE_REQUESTS_ENABLED === 'true';

export function requirePublicRequests() {
  if (!publicRequestsEnabled()) throw fail('Solicitudes de atención no disponibles.', 404);
  if (process.env.UNIFIED_CARE_ENABLED !== 'true' || process.env.ADMISSION_ENABLED !== 'true') {
    throw fail('El recorrido de atención del ensayo no está configurado.', 503);
  }
  const {key} = configuration();
  return {key, messageKey: createHmac('sha256', key).update('public-care-request-message-v1').digest()};
}

export function publicRequestsConfigured() {
  try { requirePublicRequests(); return true; } catch { return false; }
}

export function validateRequest(op, input, id) {
  if (op === 'list' || op === 'summary') return {};
  if (op === 'create' ? !publicId(id) : !uuid(id)) throw fail('Solicitud no disponible.', 404);
  if (!input || typeof input !== 'object' || Array.isArray(input) || !uuid(input.operationId)) throw fail('Entrada no válida.');
  const allowed = op === 'create' ? ['operationId', 'message'] : ['operationId', 'expectedVersion', 'confirmed',
    ...(consent.has(op) ? ['conditionsVersion', 'conditionsHash'] : [])];
  if (Object.keys(input).some(key => !allowed.includes(key))) throw fail('Entrada no válida.');
  if (op === 'create') {
    const message = input.message === undefined ? '' : input.message;
    if (typeof message !== 'string' || [...message].length > 300 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\p{Surrogate}]/u.test(message)) {
      throw fail('Escribe un mensaje de texto de hasta 300 caracteres.');
    }
    return {operationId: input.operationId, message: message.trim()};
  }
  if (!transitions.has(op) || input.confirmed !== true || !Number.isInteger(input.expectedVersion) ||
      input.expectedVersion < 1 || input.expectedVersion > 2147483647) throw fail('Confirma la acción con el estado vigente.');
  if (consent.has(op) && (input.conditionsVersion !== conditionsVersion || typeof input.conditionsHash !== 'string' ||
      !/^[a-f0-9]{64}$/.test(input.conditionsHash))) throw fail('Las condiciones cambiaron. Recarga la solicitud.', 409);
  return input;
}

const outcomes = {
  verification_required: [403, 'Verifica tu correo y teléfono y completa tus datos de identidad para enviar una solicitud.'],
  attempt_limit: [429, 'Alcanzaste el límite de intentos. Intenta más tarde.'],
  unavailable: [409, 'La solicitud no está disponible en este momento.'],
  conflict: [409, 'El estado cambió. Actualiza la vista antes de decidir.'],
  conditions_changed: [409, 'Las condiciones cambiaron y ya no puedes usar esta solicitud. Actualiza la vista.'],
};

function messageDeadline(expiresAt, coverageUntil) {
  return Math.min(Date.parse(expiresAt), Date.parse(coverageUntil));
}

function requestDTO(row, messageKey, sessionDeadline) {
  const {envelope, messageAccreditedUntil, ...safe} = row;
  if (messageAccreditedUntil) safe.coverageUntil = messageAccreditedUntil;
  if (envelope && Math.min(messageDeadline(row.expiresAt, messageAccreditedUntil), sessionDeadline) > Date.now()) {
    safe.message = openEmail(envelope, row.id, messageKey);
  }
  if (safe.status === 'requested' && safe.actionsAvailable) {
    safe.conditionsText = conditionsText(safe.professionalName);
    safe.conditionsVersion = conditionsVersion;
    safe.conditionsHash = sha256(safe.conditionsText);
  }
  return safe;
}

export async function publicRequestCommand(actor, op, input, id) {
  const {key, messageKey} = requirePublicRequests();
  const body = validateRequest(op, input, id);
  const args = [actor.id, actor.sessionVersion, actor.sessionExpiresAt, op];
  const sessionDeadline = actor.sessionExpiresAt * 1000;
  const p = {id};
  if (op !== 'list' && op !== 'summary') {
    const {message, ...command} = body;
    Object.assign(p, command, {fingerprint: fingerprint({op, id, ...body}, key)});
    if (op === 'create') {
      p.requestId = randomUUID();
      if (message) p.envelope = sealEmail(message, p.requestId, messageKey);
      p.places = places;
    } else if (op === 'confirm') p.agreementId = randomUUID();
  }
  const result = await transaction(async client => {
    if (op !== 'list' && op !== 'summary') {
      const {rows: [{data: context}]} = await client.query('SELECT public.bilateral_request_context($1,$2,$3,$4,$5) AS data', [...args, id]);
      Object.assign(p, binding(context));
      // An unknown target may become visible to a later statement. Do not acquire
      // its account/profile locks after the first context took the bilateral lock.
      if (op === 'create' && context.professional === null) p.id = null;
      if (consent.has(op) && context.requestProfessionalName) p.conditionsText = conditionsText(context.requestProfessionalName);
    }
    const {rows: [{data}]} = await client.query('SELECT public.bilateral_request_command($1,$2,$3,$4,$5::jsonb) AS data', [...args, JSON.stringify(p)]);
    // The SQL authorization and decryption share the transaction's bilateral lock.
    return op === 'list' ? data.map(row => requestDTO(row, messageKey, sessionDeadline)) : data;
  });
  const now = Date.now();
  if (now >= sessionDeadline) throw fail('Sesión no válida. Inicia sesión nuevamente.', 401);
  if (op === 'list') {
    for (const row of result) {
      if (!(messageDeadline(row.expiresAt, row.coverageUntil) > now)) delete row.message;
    }
    return result;
  }
  const outcome = outcomes[result.status];
  if (outcome) throw fail(outcome[1], outcome[0]);
  return result;
}

export function observePublicRequestAccreditation(owner) {
  return transaction(client => client.query('SELECT public.bilateral_observe_accreditation($1)', [owner]));
}
