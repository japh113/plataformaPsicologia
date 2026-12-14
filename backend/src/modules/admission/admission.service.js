import { episodeAgendaOperations, projectWaitlistDay, validateEpisodeAgenda } from './episode-agenda-operations.js';
import { agendaReads, agendaWrites, documentOperations, documentWrites, validAgendaZone, validateWorkspaceInput, workspaceReads } from './consultation-workspace.js';
import { verifyEpisodeRecordContract } from '../../../scripts/episode-record-contract.js';
import pg from 'pg';
import { randomUUID } from 'node:crypto';
import env from '../../config/env.js';
import db from '../../config/db.js';
import { contactDigest } from '../auth/identity.service.js';
import { normalizeEmail,normalizePhone } from '../auth/identity.validation.js';
import { verifyAdmissionContract } from '../../../scripts/admission-contract.js';
import { validate,validateResponses,uuid,fail,fingerprint,encodeQuestionMessage,readQuestionMessage } from './admission.policy.js';
let pool;
// admission_candidates in SQL 014 returns at most this many IDs before role/episode checks.
const admissionCandidateLimit = 100;
export function configuration(){
  if(process.env.ADMISSION_ENABLED!=='true')throw fail('Admisión deshabilitada.',404);
  if(!env.localDevelopment||!['test','development'].includes(env.nodeEnv)||env.verificationDelivery!=='simulated'||!uuid(process.env.EPISODE_TEST_RUN_ID)||
    Buffer.byteLength(process.env.ADMISSION_SECRET||'')<32||[env.jwtSecret,env.verificationSecret,process.env.BILATERAL_SECRET].includes(process.env.ADMISSION_SECRET))throw fail('Protección de admisión no configurada.',503);
  let url;try{url=new URL(process.env.ADMISSION_DATABASE_URL);}catch{throw fail('Destino de admisión no válido.',503);}
  if(!['postgres:','postgresql:'].includes(url.protocol)||!['db','127.0.0.1','localhost'].includes(url.hostname)||!/^\/psicopanel_episode_[a-z0-9_]+$/.test(url.pathname)||[...url.searchParams.keys()].length||!url.username)throw fail('La admisión requiere un destino local aislado.',503);
  return {role:decodeURIComponent(url.username),key:process.env.ADMISSION_SECRET};
}
export async function transaction(operation){
  const config=configuration();
  if(!pool){pool=new pg.Pool({connectionString:process.env.ADMISSION_DATABASE_URL,max:4,connectionTimeoutMillis:5000,application_name:'psicopanel-admission-isolated'});pool.on('error',()=>{});}
  for(let attempt=0;attempt<3;attempt++){
    const client=await pool.connect();let uncertain=true;
    let committing=false;
    try{
      await client.query('BEGIN');uncertain=false;
      await client.query("SET LOCAL statement_timeout='5s'");
      await verifyAdmissionContract(client,config.role,{runtime:true});
      const result=await operation(client);uncertain=true;committing=true;
      await client.query('COMMIT');uncertain=false;return result;
    }catch(error){
      if(!uncertain)try{await client.query('ROLLBACK');}catch{uncertain=true;}
      if(!uncertain&&['40P01','40001'].includes(error.code)&&attempt<2)continue;
      if(committing && (!error.severity || error.severity === 'FATAL' || error.code?.startsWith('08'))) {
        error.outcomeUncertain=true;
      }
      throw error;
    }finally{client.release(uncertain);}
  }
}
export async function closeAdmission(){if(pool){const current=pool;pool=undefined;await current.end();}}
export async function command(actor,op,input={},id){
  validate(op,input);const {key}=configuration();
  if(id&&!uuid(id))throw fail('Recurso no disponible.',404);
  if(!Number.isFinite(actor?.sessionExpiresAt))throw fail('Sesión no válida.',401);
  if(op==='list'){
    const ids=await transaction(async client=>(await client.query('SELECT public.admission_candidates($1,$2,$3) AS data',[actor.id,actor.sessionVersion,actor.sessionExpiresAt])).rows[0].data);
    const rows=[];
    for(const candidate of ids)try{rows.push(await command(actor,'summary',{},candidate));}catch(error){if(error.message!=='admission_missing')throw error;}
    if (ids.length === admissionCandidateLimit) Object.defineProperty(rows, 'incomplete', { value: true });
    return rows;
  }
  const p={...input,...(id?{id}:{}),sessionExpiresAt:actor.sessionExpiresAt,
    fingerprint:fingerprint({op,input,id:id??null},key),newId:randomUUID()};
  return transaction(async client=>{
    if(['record','assess','directed-record','directed-assess'].includes(op))await verifyEpisodeRecordContract(client);
    const execute = async (operation) => (await client.query(
      'SELECT public.admission_command($1,$2,$3,$4::jsonb) AS data',
      [actor.id, actor.sessionVersion, operation, JSON.stringify(p)]
    )).rows[0].data;
    if (op === 'care-context' && actor.role !== 'psychologist') return execute(op);
    const contextOperation = { 'assign-directed':'assign', 'care-start':'assign', 'care-context':'assign',
      'care-send':'submit', 'care-register':'validate' }[op] ?? op;
    const c=(await client.query('SELECT public.admission_context($1,$2,$3,$4::jsonb) AS data',[actor.id,actor.sessionVersion,contextOperation,JSON.stringify(p)])).rows[0].data;
    if(!c.ownRead){
      const phone=normalizePhone(c.phone);
      p.emailDigest=contactDigest('email',normalizeEmail(c.email));p.phoneDigest=phone?contactDigest('sms',phone):null;
    }
    if (op === 'save' || op === 'care-send' || Object.hasOwn(input, 'declarations')) {
      const assigned = await execute('summary');
      validateResponses(input.answers ?? input.declarations, op !== 'save', assigned.templateId);
    }
    if (input.questionId) {
      const detail = await execute('detail');
      const field = op === 'correct' ? 'message' : 'reason';
      p[field] = encodeQuestionMessage(input.questionId, input[field], detail.template);
      delete p.questionId;
    }
    const result = await execute(op);
    if (op === 'detail' && result.corrections) {
      result.corrections = result.corrections.map(entry => readQuestionMessage(entry, 'message', result.template));
    }
    if (op === 'detail' && result.requests) {
      result.requests = result.requests.map(entry => readQuestionMessage(entry, 'reason', result.template));
    }
    return result;
  });
}

const agendaDestination = `SELECT current_database() AS name, inet_server_addr()::text AS address,
  inet_server_port() AS port`;
const consultationFields = {
  status: [],
  interview: [],
  'care-review': ['assignmentVersion', 'documentVersion', 'criteriaVersion', 'operationId'],
  sufficiency: ['assignmentVersion', 'documentVersion', 'criteriaVersion'],
  consent: ['sufficiencyId', 'consentVersion', 'consentHash'],
  withdraw: ['consentId'],
  'revoke-admission': ['assignmentVersion'],
  activate: ['consentId'],
  book: ['date', 'time'],
  complete: ['appointmentId'],
  cancel: ['appointmentId', 'operationId'],
  reschedule: ['appointmentId', 'operationId', 'expectedRevision', 'date', 'time', 'timeZone'],
  'no-show': ['appointmentId', 'operationId', 'expectedRevision'],
  'correct-attendance': ['appointmentId', 'operationId', 'expectedRevision', 'status'],
  'set-agenda-zone': ['operationId', 'timeZone', 'expectedTimeZone'],
  note: ['appointmentId', 'content'],
};

function validateConsultation(operation, input, agenda = false) {
  const fields = Object.hasOwn(consultationFields, operation) && consultationFields[operation];
  const read = ['status', 'interview'].includes(operation);
  const operationId = ['book', 'complete'].includes(operation) && input && Object.hasOwn(input, 'operationId');
  const bookingZone = operation === 'book' && Object.hasOwn(input ?? {}, 'timeZone');
  const cancellationRevision = operation === 'cancel' && agenda;
  const keys = fields && (read ? fields : ['confirmed', ...fields, ...(operationId ? ['operationId'] : []),
    ...(bookingZone ? ['timeZone'] : []), ...(cancellationRevision ? ['expectedRevision'] : [])]);
  if (!keys || typeof input !== 'object' || !input || Array.isArray(input)
    || Object.keys(input).length !== keys.length || !keys.every(key => Object.hasOwn(input, key))
    || (!read && input.confirmed !== true)) throw fail('Entrada no válida.');
  for (const key of ['assignmentVersion', 'documentVersion']) {
    if (keys.includes(key) && (!Number.isInteger(input[key]) || input[key] < 1 || input[key] > 2147483646)) {
      throw fail('Versión no válida.');
    }
  }
  for (const key of ['sufficiencyId', 'consentId', 'appointmentId', 'operationId']) {
    if (keys.includes(key) && !uuid(input[key])) throw fail('Entrada no válida.');
  }
  if (keys.includes('expectedRevision') && (!Number.isInteger(input.expectedRevision) || input.expectedRevision < 0 ||
    input.expectedRevision > 2147483646)) throw fail('Revisión no válida.');
  if (['timeZone', 'expectedTimeZone'].some(key => keys.includes(key) && !validAgendaZone(input[key]))) {
    throw fail('Selecciona una zona horaria IANA válida.');
  }
  if (operation === 'correct-attendance' && !['completed', 'no_show'].includes(input.status)) throw fail('Estado no válido.');
  if (['sufficiency','care-review'].includes(operation) && input.criteriaVersion !== 'fictional-sufficiency-v1') throw fail('Versión no válida.');
  if (operation === 'consent' && (!['fictional-first-consultation-v1', 'fictional-continuing-treatment-v1'].includes(input.consentVersion)
    || typeof input.consentHash !== 'string' || !/^[a-f0-9]{64}$/.test(input.consentHash))) throw fail('Consentimiento no válido.');
  if (operation === 'book' || operation === 'reschedule') {
    const date = typeof input.date === 'string' && /^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(input.date)
      ? new Date(input.date + 'T00:00:00Z') : null;
    if (!date || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== input.date
      || typeof input.time !== 'string' || !/^([01][0-9]|2[0-3]):00$/.test(input.time)) {
      throw fail('Selecciona una fecha válida y una hora exacta.');
    }
  }
  if (operation === 'note' && (typeof input.content !== 'string' || !input.content.trim()
    || input.content.includes(String.fromCharCode(0)) || input.content.length > 10000)) throw fail('Nota no válida.');
}

export async function consultation(actor, operation, input = {}, id) {
  if (process.env.FIRST_CONSULTATION_ENABLED !== 'true') throw fail('Primera consulta deshabilitada.', 404);
  configuration();
  if (!Number.isFinite(actor?.sessionExpiresAt)) throw fail('Sesión no válida.', 401);
  if (!['patient','psychologist'].includes(actor.role)) throw fail('Recurso no disponible.', 404);
  const zoneOperation = ['agenda-zone', 'set-agenda-zone'].includes(operation);
  const blockTwoOperation = episodeAgendaOperations.includes(operation);
  if (blockTwoOperation) validateEpisodeAgenda(operation, input);
  const agendaOperation = blockTwoOperation || zoneOperation || agendaReads.includes(operation) || agendaWrites.includes(operation);
  if ((agendaOperation || documentOperations.includes(operation)) && actor.role !== 'psychologist') throw fail('Recurso no disponible.', 404);
  if (operation === 'set-agenda-zone') validateConsultation(operation, input);
  if (actor.role === 'patient' && operation === 'history-page' && Object.hasOwn(input, 'documentation')) throw fail('Recurso no disponible.', 404);
  if (workspaceReads.includes(operation) || documentWrites.includes(operation)) validateWorkspaceInput(operation, input);
  if (operation === 'withdrawals' && actor.role !== 'patient') throw fail('Recurso no disponible.', 404);
  const clinicalDatabase = new URL(process.env.ADMISSION_DATABASE_URL);
  const { rows: [legacy] } = await db.query(agendaDestination + `, EXISTS (
    SELECT 1 FROM pg_roles r WHERE r.rolname=current_user
      AND NOT (r.rolsuper OR r.rolinherit OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls)
      AND NOT EXISTS(SELECT 1 FROM pg_auth_members m WHERE r.oid IN (m.roleid,m.member))
      AND NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace='public'::regnamespace
        AND starts_with(p.proname,'admission_') AND p.prosecdef AND has_function_privilege(r.oid,p.oid,'EXECUTE'))
      AND NOT EXISTS (SELECT 1 FROM pg_class c WHERE c.relnamespace='public'::regnamespace
        AND c.relkind='r' AND (starts_with(c.relname,'consultation_') OR starts_with(c.relname,'admission_'))
        AND (has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
          OR has_table_privilege(r.oid,c.oid,'DELETE,TRUNCATE,TRIGGER')))
  ) AS isolated, to_regclass('public.consultation_session_notes') IS NOT NULL AS workspace,
    to_regclass('public.consultation_agenda_zones') IS NOT NULL AS agenda,
    to_regclass('public.consultation_waitlist') IS NOT NULL AS agenda_two`);
  if (legacy.name !== clinicalDatabase.pathname.slice(1) || !legacy.isolated) throw fail('Destino de agenda incompatible.', 503);
  if ((blockTwoOperation && !legacy.agenda_two) || (agendaOperation && !legacy.agenda)) throw fail('Recurso no disponible.', 404);
  if (zoneOperation) return consultationZone(actor, input, legacy);

  if (operation === 'withdrawals') {
    return transaction(async client => {
      await ensureConsultationDestination(client, legacy);
      const { rows: [result] } = await client.query(
        'SELECT public.admission_withdrawal_references($1,$2,$3) AS data',
        [actor.id, actor.sessionVersion, actor.sessionExpiresAt]
      );
      return result.data;
    });
  }

  if (legacy.workspace && ['list', 'calendar', 'waitlist-window'].includes(operation)) {
    return consultationBatch(actor, operation, input, legacy);
  }
  if (((workspaceReads.includes(operation) || documentWrites.includes(operation)) && !legacy.workspace)
      || (operation === 'note' && legacy.workspace)) throw fail('Recurso no disponible.', 404);

  if (operation === 'list') {
    const { ids, history } = await transaction(async client => {
      await ensureConsultationDestination(client, legacy);
      const params = [actor.id, actor.sessionVersion, actor.sessionExpiresAt];
      const { rows: [{ continuity }] } = await client.query(`SELECT
        to_regprocedure('public.admission_appointment_history(text,integer,double precision)') IS NOT NULL AS continuity`);
      const candidates = continuity ? 'admission_consultation_candidates' : 'admission_candidates';
      const { rows: [{ data: ids }] } = await client.query(`SELECT public.${candidates}($1,$2,$3) AS data`, params);
      const history = actor.role === 'patient' && continuity
        ? (await client.query('SELECT public.admission_appointment_history($1,$2,$3) AS data', params)).rows[0].data
        : [];
      return { ids, history };
    });
    const rows = [];
    for (const candidate of ids) {
      try {
        const professional = actor.role === 'psychologist';
        rows.push(await consultationCommand(actor, professional ? 'status' : 'summary', {}, candidate, legacy, professional));
      } catch (error) {
        if (error.message !== 'admission_missing') throw error;
      }
    }
    // Live status is revalidated separately. Historical rows carry only the
    // booking projection and cannot make an unavailable attention actionable.
    for (const item of history) {
      const live = rows.find(row => row.id === item.id && row.episodeId === item.episodeId);
      if (!live) rows.push({ ...item, historicalOnly: true });
      else if (live.status !== 'active') live.appointments = item.appointments;
    }
    if (ids.length === admissionCandidateLimit) Object.defineProperty(rows, 'incomplete', { value: true });
    return rows;
  }
  if (!uuid(id)) throw fail('Recurso no disponible.', 404);
  if (!blockTwoOperation && !workspaceReads.includes(operation) && !documentWrites.includes(operation)) validateConsultation(operation, input, legacy.agenda);
  return consultationCommand(actor, operation, input, id, legacy);
}

async function ensureConsultationDestination(client, legacy) {
  const { rows: [agenda] } = await client.query(agendaDestination);
  if (agenda.name !== legacy.name || agenda.address !== legacy.address || agenda.port !== legacy.port) {
    throw fail('Destino de agenda incompatible.', 503);
  }
}

function attachContactDigests(data, context) {
  if (context.ownRead) return;
  const phone = normalizePhone(context.phone);
  data.emailDigest = contactDigest('email', normalizeEmail(context.email));
  data.phoneDigest = phone ? contactDigest('sms', phone) : null;
}

async function consultationBatch(actor, operation, input, legacy) {
  const parameters = [actor.id, actor.sessionVersion, actor.sessionExpiresAt];
  return transaction(async client => {
    await ensureConsultationDestination(client, legacy);
    let rows = [];
    const { rows: [{ data: ids }] } = await client.query(
      'SELECT public.admission_consultation_candidates($1,$2,$3) AS data', parameters);
    const incomplete = ids.length === admissionCandidateLimit;
    const batch = async (op, items) => (await client.query(
      'SELECT public.admission_consultation_batch($1,$2,$3,$4,$5::jsonb) AS data',
      [...parameters, op, JSON.stringify(items)])).rows[0].data;
    if (ids.length) {
      const contexts = await batch('context', ids.map(id => ({ id })));
      const projection = operation === 'calendar' ? 'calendar-window' : operation === 'waitlist-window' ? operation : 'status';
      rows = await batch(projection, contexts.map(context => {
        const request = { ...input, id: context.id };
        attachContactDigests(request, context);
        return request;
      }));
    }
    if (operation === 'waitlist-window') return projectWaitlistDay(rows, incomplete);
    if (actor.role === 'patient') {
      const { rows: [{ data: history }] } = await client.query(
        'SELECT public.admission_consultation_patient_agenda($1,$2,$3,$4::jsonb) AS data',
        [...parameters, JSON.stringify(input)]);
      const live = new Set(rows.map(row => row.id));
      rows.push(...history.filter(row => !live.has(row.id)));
    }
    Object.defineProperties(rows, { incomplete: { value: incomplete }, windowed: { value: true }, agenda: { value: legacy.agenda } });
    return rows;
  });
}

async function consultationZone(actor, input, legacy) {
  const parameters = [actor.id, actor.sessionVersion, actor.sessionExpiresAt];
  const result = await transaction(async client => {
    await ensureConsultationDestination(client, legacy);
    const { rows: [{ data }] } = await client.query(
      'SELECT public.admission_agenda_zone($1,$2,$3,$4::jsonb) AS data', [...parameters, JSON.stringify(input)]);
    return data;
  });
  if (!result.blocked) return result;

  // The schedule guard has been released before taking episode locks. Each
  // result passes the same current authority checks as the episode calendar.
  const byAssignment = new Map();
  const reasons = new Map();
  for (const { id, appointmentId, reason } of result.references.slice(0, 25)) {
    if (!byAssignment.has(id)) byAssignment.set(id, []);
    byAssignment.get(id).push(appointmentId);
    reasons.set(appointmentId, reason);
  }
  const conflicts = await transaction(async client => {
    await ensureConsultationDestination(client, legacy);
    const batch = async (operation, items) => (await client.query(
      'SELECT public.admission_consultation_batch($1,$2,$3,$4,$5::jsonb) AS data',
      [...parameters, operation, JSON.stringify(items)])).rows[0].data;
    const contexts = await batch('context', [...byAssignment.keys()].map(id => ({ id })));
    const rows = await batch('zone-conflicts', contexts.map(context => {
      const request = { id: context.id, appointmentIds: byAssignment.get(context.id) };
      attachContactDigests(request, context);
      return request;
    }));
    return rows.flatMap(row => row.appointments).sort((left, right) => Date.parse(left.startsAt) - Date.parse(right.startsAt));
  });
  return { blocked: true, currentTimeZone: result.currentTimeZone,
    conflicts: conflicts.map(slot => ({ ...slot, reason: reasons.get(slot.id) })),
    incomplete: result.references.length > conflicts.length };
}

async function consultationCommand(actor, operation, input, id, legacy, professionalList = false) {
  const data = { ...input, id, sessionExpiresAt: actor.sessionExpiresAt };
  if (legacy.workspace && operation === 'status') data.includeActivity = true;
  if (operation === 'care-review' || documentWrites.includes(operation)) {
    data.fingerprint = fingerprint({ operation, input, id }, configuration().key);
  }
  return transaction(async client => {
    await ensureConsultationDestination(client, legacy);
    if (operation === 'history-page' && actor.role === 'patient') {
      const { rows: [{ data: page }] } = await client.query(
        'SELECT public.admission_consultation_patient_agenda($1,$2,$3,$4::jsonb) AS data',
        [actor.id, actor.sessionVersion, actor.sessionExpiresAt, JSON.stringify(data)]);
      return page;
    }
    const contextOperation = ['withdraw', 'cancel'].includes(operation) ? 'detail' : 'consultation';
    const { rows: [context] } = await client.query(
      'SELECT public.admission_context($1,$2,$3,$4::jsonb) AS data',
      [actor.id, actor.sessionVersion, contextOperation, JSON.stringify(data)]
    );
    attachContactDigests(data, context.data);
    const { rows: [result] } = await client.query(
      // Project only operational fields before returning anything from PostgreSQL.
      professionalList
        ? `SELECT CASE WHEN data->'resolutionOnly' = 'true'::jsonb THEN data ELSE
          jsonb_build_object('id', data->'id', 'episodeId', data->'episodeId',
            'professionalName', data->'professionalName', 'status', data->'status',
            'admissionVersion', data->'admissionVersion', 'documentVersion', data->'documentVersion',
            'sufficiencyConfirmed', jsonb_typeof(data->'sufficiencyId')='string',
            'consentAccepted', data->'consentAccepted',
            'consentWithdrawn', jsonb_typeof(data->'consentId')='string' AND data->'consentAccepted'='false'::jsonb,
            'hasAppointment', jsonb_typeof(data->'appointment')='object',
            'appointmentSlot', CASE WHEN jsonb_typeof(data->'appointment')='object' THEN jsonb_build_object(
              'date', data#>'{appointment,date}', 'time', data#>'{appointment,time}', 'status', data#>'{appointment,status}'
            ) ELSE NULL END) || CASE WHEN data ? 'appointments' THEN
              jsonb_build_object('appointments', data->'appointments', 'patientName', data->'patientName') ELSE '{}'::jsonb END END AS data
            FROM public.admission_consultation($1,$2,$3,$4::jsonb) AS data`
        : 'SELECT public.admission_consultation($1,$2,$3,$4::jsonb) AS data',
      [actor.id, actor.sessionVersion, operation, JSON.stringify(data)]
    );
    return result.data;
  });
}
