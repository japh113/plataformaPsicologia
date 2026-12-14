import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { request } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import jwt from 'jsonwebtoken';
import pg from 'pg';
import app from '../src/app.js';
import db from '../src/config/db.js';
import env from '../src/config/env.js';
import { createSandboxDatabase, installBaseline } from '../scripts/episode-sandbox.js';
import { installConsultationSandbox } from '../scripts/admission-directed-sandbox.js';
import { bilateralFixture } from '../scripts/bilateral-sandbox.js';
import { command as bilateral, processQueue, closeBilateral } from '../src/modules/bilateral/bilateral.service.js';
import { command as admission, closeAdmission } from '../src/modules/admission/admission.service.js';
import { conditionsVersion, conditionsText, sha256, declarationVersion } from '../src/modules/bilateral/bilateral.policy.js';
import { contactDigest } from '../src/modules/auth/identity.service.js';
import { migrate } from '../scripts/episode-migration.js';

const actor = id => ({ id, sessionVersion: 0, sessionExpiresAt: Math.floor(Date.now() / 1000) + 3600 });
const action = () => ({ operationId: randomUUID(), confirmed: true });
const answers = { reason: 'Ensayo ficticio', context: 'Contexto de la prueba' };
const neutral = { success: false, message: 'El turno solicitado no está disponible.' };

test('025: continuation and shared agenda over HTTP and PostgreSQL', {
  skip: process.env.RUN_EPISODE_INTEGRATION !== 'true',
}, async t => {
  assert.equal(env.nodeEnv, 'test');
  assert.equal(env.localDevelopment, true);
  assert.equal(env.dbHost, 'db');
  assert.equal(env.databaseUrl, '');
  assert.match(process.env.EPISODE_TEST_RUN_ID || '', /^[a-f0-9-]{36}$/);
  const control = new pg.Client({ host: 'db', database: 'psicopanel_integrity_test', user: env.dbUser, password: env.dbPassword });
  await control.connect();
  const database = 'psicopanel_episode_agenda_' + randomUUID().replaceAll('-', '');
  let client, server, pool, restricted, barrier;
  const original = { query: db.query, getClient: db.getClient };
  try {
    client = await createSandboxDatabase(control, database);
    await installBaseline(client);
    const options = await installConsultationSandbox(client, database, { continuity: true });
    const ledger = (await client.query('SELECT * FROM psicopanel_schema_migrations ORDER BY version')).rows;
    assert.equal(ledger.length, 25);
    assert.equal((await migrate(client, options)).status, 'already-applied');
    assert.deepEqual((await client.query('SELECT * FROM psicopanel_schema_migrations ORDER BY version')).rows, ledger);
    await bilateralFixture(client);
    await client.query(`INSERT INTO psychologist_availability_blocks(psychologist_user_id,weekday,start_time,end_time)
      SELECT id,weekday,'08:00','18:00' FROM users CROSS JOIN generate_series(0,6) AS weekday
      WHERE users.id IN ('bp1','bp2','bp3','bp4')`);
    pool = new pg.Pool({ host: 'db', database, user: options.consultationLegacyRole, password: 'disposable_consultation_legacy' });
    db.query = (statement, params) => pool.query(statement, params);
    db.getClient = () => pool.connect();
    Object.assign(process.env, {
      BILATERAL_ENABLED: 'true',
      BILATERAL_SECRET: 'isolated-consultation-bilateral-key-at-least-32-bytes',
      BILATERAL_DATABASE_URL: `postgres://${options.bilateralClientRole}:disposable_bilateral_roles@db:5432/${database}`,
      ADMISSION_ENABLED: 'true',
      ADMISSION_SECRET: 'isolated-consultation-admission-key-at-least-32-bytes',
      ADMISSION_DATABASE_URL: `postgres://${options.admissionClientRole}:disposable_admission_roles@db:5432/${database}`,
      FIRST_CONSULTATION_ENABLED: 'true',
      UNIFIED_CARE_ENABLED: 'true',
    });
    restricted = new pg.Client({ connectionString: process.env.ADMISSION_DATABASE_URL });
    await restricted.connect();
    server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));

    let localAddress = '127.0.0.1';
    function http(userId, path, payload, method = payload ? 'POST' : 'GET', sessionToken) {
      const token = sessionToken ?? jwt.sign({ sub: userId, sv: 0 }, env.jwtSecret, { expiresIn: '1h' });
      const url = 'http://127.0.0.1:' + server.address().port + '/api' + path;
      const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
      return new Promise((resolve, reject) => {
        const call = request(url, { method, headers, localAddress }, async response => {
          try {
            let body = '';
            for await (const chunk of response) body += chunk;
            resolve({ status: response.statusCode, body: JSON.parse(body) });
          } catch (error) {
            reject(error);
          }
        });
        call.on('error', reject);
        call.end(payload ? JSON.stringify(payload) : undefined);
      });
    }
    function consult(id, assignment, operation, payload, sessionToken) {
      if (['book','complete','cancel'].includes(operation)) payload = { operationId: randomUUID(), ...payload };
      const path = '/admissions/consultations/' + assignment.id;
      return operation ? http(id, path + '/' + operation, { ...payload, confirmed: true },'POST',sessionToken)
        : http(id,path,undefined,'GET',sessionToken);
    }
    async function ownStatus(id, assignment, sessionToken) {
      const result = await consult(id, assignment, undefined, undefined, sessionToken);
      assert.equal(result.status, 200, JSON.stringify(result.body));
      return result.body.data;
    }
    async function expectOk(id, assignment, operation, payload) {
      const result = await consult(id, assignment, operation, payload);
      assert.equal(result.status, 200, JSON.stringify(result.body));
      assert.equal(result.body.data.saved, true);
      return result.body.data;
    }
    async function link(psy, pac) {
      const reference = (await bilateral(actor(psy), 'professional-reference', { operationId: randomUUID() })).reference;
      const recipient = (await bilateral(actor(pac), 'recipient-reference', { ...action(), professionalReference: reference })).reference;
      const receipt = await bilateral(actor(psy), 'issue', {
        operationId: randomUUID(), declared: true, proposed: true, recipientReference: recipient, email: pac + '@bilateral.invalid',
        conditionsVersion, conditionsHash: sha256(conditionsText('Profesional ficticio ' + psy)), declarationVersion,
      });
      await processQueue();
      const invitation = (await bilateral(actor(pac), 'received')).find(item => item.id === receipt.receiptId);
      assert.ok(invitation,'The fictional bilateral invitation must have been delivered');
      const { agreementId } = await bilateral(actor(pac), 'accept', {
        ...action(), expectedVersion: invitation.version, conditionsVersion, conditionsHash: invitation.conditionsHash,
      }, invitation.id);
      return { agreementId, receiptId: receipt.receiptId };
    }
    async function prepare(psy, pac, directed = false, agreement) {
      const { agreementId, receiptId } = agreement ?? await link(psy, pac);
      const { episodeId } = await admission(actor(psy), 'prepare', { ...action(), agreementId });
      const { id } = await admission(actor(psy), directed ? 'assign-directed' : 'assign', {
        ...action(), agreementId, episodeId, templateId: 'fictional-adult-v1',
      });
      const detail = () => admission(actor(pac), 'detail', {}, id);
      const perform = async (who, operation, input) => admission(actor(who), operation, {
        ...action(), expectedVersion: (await detail()).version, ...input,
      }, id);
      const terms = await detail();
      await perform(pac, 'accept', { consentVersion: terms.consentVersion, consentHash: terms.consentHash });
      if (directed) {
        await perform(psy, 'directed-attest');
        await perform(psy, 'directed-document', { expectedDocumentRevision: 0, declarations: answers });
        await perform(psy, 'directed-validate', { episodeId, documentRevision: 1 });
      } else {
        await perform(pac, 'save', { expectedRevision: 0, answers });
        await perform(pac, 'submit', { expectedRevision: 1 });
        await perform(psy, 'validate', { episodeId, submission: 1 });
      }
      return { id, episodeId, agreementId, receiptId, psy, pac, perform };
    }
    async function declare(assignment) {
      const status = await ownStatus(assignment.psy, assignment);
      await expectOk(assignment.psy, assignment, 'sufficiency', {
        assignmentVersion: status.admissionVersion, documentVersion: status.documentVersion, criteriaVersion: status.criteriaVersion,
      });
      return ownStatus(assignment.pac, assignment);
    }
    async function accept(assignment, status) {
      await expectOk(assignment.pac, assignment, 'consent', {
        sufficiencyId: status.sufficiencyId, consentVersion: status.consentVersion, consentHash: status.consentHash,
      });
      return ownStatus(assignment.psy, assignment);
    }
    barrier = new pg.Client({ host:'db', database, user:env.dbUser, password:env.dbPassword });
    await barrier.connect();
    const { rows: [clock] } = await client.query(`SELECT
      ((clock_timestamp() AT TIME ZONE 'America/Los_Angeles')::date-1)::text AS past,
      ((clock_timestamp() AT TIME ZONE 'America/Los_Angeles')::date+30)::text AS base`);
    const date = offset => new Date(Date.parse(clock.base+'T00:00:00Z')+offset*86400000).toISOString().slice(0,10);
    const e1 = await prepare('bp1', 'bq1');
    const e2 = await prepare('bp2', 'bq1', true);
    const e3 = await prepare('bp3', 'bq2');
    const e4 = await prepare('bp4', 'bq3', true);
    const e5 = await prepare('bp3', 'bq6');
    await client.query("INSERT INTO psychologist_patient_access(psychologist_user_id,patient_id) VALUES ('bp1','bq4'),('bp2','bq4')");
    const book = (e, day, time, input={}) => consult(e.psy,e,'book',{ date:day,time,...input });
    const okBook = (e, day, time) => expectOk(e.psy,e,'book',{ date:day,time });
    const history = async (e) => {
      const response = await http(e.pac,'/admissions/consultations');
      assert.equal(response.status,200, JSON.stringify(response.body));
      return response.body.data.find(row => row.id === e.id);
    };
    let first;
    const completed = async (e,time) => {
      const slot = await okBook(e,clock.past,time);
      await expectOk(e.psy,e,'complete',{ appointmentId:slot.appointmentId });
      return slot.appointmentId;
    };

    await t.test('prospective consent covers a first consultation and repeatable sessions in both admission modalities', async () => {
      for (const e of [e1,e2,e4,e5]) {
        const terms = await declare(e);
        assert.equal(terms.consentVersion,'fictional-continuing-treatment-v1');
        const accepted = await accept(e,terms);
        await expectOk(e.psy,e,'activate',{ consentId:accepted.consentId });
      }
      const preview = await declare(e3);
      const limited = 'Ensayo ficticio individual. Consentimiento limitado a una primera cita y un original privado.';
      const {rows:[legacy]} = await client.query(`INSERT INTO consultation_consents
        (sufficiency_id,assignment_id,episode_id,account_id,professional_id,version,terms,terms_hash)
        VALUES ($1,$2,$3,$4,$5,'fictional-first-consultation-v1',$6,encode(sha256(convert_to($6,'UTF8')),'hex')) RETURNING id`,
      [preview.sufficiencyId,e3.id,e3.episodeId,e3.pac,e3.psy,limited]);
      await expectOk(e3.psy,e3,'activate',{ consentId:legacy.id });
      assert.equal((await ownStatus(e3.pac,e3)).consentTerms,limited);
      await completed(e3,'08:00');
      assert.equal((await book(e3,date(0),'09:00')).status,409);

      first = await completed(e1,'09:00');
      await completed(e2,'10:00');
      for (const e of [e1,e2]) {
        const time = e === e1 ? '10:00' : '11:00';
        await okBook(e,date(0),time);
        await okBook(e,date(1),time);
        const records = (await history(e)).appointments;
        assert.deepEqual(records.map(r => [r.kind,r.status]), [
          ['first','completed'], ['follow_up','pending'], ['follow_up','pending'],
        ]);
        assert.equal(new Set(records.map(r => r.id)).size,3);
        assert.ok(records.every(r => r.durationMinutes===60 && r.timeZone==='America/Los_Angeles' && Date.parse(r.startsAt)));
        assert.equal(Object.hasOwn(await history(e),'patientName'),false);
        assert.equal((await consult(e.psy,e,'complete',{ appointmentId:records[1].id })).status,409);
        assert.equal((await book(e,date(0),'14:00')).status,409);
      }
      await expectOk(e1.psy,e1,'note',{ appointmentId:first,content:'Original ficticio conservado' });
      const detail = await ownStatus(e1.psy,e1);
      assert.equal(detail.note.content,'Original ficticio conservado');
      assert.equal((await consult(e1.psy,e1,'note',{ appointmentId:detail.appointments[1].id,content:'Fuera de alcance' })).status,409);
    });

    await t.test('cancel and replace a first booking in place in the episode; exact actor, stable IDs and neutral privacy', async () => {
      const cancelled = (await okBook(e4,date(2),'10:00')).appointmentId;
      assert.equal((await consult(e1.pac,e4,'cancel',{ appointmentId:cancelled })).status,404);
      assert.equal((await consult(e4.psy,e4,'complete',{ appointmentId:cancelled })).status,409);
      await expectOk(e4.pac,e4,'cancel',{ appointmentId:cancelled });
      const replacement = (await okBook(e4,date(2),'10:00')).appointmentId;
      assert.notEqual(replacement,cancelled);
      await expectOk(e4.psy,e4,'cancel',{ appointmentId:replacement });
      const { rows } = await client.query(`SELECT id,status,cancelled_by,episode_id::text FROM consultation_appointments
        WHERE id IN ($1,$2) ORDER BY created_at`,[cancelled,replacement]);
      assert.deepEqual(rows.map(r=>[r.id,r.status,r.cancelled_by,r.episode_id]), [
        [cancelled,'cancelled',e4.pac,e4.episodeId], [replacement,'cancelled',e4.psy,e4.episodeId],
      ]);
      const next = await okBook(e4,date(2),'10:00');
      assert.deepEqual((await history(e4)).appointments.map(r=>r.id).sort(),[cancelled,replacement,next.appointmentId].sort());
      assert.doesNotMatch(JSON.stringify((await http(e1.pac,'/admissions/consultations')).body),new RegExp(cancelled+'|'+replacement+'|Original ficticio'));
      assert.equal((await http('bil-support','/admissions/consultations')).status,404);
      await assert.rejects(pool.query('SELECT * FROM consultation_appointments'), { code:'42501' });
      await assert.rejects(restricted.query('SELECT * FROM consultation_appointments'), { code:'42501' });
      await assert.rejects(pool.query("SELECT public.admission_appointment_history('bq1',0,9999999999)"), { code:'42501' });
    });

    await t.test('server rejects ambiguous and missing clinical hours', async () => {
      assert.equal((await book(e1,'2030-03-10','02:00')).status,400);
      assert.equal((await book(e1,'2030-11-03','01:00')).status,400);
      const { rows: [times] } = await client.query(`SELECT
        extract(epoch FROM consultation_schedule_instant('2030-03-10','03:00')
          -consultation_schedule_instant('2030-03-10','01:00')) AS elapsed`);
      assert.equal(Number(times.elapsed),3600);
    });

    async function waitForBlocked(minimum) {
      const deadline = performance.now()+3000;
      do {
        const { rows: [state] } = await client.query(`SELECT count(*)::int AS n FROM pg_stat_activity
          WHERE datname=current_database() AND cardinality(pg_blocking_pids(pid))>0`);
        if (state.n>=minimum) return;
        await delay(10);
      } while (performance.now()<deadline);
      assert.fail('Expected the captured PostgreSQL blocker before releasing the schedule');
    }
    async function ordered(one,two) {
      await barrier.query('BEGIN');
      await barrier.query('SELECT public.consultation_acquire_schedule()');
      const outcomes = [];
      let observation;
      try {
        outcomes.push(one());
        await waitForBlocked(1);
        outcomes.push(two());
        await waitForBlocked(2);
      } catch (error) {
        observation = error;
      } finally {
        await barrier.query('ROLLBACK');
      }
      const results = await Promise.all(outcomes);
      assert.ok(!observation, observation?.message + ' · HTTP ' + results.map(result => result.status).join(', '));
      return results;
    }

    await t.test('shared guard serializes disjoint episodes, overlapping episodes and legacy slot writers in both orders', async () => {
      function legacy(day, time, extra={}) {
        return http('bp1','/appointments',{ patientId:'bq4', scheduledDate:day, scheduledTime:time, ...extra });
      }
      for (const reverse of [false,true]) {
        const day = date(reverse?5:4);
        const actions = [() => book(e1,day,'10:00'),() => book(e2,day,'10:00')];
        if (reverse) actions.reverse();
        assert.deepEqual((await ordered(...actions)).map(r=>r.status),[200,409]);
        assert.equal((await book(reverse?e1:e2,day,'11:00')).status,200);

        const mixedDay = date(reverse?7:6);
        const mixed = [() => book(e1,mixedDay,'10:00'),() => legacy(mixedDay,'10:00')];
        if (reverse) mixed.reverse();
        const outcomes = await ordered(...mixed);
        assert.deepEqual(outcomes.map(r=>r.status),[reverse?201:200,409]);
        assert.deepEqual(outcomes[1].body,neutral);

        const moveDay=date(reverse?9:8);
        const original=await legacy(moveDay,'12:00');
        assert.equal(original.status,201);
        const move = () => http('bp1','/appointments/'+original.body.data.id,{ scheduledTime:'10:00' },'PATCH');
        const moves=[() => book(e1,moveDay,'10:00'),move];
        if (reverse) moves.reverse();
        assert.deepEqual((await ordered(...moves)).map(r=>r.status),[200,409]);

        const seriesDay=date(reverse?19:11);
        const seriesEnd=date(reverse?26:18);
        const series=[() => book(e1,seriesEnd,'10:00'),() => legacy(seriesDay,'10:00',{ recurrence:{ frequency:'weekly',endDate:seriesEnd } })];
        if (reverse) series.reverse();
        assert.deepEqual((await ordered(...series)).map(r=>r.status),[reverse?201:200,409]);
        const { rows: [n] } = await client.query('SELECT count(*)::int AS n FROM appointments WHERE patient_id=\'bq4\' AND scheduled_date IN ($1,$2)',[seriesDay,seriesEnd]);
        assert.equal(n.n,reverse?2:0);

        const editStart=date(reverse?43:35);
        const editEnd=date(reverse?50:42);
        const existing=await legacy(editStart,'12:00',{ recurrence:{ frequency:'weekly',endDate:editEnd } });
        assert.equal(existing.status,201);
        const edit=() => http('bp1','/appointments/'+existing.body.data.id,{
          scheduledTime:'10:00', recurrenceEditScope:'future',
        },'PATCH');
        const edits=[() => book(e1,editEnd,'10:00'),edit];
        if (reverse) edits.reverse();
        assert.deepEqual((await ordered(...edits)).map(r=>r.status),[200,409]);
        const { rows: occurrences } = await client.query(`SELECT to_char(scheduled_time,'HH24:MI') AS time FROM appointments
          WHERE recurrence_group_id=$1 ORDER BY scheduled_date`,[existing.body.data.recurrenceGroupId]);
        assert.deepEqual(occurrences.map(r=>r.time),reverse?['10:00','10:00']:['12:00','12:00']);
      }
    });

    await t.test('exception changes and cancellation serialize with booking; unchanged withdrawals need no approval', async () => {
      for (const reverse of [false,true]) {
        const day=date(reverse?32:31);
        const exception=() => http('bp1','/availability/me/exceptions/'+day,{ isUnavailable:true,blocks:[] },'PUT');
        const ops=[() => book(e1,day,'10:00'),exception];
        if (reverse) ops.reverse();
        assert.deepEqual((await ordered(...ops)).map(r=>r.status),[200,409]);

        const weeklyDay=date(reverse?55:54);
        const weekday=new Date(weeklyDay+'T00:00:00Z').getUTCDay();
        const entries=Array.from({ length:7 },(_,index)=>({ weekday:index,
          blocks:[{ startTime:index===weekday?'09:00':'08:00',endTime:'18:00' }],
        }));
        const weekly=[() => book(e1,weeklyDay,'08:00'),() => http('bp1','/availability/me',{ entries },'PUT')];
        if (reverse) weekly.reverse();
        assert.deepEqual((await ordered(...weekly)).map(r=>r.status),[200,409]);
      }
      const day = date(33);
      const previous=(await okBook(e1,day,'10:00')).appointmentId;
      const pair=await ordered(() => consult(e1.pac,e1,'cancel',{ appointmentId:previous }),() => book(e1,day,'10:00'));
      assert.deepEqual(pair.map(r=>r.status),[200,200]);
      assert.notEqual(pair[1].body.data.appointmentId,previous);
      const stillPending=(await okBook(e1,date(36),'10:00')).appointmentId;
      const reverse=await ordered(() => book(e1,date(36),'10:00'),
        () => consult(e1.psy,e1,'cancel',{ appointmentId:stillPending }));
      assert.deepEqual(reverse.map(r=>r.status),[409,200]);
      const competing=(await okBook(e1,date(37),'10:00')).appointmentId;
      const resolution=await ordered(() => consult(e1.psy,e1,'complete',{ appointmentId:competing }),
        () => consult(e1.pac,e1,'cancel',{ appointmentId:competing }));
      assert.deepEqual(resolution.map(r=>r.status),[409,200]);
      const active=await ownStatus(e1.pac,e1);
      const outcome=await ordered(() => consult(e1.pac,e1,'withdraw',{ consentId:active.consentId }),() => book(e1,date(34),'10:00'));
      assert.deepEqual(outcome.map(r=>r.status),[200,404]);
      const entries=(await history(e1)).appointments;
      assert.equal(entries.find(a=>a.id===first).status,'completed');
      assert.ok(entries.filter(a=>a.kind==='follow_up').every(a=>a.status==='cancelled'));
      assert.equal((await history(e2)).appointments.filter(a=>a.status==='pending').length>0,true);
      const { rows: [note] } = await client.query('SELECT content FROM consultation_notes WHERE appointment_id=$1',[first]);
      assert.equal(note.content,'Original ficticio conservado');
    });

    await t.test('lost commit acknowledgement is reconciled by a reauthorized exact replay', async () => {
      const operationId=randomUUID();
      const originalQuery=pg.Client.prototype.query;
      let lost=false;
      pg.Client.prototype.query=async function(query,...args) {
        if (!lost && this.connectionParameters.application_name==='psicopanel-admission-isolated' && query==='COMMIT') {
          lost=true;
          await originalQuery.call(this,query,...args);
          throw Object.assign(new Error('Synthetic lost COMMIT acknowledgement'),{ code:'ECONNRESET' });
        }
        return originalQuery.call(this,query,...args);
      };
      try {
        const uncertain=await book(e2,date(38),'15:00',{ operationId });
        assert.equal(uncertain.status,503);
        assert.equal(uncertain.body.code,'AGENDA_RESULT_UNKNOWN');
      } finally {
        pg.Client.prototype.query=originalQuery;
      }
      const replay=await book(e2,date(38),'15:00',{ operationId });
      assert.equal(replay.status,200,JSON.stringify(replay.body));
      assert.equal((await book(e2,date(39),'15:00',{ operationId })).status,409);
      const { rows: [written] }=await client.query("SELECT count(*)::int AS n FROM consultation_appointments WHERE episode_id=$1 AND scheduled_date=$2",[e2.episodeId,date(38)]);
      assert.equal(written.n,1);

      const status=await ownStatus(e2.psy,e2);
      assert.equal(status.status,'active');
      const unlink=()=>http(e2.pac,'/bilateral-invitations/'+e2.agreementId+'/unlink',{ ...action(),expectedVersion:1 });
      const pair=await ordered(() => book(e2,date(39),'15:00'),unlink);
      assert.deepEqual(pair.map(r=>r.status),[200,200]);
      assert.equal((await book(e2,date(38),'15:00',{ operationId })).status,404);
      const retained=await history(e2);
      assert.equal(retained.historicalOnly,true);
      assert.ok(retained.appointments.some(a=>a.id===replay.body.data.appointmentId&&a.status==='cancelled'));
      assert.ok(retained.appointments.some(a=>a.id===pair[0].body.data.appointmentId&&a.status==='cancelled'));
      assert.equal((await consult(e2.psy,e2)).status,404);
      assert.ok(!(await http(e2.psy,'/admissions/consultations')).body.data.some(a=>a.id===e2.id));
    });

    await t.test('suspended professional cannot operate; patient can cancel only the exact future appointment', async () => {
      const slot=(await history(e4)).appointments.find(a=>a.status==='pending');
      await client.query("UPDATE psychologist_profiles SET approval_status='suspended' WHERE user_id=$1",[e4.psy]);
      assert.ok([401,403,404].includes((await consult(e4.psy,e4,'cancel',{ appointmentId:slot.id })).status));
      assert.equal((await consult(e4.pac,e4)).status,404);
      assert.equal((await history(e4)).historicalOnly,true);
      assert.equal((await consult(e4.pac,e4,'cancel',{ appointmentId:first })).status,404);
      await expectOk(e4.pac,e4,'cancel',{ appointmentId:slot.id });
      await expectOk(e4.pac,e4,'withdraw',{
        consentId:(await http(e4.pac,'/admissions/consultations/withdrawals')).body.data[0].consentId,
      });
      assert.equal((await history(e4)).appointments.find(a=>a.id===slot.id).status,'cancelled');
    });

    await t.test('revoked admission exposes only unresolved future slots to the currently eligible professional', async () => {
      const firstCompleted=await completed(e5,'12:00');
      await expectOk(e5.psy,e5,'note',{ appointmentId:firstCompleted,content:'Original ficticio del episodio revocado' });
      // Follow-ups cannot be booked in the past. Provision two already elapsed
      // fixtures through the isolated owner and complete only one via HTTP.
      const { rows:[owner] }=await client.query(`SELECT proowner::regrole::text AS name FROM pg_proc
        WHERE oid='public.admission_consultation(text,integer,text,jsonb)'::regprocedure`);
      await client.query('BEGIN');
      let elapsed;
      try {
        await client.query("SELECT set_config('role',$1,true)",[owner.name]);
        ({ rows:elapsed }=await client.query(`INSERT INTO public.consultation_appointments
          (episode_id,patient_id,professional_id,scheduled_date,scheduled_time,kind,schedule_timezone,starts_at)
          SELECT $1,$2,$3,d,time '12:00','follow_up','America/Los_Angeles',
            public.consultation_schedule_instant(d,time '12:00')
          FROM (VALUES ($4::date-2),($4::date-1)) AS fixture(d) RETURNING id,scheduled_date::text`,
        [e5.episodeId,e5.pac,e5.psy,clock.past]));
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
      elapsed.sort((left,right)=>left.scheduled_date.localeCompare(right.scheduled_date));
      await expectOk(e5.psy,e5,'complete',{ appointmentId:elapsed[0].id });
      const cancelled=(await okBook(e5,date(60),'10:00')).appointmentId;
      await expectOk(e5.pac,e5,'cancel',{ appointmentId:cancelled });
      const pending=(await okBook(e5,date(61),'10:00')).appointmentId;
      const anotherPending=(await okBook(e5,date(62),'10:00')).appointmentId;
      const status=await ownStatus(e5.psy,e5);
      assert.equal(status.note.content,'Original ficticio del episodio revocado');
      const snapshot=async ()=>(await client.query('SELECT * FROM consultation_appointments ORDER BY id')).rows;
      const notes=async ()=>(await client.query('SELECT * FROM consultation_notes ORDER BY appointment_id')).rows;
      const before=await snapshot();
      const originals=await notes();
      await expectOk(e5.psy,e5,'revoke-admission',{ assignmentVersion:status.admissionVersion });
      assert.deepEqual(await snapshot(),before);
      const expected={
        id:e5.id,episodeId:e5.episodeId,admissionVersion:status.admissionVersion+1,status:'withdrawn',resolutionOnly:true,
        appointments:[pending,anotherPending].map((id,index)=>({
          id,date:date(61+index),time:'10:00',status:'pending',durationMinutes:60,kind:'follow_up',needsResolution:true,
        })),
      };
      const listRow=async (who,sessionToken)=>{
        const response=await http(who,'/admissions/consultations',undefined,'GET',sessionToken);
        assert.equal(response.status,200);
        return response.body.data.find(a=>a.id===e5.id);
      };
      assert.deepEqual(await ownStatus(e5.psy,e5),expected);
      assert.deepEqual(await listRow(e5.psy),expected);
      const {rows:digests}=await client.query('SELECT channel,contact_digest FROM contact_verification_state WHERE user_id=$1',
        [e5.pac]);
      const credentials=Object.fromEntries(digests.map(({channel,contact_digest})=>[channel,contact_digest]));
      const summary=(sv=0)=>restricted.query("SELECT public.admission_consultation($1,$2,'summary',$3::jsonb) AS data",[
        e5.psy,sv,{ id:e5.id,sessionExpiresAt:actor(e5.psy).sessionExpiresAt,emailDigest:credentials.email,phoneDigest:credentials.sms },
      ]);
      assert.deepEqual((await summary()).rows[0].data,expected);
      assert.equal((await book(e5,date(63),'10:00')).status,404);
      assert.equal((await consult(e5.psy,e5,'cancel',{ appointmentId:pending })).status,404);
      assert.equal((await consult(e5.psy,e5,'note',{ appointmentId:firstCompleted,content:'Inadmisible' })).status,404);
      for (const other of ['bp1','bq2','bil-support']) assert.equal((await consult(other,e5)).status,404);
      assert.equal(await listRow('bp1'),undefined);
      assert.equal(await listRow('bq2'),undefined);

      const own=await history(e5);
      assert.equal(Object.hasOwn(own,'note'),false);
      assert.equal(Object.hasOwn(own,'patientName'),false);
      assert.deepEqual(own.appointments.map(slot=>[slot.id,slot.status,slot.canCancel]),[
        [elapsed[0].id,'completed',false],[elapsed[1].id,'pending',false],[firstCompleted,'completed',false],
        [cancelled,'cancelled',false],[pending,'pending',true],[anotherPending,'pending',true],
      ]);

      const currentSession=async ()=>{
        const { rows:[{session_version:sv}] }=await client.query('SELECT session_version FROM users WHERE id=$1',[e5.psy]);
        return {sv,token:jwt.sign({sub:e5.psy,sv},env.jwtSecret,{expiresIn:'1h'})};
      };
      await client.query("UPDATE psychologist_profiles SET approval_status='suspended' WHERE user_id=$1",[e5.psy]);
      const suspended=await currentSession();
      const deniedDetail=await consult(e5.psy,e5,undefined,undefined,suspended.token);
      const deniedList=await http(e5.psy,'/admissions/consultations',undefined,'GET',suspended.token);
      assert.deepEqual([deniedDetail.status,deniedList.status],[403,403]);
      assert.ok([deniedDetail,deniedList].every(response=>!Object.hasOwn(response.body,'data')));
      await assert.rejects(summary(suspended.sv),{message:'admission_missing'});
      await expectOk(e5.pac,e5,'cancel',{ appointmentId:pending });
      await client.query("UPDATE psychologist_profiles SET approval_status='active' WHERE user_id=$1",[e5.psy]);
      const {sv,token}=await currentSession();
      const professionalDetail=()=>consult(e5.psy,e5,undefined,undefined,token);
      const professionalList=()=>listRow(e5.psy,token);
      assert.equal((await consult(e5.psy,e5)).status,401);
      assert.deepEqual((await ownStatus(e5.psy,e5,token)).appointments,expected.appointments.slice(1));
      assert.deepEqual((await professionalList()).appointments,expected.appointments.slice(1));
      await expectOk(e5.pac,e5,'withdraw',{ consentId:status.consentId });
      assert.equal((await professionalDetail()).status,404);
      assert.equal(await professionalList(),undefined);
      await assert.rejects(summary(sv),{message:'admission_missing'});
      const unlink=()=>http(e5.pac,'/bilateral-invitations/'+e5.agreementId+'/unlink',{ ...action(),expectedVersion:1 });
      const [ended,blocked]=await ordered(unlink,() => consult(e5.psy,e5,'book',{date:date(63),time:'10:00'},token));
      assert.deepEqual([ended.status,blocked.status],[200,404]);
      assert.equal((await professionalDetail()).status,404);
      assert.equal(await professionalList(),undefined);
      const after=await snapshot();
      const resolved=[pending,anotherPending];
      assert.deepEqual(after.filter(row=>!resolved.includes(row.id)),before.filter(row=>!resolved.includes(row.id)));
      assert.deepEqual(await notes(),originals);
      const retained=await history(e5);
      assert.equal(retained.historicalOnly,true);
      assert.deepEqual(retained.appointments.map(slot=>slot.id),own.appointments.map(slot=>slot.id));
      assert.ok(retained.appointments.filter(slot=>resolved.includes(slot.id)).every(slot=>slot.status==='cancelled'));
    });

    await t.test('026 preserves originals and serializes private session documentation with bounded appointment reads', async () => {
      const e = await prepare('bp1', 'bq5');
      const other = await prepare('bp6', 'bq5');
      await client.query(`INSERT INTO psychologist_availability_blocks(psychologist_user_id,weekday,start_time,end_time)
        SELECT 'bp6',day,time '08:00',time '18:00' FROM generate_series(0,6) day`);
      const acceptedBefore = await accept(e, await declare(e));
      await expectOk(e.psy,e,'activate',{ consentId:acceptedBefore.consentId });
      const originalId = await completed(e,'13:00');
      await expectOk(e.psy,e,'note',{ appointmentId:originalId,content:'Original previo ficticio' });
      const before = (await client.query('SELECT * FROM consultation_notes WHERE appointment_id=$1',[originalId])).rows[0];
      const settings = { ...options, target: '026' };
      assert.equal((await migrate(client,settings)).status,'applied');
      assert.equal((await migrate(client,settings)).status,'already-applied');
      assert.equal((await client.query('SELECT count(*)::int n FROM psicopanel_schema_migrations')).rows[0].n,26);
      assert.deepEqual((await client.query("SELECT * FROM psicopanel_schema_migrations WHERE version<'026' ORDER BY version")).rows,ledger);
      const target = '/admissions/consultations/' + e.id;
      const noEpisodeMetadata = data => {
        assert.equal(Object.hasOwn(data,'episodeStartedAt'),false);
        assert.equal(Object.hasOwn(data,'episodeModality'),false);
      };
      for (const who of [other.psy,other.pac]) noEpisodeMetadata(await ownStatus(who,other));
      const otherTreatment = await accept(other, await declare(other));
      await expectOk(other.psy,other,'activate',{ consentId:otherTreatment.consentId });
      const otherFirst = await completed(other,'15:00');
      for (const episode of [e,other]) {
        const { rows:[row] } = await client.query(
          'SELECT started_at,modality FROM clinical_episodes WHERE id=$1',[episode.episodeId]);
        for (const who of [episode.psy,episode.pac]) {
          const detail = await ownStatus(who,episode);
          assert.equal(new Date(detail.episodeStartedAt).toISOString(),row.started_at.toISOString());
          assert.equal(detail.episodeModality,row.modality);
        }
      }
      for (const who of [other.psy,'bq1','bil-support']) {
        const denied = await http(who,target);
        assert.equal(denied.status,404);
        assert.doesNotMatch(JSON.stringify(denied.body),/episodeStartedAt|episodeModality/);
      }
      const doc = (id, who = e.psy, token) => http(who,target+'/documentation?appointmentId='+id,undefined,'GET',token);
      const original = await doc(originalId);
      assert.equal(original.status,200,JSON.stringify(original.body));
      assert.equal(original.body.data.state,'original');
      assert.equal(original.body.data.content,before.content);
      assert.equal(original.body.data.provenance,before.provenance_version);
      assert.equal((await consult(e.psy,e,'note',{appointmentId:originalId,content:'Segundo original'})).status,404);
      const { rows:[{ name }] } = await client.query(`SELECT proowner::regrole::text AS name FROM pg_proc
        WHERE oid='public.admission_consultation(text,integer,text,jsonb)'::regprocedure`);
      await client.query('BEGIN');
      let sessionIds;
      try {
        await client.query("SELECT set_config('role',$1,true)",[name]);
        const {rows} = await client.query(`INSERT INTO public.consultation_appointments
          (episode_id,patient_id,professional_id,scheduled_date,scheduled_time,kind,schedule_timezone,starts_at)
          SELECT $1,$2,$3,$4::date-n,time '13:00','follow_up','America/Los_Angeles',
            public.consultation_schedule_instant($4::date-n,time '13:00')
          FROM generate_series(2,114) n RETURNING id,scheduled_date::text`, [e.episodeId,e.pac,e.psy,clock.past]);
        sessionIds = rows.map(row=>row.id);
        await client.query(`UPDATE public.consultation_appointments SET status='completed',
          completed_at=clock_timestamp(),completed_by=professional_id WHERE id=ANY($1::uuid[])
          AND scheduled_date<>$2::date-114`, [sessionIds,clock.past]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
      const [firstDraft, anotherDraft] = sessionIds;
      const future = (await okBook(e,date(64),'10:00')).appointmentId;
      const cancelled = (await okBook(e,date(63),'10:00')).appointmentId;
      await expectOk(e.pac,e,'cancel',{appointmentId:cancelled});
      const details = await ownStatus(e.psy,e);
      assert.equal(details.workspace.nextAppointment.id,future);
      assert.equal(details.workspace.lastSession.id,originalId);
      assert.equal(details.workspace.documentationPending,112);
      assert.equal(details.upcoming.appointments.length,1);
      assert.equal(details.recent.appointments.length,4);
      const professionalList = await http(e.psy,'/admissions/consultations');
      assert.equal(professionalList.status,200,JSON.stringify(professionalList.body));
      assert.deepEqual(professionalList.body.data.find(row=>row.id===e.id).workspace,details.workspace);
      professionalList.body.data.forEach(noEpisodeMetadata);

      const content = { evolution:'Cambios ficticios', interventions:'',observations:'',plan:'' };
      const write = (op,id,expectedRevision,fields=content,operationId=randomUUID()) => consult(e.psy,e,op,{
        appointmentId:id,expectedRevision,...(op==='add-session-addendum'?fields:{fields}),operationId,
      });
      const saved = (id,revision,fields=content,operationId) => write('save-session-draft',id,revision,fields,operationId);
      const finalize = (id,revision,fields=content,operationId) => write('finalize-session-note',id,revision,fields,operationId);
      assert.equal((await saved(originalId,0)).status,409);
      for (const id of [future,cancelled,sessionIds.at(-1),first]) assert.equal((await saved(id,0)).status,404);
      for (const who of [other.psy,'bq1',e.pac,'bil-support']) assert.equal((await doc(firstDraft,who)).status,404);
      const empty = { evolution:'',interventions:'',observations:'  ',plan:'' };
      assert.equal((await saved(sessionIds[3],0,empty)).status,200);
      assert.equal((await finalize(sessionIds[3],1,empty)).status,400);
      const createPair = await Promise.all([saved(firstDraft,0), saved(firstDraft,0)]);
      assert.deepEqual(createPair.map(r=>r.status).sort(),[200,409],JSON.stringify(createPair));
      assert.equal((await doc(firstDraft)).body.data.revision,1);
      const conflicting = { ...content, observations:'Observación de otro cliente' };
      const savePair = await Promise.all([saved(firstDraft,1),saved(firstDraft,1,conflicting)]);
      assert.deepEqual(savePair.map(r=>r.status).sort(),[200,409]);
      const draft = (await doc(firstDraft)).body.data;
      assert.equal(draft.revision,2);
      assert.equal((await finalize(firstDraft,2,{...content,plan:'Faltó guardar'})).status,409);
      const finish = await Promise.all([finalize(firstDraft,2,draft.fields),finalize(firstDraft,2,draft.fields)]);
      assert.deepEqual(finish.map(r=>r.status).sort(),[200,409]);
      const frozen = (await doc(firstDraft)).body.data;
      assert.equal(frozen.state,'finalized');
      assert.equal(frozen.revision,3);
      assert.deepEqual(frozen.fields,draft.fields);
      assert.equal((await saved(firstDraft,3)).status,409);
      await assert.rejects(restricted.query('UPDATE consultation_session_notes SET fields=fields'),{code:'42501'});
      await assert.rejects(client.query('UPDATE consultation_session_notes SET fields=fields'),{message:'admission_immutable'});

      const addition = {reason:'Corrección ficticia',content:'Nueva evidencia'};
      const operationId = randomUUID();
      const add = (operation, data=addition) => write('add-session-addendum',firstDraft,3,data,operation);
      const additions = await Promise.all([add(operationId),add(randomUUID())]);
      assert.deepEqual(additions.map(result=>result.status),[200,200]);
      assert.deepEqual((await add(operationId)).body.data,additions[0].body.data);
      assert.equal((await add(operationId,{...addition,content:'Texto distinto'})).status,409);
      const assembled = (await doc(firstDraft)).body.data;
      assert.deepEqual(assembled.fields,frozen.fields);
      assert.equal(assembled.addenda.length,2);
      assert.ok(assembled.addenda.every(item=>item.authorId===e.psy && Date.parse(item.recordedAt)));
      await assert.rejects(restricted.query('DELETE FROM consultation_note_addenda'),{code:'42501'});
      await assert.rejects(client.query('DELETE FROM consultation_note_addenda'),{message:'admission_immutable'});

      const orphanOperation = randomUUID();
      const originalQuery=pg.Client.prototype.query;
      let lost=false;
      pg.Client.prototype.query=async function(query,...args) {
        if (!lost && this.connectionParameters.application_name==='psicopanel-admission-isolated' && query==='COMMIT') {
          lost=true;
          await originalQuery.call(this,query,...args);
          throw Object.assign(new Error('Synthetic lost COMMIT acknowledgement'),{ code:'ECONNRESET' });
        }
        return originalQuery.call(this,query,...args);
      };
      try {
        const uncertain=await saved(anotherDraft,0,content,orphanOperation);
        assert.equal(uncertain.status,503);
        assert.equal(uncertain.body.code,'AGENDA_RESULT_UNKNOWN');
      } finally {
        pg.Client.prototype.query=originalQuery;
      }
      assert.equal((await saved(anotherDraft,0,content,orphanOperation)).body.data.revision,1);
      const race = await Promise.all([saved(anotherDraft,1,conflicting),finalize(anotherDraft,1)]);
      assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);

      const seen = [];
      let next;
      do {
        const query = new URLSearchParams({limit:'25',status:'completed', ...(next ?? {})});
        const page = await http(e.psy,target+'/history?'+query);
        assert.equal(page.status,200,JSON.stringify(page.body));
        assert.ok(page.body.data.appointments.length<=25);
        seen.push(...page.body.data.appointments);
        next=page.body.data.nextCursor;
      } while(next);
      assert.equal(seen.length,113);
      assert.equal(new Set(seen.map(slot=>slot.id)).size,113);
      assert.deepEqual(seen.map(slot=>slot.startsAt),seen.map(slot=>slot.startsAt).sort().reverse());
      assert.equal(seen.find(slot=>slot.id===firstDraft).documentation,'finalized');
      assert.doesNotMatch(JSON.stringify(seen),/Cambios ficticios|Nueva evidencia|Original previo ficticio/);
      const filter = await http(e.psy,target+'/history?documentation=finalized');
      assert.ok(filter.body.data.appointments.some(slot=>slot.id===firstDraft));
      assert.equal((await http(e.psy,target+'/history?limit=26')).status,400);
      assert.equal((await http(e.pac,target+'/history?documentation=finalized')).status,404);
      const retained = await http(e.pac,target+'/history?limit=25');
      assert.equal(retained.status,200,JSON.stringify(retained.body));
      const window = new URLSearchParams({from:date(63),through:date(64)});
      const publicCalendar=await http(e.pac,'/admissions/consultations/calendar?'+window);
      assert.equal(publicCalendar.status,200,JSON.stringify(publicCalendar.body));
      assert.deepEqual(publicCalendar.body.data.find(row=>row.id===e.id).appointments.map(slot=>slot.id),[cancelled,future]);
      for (const path of [target,target+'/history','/admissions/consultations','/admissions/consultations/calendar?'+window]) {
        const response=await http(e.pac,path);
        assert.equal(response.status,200);
        assert.doesNotMatch(JSON.stringify(response.body),/documentation|finalized|draft|addenda|Campos ficticios|Original previo ficticio/);
        if (path !== target) assert.doesNotMatch(JSON.stringify(response.body),/episodeStartedAt|episodeModality/);
      }

      const revoke = () => consult(e.psy,e,'revoke-admission',{assignmentVersion:details.admissionVersion});
      await barrier.query('BEGIN');
      await barrier.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[e.psy]);
      let revocation, writing;
      try {
        revocation = revoke();
        await waitForBlocked(1);
        writing = saved(sessionIds[2],0);
        await waitForBlocked(2);
      } finally {
        await barrier.query('ROLLBACK');
        await Promise.allSettled([revocation,writing]);
      }
      assert.deepEqual([(await revocation).status,(await writing).status],[200,404]);
      const resolution = await ownStatus(e.psy,e);
      assert.equal(resolution.resolutionOnly,true);
      assert.deepEqual(resolution.appointments.map(slot=>slot.id),[future]);
      assert.equal(Object.hasOwn(resolution,'workspace'),false);
      noEpisodeMetadata(resolution);
      const patientRevoked = await http(e.pac,target);
      assert.ok([200,404].includes(patientRevoked.status));
      if (patientRevoked.status===200) assert.equal(patientRevoked.body.data.status,'withdrawn');
      assert.doesNotMatch(JSON.stringify(patientRevoked.body),/episodeStartedAt|episodeModality/);
      const patientRetained = await http(e.pac,target+'/history');
      assert.equal(patientRetained.status,200);
      assert.ok(patientRetained.body.data.appointments.length>0);
      assert.doesNotMatch(JSON.stringify(patientRetained.body),/episodeStartedAt|episodeModality/);
      assert.equal((await http(e.psy,target+'/history')).status,404);
      assert.equal((await doc(firstDraft)).status,404);
      assert.equal((await add(operationId)).status,404);
      const after = (await client.query('SELECT * FROM consultation_notes WHERE appointment_id=$1',[originalId])).rows[0];
      assert.deepEqual(after,before);
      const { rows:[{ session_version: sv }] } = await client.query(
        'UPDATE users SET session_version=session_version+1 WHERE id=$1 RETURNING session_version',[e.psy]);
      assert.equal(sv,1);
      assert.equal((await doc(firstDraft)).status,401);
      // Another authorized episode still has its own, never documented first
      // session. Hold the lifecycle write while a valid JWT starts a note.
      const freshToken = async () => {
        const { rows: [{ session_version: sv }] } = await client.query('SELECT session_version FROM users WHERE id=$1',[other.psy]);
        return jwt.sign({sub:other.psy,sv},env.jwtSecret,{expiresIn:'1h'});
      };
      let token = await freshToken();
      const writeOther = () => consult(other.psy,other,'save-session-draft',{
        appointmentId:otherFirst,expectedRevision:0,fields:content,operationId:randomUUID(),
      },token);
      await barrier.query('BEGIN');
      let duringSuspension;
      try {
        await barrier.query("UPDATE psychologist_profiles SET approval_status='suspended' WHERE user_id=$1",[other.psy]);
        duringSuspension = writeOther();
        await waitForBlocked(1);
        await barrier.query('COMMIT');
      } catch (error) {
        await barrier.query('ROLLBACK');
        throw error;
      }
      assert.ok([401,403,404].includes((await duringSuspension).status));
      await client.query("UPDATE psychologist_profiles SET approval_status='active' WHERE user_id=$1",[other.psy]);
      token = await freshToken();
      const unlink = () => http(other.pac,'/bilateral-invitations/'+other.agreementId+'/unlink',{ ...action(),expectedVersion:1 });
      const [unlinked, denied] = await ordered(unlink,writeOther);
      assert.deepEqual([unlinked.status,denied.status],[200,404]);
      assert.equal((await client.query('SELECT 1 FROM consultation_session_notes WHERE appointment_id=$1',[otherFirst])).rowCount,0);
    });

    await t.test('026 reserves the canonical individual pair through concurrent activation and loss of consent', async () => {
      const psy = 'bp11', otherProfessional = 'bp12', pac = 'bq12';
      const agreement = await link(psy,pac);
      const samePair = [await prepare(psy,pac,false,agreement),await prepare(psy,pac,true,agreement)];
      const independent = await prepare(otherProfessional,pac);
      const preparationRequest = { ...action(), agreementId:agreement.agreementId };
      const unassigned = await admission(actor(psy),'prepare',preparationRequest);
      const consentId = [];
      for (const episode of [...samePair,independent]) {
        const terms = await declare(episode);
        assert.equal((await consult(episode.psy,episode,'activate',{ consentId:randomUUID() })).status,409);
        const accepted = await accept(episode,terms);
        consentId.push(accepted.consentId);
      }
      const activate = index => consult(psy,samePair[index],'activate',{ consentId:consentId[index] });
      await barrier.query('BEGIN');
      await barrier.query('SELECT id FROM public.patients WHERE id=$1 FOR UPDATE',[pac]);
      const racing = [];
      try {
        racing.push(activate(0));
        await waitForBlocked(1);
        racing.push(activate(1));
        await waitForBlocked(2);
      } finally {
        await barrier.query('ROLLBACK');
        await Promise.allSettled(racing);
      }
      const results = await Promise.all(racing);
      assert.deepEqual(results.map(result=>result.status).sort(),[200,409]);
      const winner = results.findIndex(result=>result.status===200);
      const blocked = 1-winner;
      const current = samePair[winner], other = samePair[blocked];
      const conflict = { success:false, message:'Ya existe una atención individual vigente. Revisa la atención actual antes de iniciar otra.' };
      assert.deepEqual(results[blocked].body,conflict);
      assert.deepEqual(await activate(winner),results[winner]);
      assert.deepEqual((await activate(blocked)).body,conflict);
      assert.equal((await consult(pac,other,'activate',{ consentId:consentId[blocked] })).status,404);
      assert.equal((await consult(otherProfessional,other,'activate',{ consentId:consentId[blocked] })).status,404);
      assert.equal((await ownStatus(psy,other)).canActivate,false);
      assert.equal(Object.hasOwn(await ownStatus(pac,other),'canActivate'),false);
      await expectOk(otherProfessional,independent,'activate',{ consentId:consentId[2] });

      const pairSnapshot = () => client.query(`SELECT e.id::text AS id,e.status,
        (SELECT count(*)::int FROM consultation_activations a WHERE a.episode_id=e.id) AS activations,
        (SELECT count(*)::int FROM clinical_episode_history h WHERE h.episode_id=e.id) AS history
        FROM clinical_episodes e WHERE e.participant_one_id=$1 AND e.psychologist_user_id=$2 ORDER BY e.id`,[pac,psy]);
      const original = (await pairSnapshot()).rows;
      assert.deepEqual(original.map(row=>[row.status,row.activations,row.history]).sort(),
        [['active',1,1],['prepared',0,0],['prepared',0,0]]);
      assert.deepEqual(await admission(actor(psy),'prepare',preparationRequest),unassigned);
      for (const [op,payload] of [
        ['prepare',{}],
        ['assign',{ episodeId:unassigned.episodeId,templateId:'fictional-adult-v1' }],
        ['assign-directed',{ episodeId:unassigned.episodeId,templateId:'fictional-adult-v1' }],
      ]) {
        const response = await http(psy,'/admissions/'+op,{ ...action(),agreementId:agreement.agreementId,...payload });
        assert.deepEqual(response,{ status:409,body:conflict });
      }
      assert.deepEqual((await pairSnapshot()).rows,original);
      assert.equal((await client.query('SELECT 1 FROM admission_assignments WHERE episode_id=$1',[unassigned.episodeId])).rowCount,0);

      // Temporarily represent a paused row inside a rolled-back technical fixture.
      // The deployed 018 lifecycle trigger and CHECK still refuse pause writes.
      await client.query('BEGIN');
      try {
        await client.query('ALTER TABLE public.clinical_episodes DROP CONSTRAINT clinical_episodes_first_consultation_check');
        await client.query('ALTER TABLE public.clinical_episodes DISABLE TRIGGER enforce_clinical_episode_identity');
        await client.query("UPDATE public.clinical_episodes SET status='paused' WHERE id=$1",[current.episodeId]);
        await client.query('SAVEPOINT enforce_index');
        try {
          await assert.rejects(client.query("UPDATE public.clinical_episodes SET status='active',started_at=clock_timestamp() WHERE id=$1",[other.episodeId]),
            { code:'23505',constraint:'clinical_episodes_current_individual_pair_idx' });
        } finally { await client.query('ROLLBACK TO SAVEPOINT enforce_index'); }
        await client.query('ALTER TABLE public.clinical_episodes ENABLE TRIGGER enforce_clinical_episode_identity');
        const payload = { id:other.id,consentId:consentId[blocked],confirmed:true,sessionExpiresAt:actor(psy).sessionExpiresAt,
          emailDigest:contactDigest('email',pac+'@bilateral.invalid'),phoneDigest:contactDigest('sms','+5255000000012') };
        await assert.rejects(client.query("SELECT public.admission_consultation($1,0,'activate',$2::jsonb)",[psy,JSON.stringify(payload)]),
          { message:'admission_current_episode' });
      } finally { await client.query('ROLLBACK'); }
      assert.deepEqual((await pairSnapshot()).rows,original);

      await expectOk(pac,current,'withdraw',{ consentId:consentId[winner] });
      assert.equal((await activate(winner)).status,409);
      assert.deepEqual((await activate(blocked)).body,conflict);
      await expectOk(psy,current,'revoke-admission',{ assignmentVersion:(await ownStatus(pac,current)).admissionVersion });
      const previousLink = await http(pac,'/bilateral-invitations/'+agreement.agreementId+'/unlink',{ ...action(),expectedVersion:1 });
      assert.equal(previousLink.status,200);
      // Age the fictional invitation beyond its existing 24-hour cooldown.
      await client.query(`UPDATE bilateral_invitations SET issued_at=issued_at-interval '25 hours',
        expires_at=expires_at-interval '25 hours' WHERE id=$1 AND state='accepted'`,[agreement.receiptId]);
      const nextLink = await link(psy,pac);
      assert.notEqual(nextLink.agreementId,agreement.agreementId);
      const context = await http(psy,'/admissions/care-context',{ agreementId:nextLink.agreementId });
      assert.equal(context.body.data.canPrepare,false);
      assert.deepEqual(context.body.data.assignments,[]);
      const patientContext = await http(pac,'/admissions/care-context',{ agreementId:nextLink.agreementId });
      assert.equal(Object.hasOwn(patientContext.body.data,'canPrepare'),false);
      const start = await http(psy,'/admissions/care-start',{
        ...action(),agreementId:nextLink.agreementId,mode:'self',templateId:'fictional-initial-interview-v1',
      });
      assert.deepEqual(start,{ status:409,body:conflict });
      await client.query("UPDATE psychologist_profiles SET approval_status='suspended' WHERE user_id=$1",[psy]);
      const denied = await http(psy,'/admissions/care-context',{ agreementId:nextLink.agreementId });
      assert.ok([401,403,404].includes(denied.status));
      assert.doesNotMatch(JSON.stringify(denied.body),/canPrepare|canActivate|episodeId/);
      assert.deepEqual((await pairSnapshot()).rows,original);
    });
    await t.test('027 keeps independent attendance, stable rescheduling and zone coverage under the shared guard', async () => {
      // Use a second actual loopback peer. The preceding HTTP suites consume
      // the first peer's shared admission budget without changing server limits.
      localAddress = '127.0.0.2';
      const ledger026 = (await client.query('SELECT * FROM psicopanel_schema_migrations ORDER BY version')).rows;
      const stored = (await client.query('SELECT * FROM consultation_appointments ORDER BY id')).rows;
      const settings = { ...options, target: '027' };
      assert.equal((await migrate(client, settings)).status, 'applied');
      assert.equal((await migrate(client, settings)).status, 'already-applied');
      assert.deepEqual((await client.query("SELECT * FROM psicopanel_schema_migrations WHERE version<'027' ORDER BY version")).rows, ledger026);
      assert.deepEqual((await client.query('SELECT * FROM consultation_appointments ORDER BY id')).rows,
        stored.map(slot => ({ ...slot, schedule_revision: 0 })));
      await assert.rejects(pool.query('SELECT * FROM consultation_agenda_events'), { code: '42501' });
      await assert.rejects(restricted.query('SELECT * FROM consultation_agenda_zones'), { code: '42501' });

      const { rows: [times] } = await client.query(`SELECT
        consultation_schedule_instant('2030-03-10','02:00','America/Los_Angeles') AS gap,
        consultation_schedule_instant('2030-11-03','01:00','America/Los_Angeles') AS fold,
        consultation_schedule_instant('2030-10-06','02:00','Australia/Lord_Howe') AS half_hour_gap,
        consultation_schedule_instant('2030-04-01','00:00','Asia/Kathmandu') AS quarter_hour,
        consultation_schedule_instant('2030-04-01','01:00','Asia/Kathmandu') AS quarter_hour_end,
        consultation_legacy_conflict('bq4','2030-11-03','01:00','bq4','bp1','2030-11-03T08:30:00Z') AS legacy_fold_early,
        consultation_legacy_conflict('bq4','2030-11-03','01:00','bq4','bp1','2030-11-03T09:30:00Z') AS legacy_fold_late,
        consultation_legacy_conflict('bq4','2030-11-03','01:00','bq4','bp1','2030-11-04T09:30:00Z') AS legacy_disjoint`);
      assert.equal(times.gap, null);
      assert.equal(times.fold, null);
      assert.equal(times.half_hour_gap, null);
      assert.equal(times.quarter_hour.toISOString(), '2030-03-31T18:15:00.000Z');
      assert.equal(times.quarter_hour_end - times.quarter_hour, 3600000);
      assert.equal(times.legacy_fold_early && times.legacy_fold_late, true);
      assert.equal(times.legacy_disjoint,false);

      const { rows: [e] } = await client.query(`SELECT a.id,a.episode_id::text AS "episodeId",
        a.account_id AS pac,a.psychologist_id AS psy FROM admission_assignments a JOIN clinical_episodes e ON e.id=a.episode_id
        WHERE a.psychologist_id='bp12' AND e.status='active'`);
      const another = await prepare(e.psy,'bq2');
      await expectOk(another.psy,another,'activate',{ consentId:(await accept(another,await declare(another))).consentId });
      await client.query(`INSERT INTO psychologist_availability_blocks(psychologist_user_id,weekday,start_time,end_time)
        SELECT $1,day,time '08:00',time '18:00' FROM generate_series(0,6) day`, [e.psy]);
      await client.query("INSERT INTO psychologist_patient_access(psychologist_user_id,patient_id) VALUES ($1,'bq4')", [e.psy]);
      const base = '/admissions/consultations/';
      const zonePath = base + 'agenda-zone';
      const originalZone = 'America/Los_Angeles';
      const slot = (episode, id) => client.query('SELECT * FROM consultation_appointments WHERE episode_id=$1 AND id=$2',
        [episode.episodeId,id]).then(response => response.rows[0]);
      const move = (appointmentId, day, extra = {}) => consult(e.psy,e,'reschedule',{
        operationId:randomUUID(),appointmentId,expectedRevision:0,date:day,time:'11:00',timeZone:originalZone,...extra,
      });
      const setZone = (timeZone, extra = {}) => http(e.psy,zonePath,{ ...action(),expectedTimeZone:originalZone,timeZone,...extra });
      assert.equal((await http(e.pac,zonePath)).status,404);
      assert.equal((await setZone('Etc/Inventada')).status,400);
      assert.equal((await book(e,clock.past,'10:00')).status,409);

      const { rows: [{ owner }] } = await client.query(`SELECT proowner::regrole::text AS owner FROM pg_proc
        WHERE oid='public.admission_consultation(text,integer,text,jsonb)'::regprocedure`);
      async function past(episode, offset, kind) {
        await client.query('BEGIN');
        try {
          await client.query("SELECT set_config('role',$1,true)",[owner]);
          const { rows:[row] } = await client.query(`INSERT INTO consultation_appointments
            (episode_id,patient_id,professional_id,scheduled_date,scheduled_time,kind,schedule_timezone,starts_at)
            VALUES($1,$2,$3,$4::date-$5::integer,'10:00',$6,'America/Los_Angeles',
              public.consultation_schedule_instant($4::date-$5::integer,time '10:00')) RETURNING id`,
          [episode.episodeId,episode.pac,episode.psy,clock.past,offset,kind]);
          await client.query('COMMIT');
          return row.id;
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        }
      }
      const firstPast = await past(e,1,'first');
      await expectOk(e.psy,e,'complete',{ appointmentId:firstPast });
      const sameDay = date(205);
      const initialSlot = (await okBook(e,sameDay,'10:00')).appointmentId;
      const otherSlot = (await okBook(another,sameDay,'11:00')).appointmentId;
      const available = await http(e.psy,base+e.id+'/slots?'+new URLSearchParams({ date:sameDay,appointmentId:initialSlot }));
      assert.ok(available.body.data.times.includes('12:00'));
      assert.ok(!available.body.data.times.includes('10:00'));
      assert.ok(!available.body.data.times.includes('11:00'));
      const initialReservation = await slot(e,initialSlot);
      assert.equal((await move(initialSlot,sameDay)).status,409);
      assert.deepEqual(await slot(e,initialSlot),initialReservation);
      const sameDayResult = await move(initialSlot,sameDay,{ time:'12:00' });
      assert.equal(sameDayResult.status,200,JSON.stringify(sameDayResult.body));
      assert.equal(sameDayResult.body.data.appointmentId,initialSlot);
      assert.equal(sameDayResult.body.data.scheduleRevision,1);
      const personalWindow = await http(e.pac,base+'calendar?'+new URLSearchParams({from:sameDay,through:sameDay}));
      const ownEpisode = personalWindow.body.data.find(row=>row.id===e.id);
      assert.equal(ownEpisode.agreementId,(await ownStatus(e.psy,e)).agreementId);
      assert.deepEqual(ownEpisode.appointments.map(item=>[item.id,item.time,item.scheduleRevision]),[[initialSlot,'12:00',1]]);
      assert.doesNotMatch(JSON.stringify(personalWindow.body),new RegExp(otherSlot));
      await expectOk(another.pac,another,'cancel',{ appointmentId:otherSlot,expectedRevision:0 });
      await expectOk(e.pac,e,'cancel',{ appointmentId:initialSlot,expectedRevision:1 });
      const absent = await past(e,2,'follow_up');
      const attendance = { operationId:randomUUID(),appointmentId:absent,expectedRevision:0 };
      assert.equal((await consult(e.pac,e,'no-show',attendance)).status,404);
      const absence = await expectOk(e.psy,e,'no-show',attendance);
      assert.equal(absence.status,'no_show');
      assert.deepEqual(await expectOk(e.psy,e,'no-show',attendance),absence);
      const list = await http(e.pac,base+e.id+'/history?status=no_show');
      assert.deepEqual(list.body.data.appointments.map(item => item.id),[absent]);
      assert.doesNotMatch(JSON.stringify(list.body),/documentation|hasAgendaHistory|bookingTimeZone|scheduleRevision/);
      assert.equal((await ownStatus(e.psy,e)).workspace.lastSession.id,firstPast);
      assert.equal((await expectOk(e.psy,e,'correct-attendance',{ ...attendance,
        operationId:randomUUID(),expectedRevision:1,status:'completed' })).status,'completed');
      await expectOk(e.psy,e,'save-session-draft',{
        operationId:randomUUID(),appointmentId:absent,expectedRevision:0,fields:{ evolution:'Ficticia',interventions:'',observations:'',plan:'' },
      });
      assert.equal((await consult(e.psy,e,'correct-attendance',{ ...attendance,
        operationId:randomUUID(),expectedRevision:2,status:'no_show' })).status,409);
      assert.equal((await http(e.pac,base+e.id+'/agenda-history?appointmentId='+absent)).status,404);

      const booked = await okBook(e,date(150),'11:00');
      const appointmentId = booked.appointmentId;
      const original = await slot(e,appointmentId);
      assert.equal((await consult(e.psy,e,'no-show',{ ...attendance,appointmentId,operationId:randomUUID() })).status,409);
      const blocked = await setZone('UTC');
      assert.equal(blocked.status,409);
      assert.equal(blocked.body.data.currentTimeZone,originalZone);
      assert.ok(blocked.body.data.conflicts.some(item=>item.id===appointmentId && item.reason==='coverage'));
      assert.equal((await http(e.psy,zonePath)).body.data.timeZone,originalZone);
      assert.deepEqual(await slot(e,appointmentId),original);

      const competitor = (await okBook(another,date(151),'11:00')).appointmentId;
      assert.equal((await move(appointmentId,date(151))).status,409);
      assert.deepEqual(await slot(e,appointmentId),original);
      await expectOk(another.pac,another,'cancel',{ appointmentId:competitor,expectedRevision:0 });
      const operationId = randomUUID();
      const query = pg.Client.prototype.query;
      let injected = false;
      pg.Client.prototype.query = async function (...args) {
        if (!injected && this.user === options.admissionClientRole && args[0] === 'COMMIT') {
          const committed = await query.apply(this,args);
          injected = true;
          if (committed.command === 'COMMIT') throw Object.assign(new Error('fictional lost COMMIT acknowledgement'),{ code:'ECONNRESET' });
          return committed;
        }
        return query.apply(this,args);
      };
      try {
        const uncertain = await move(appointmentId,date(151),{ operationId });
        assert.equal(uncertain.status,503);
        assert.equal(uncertain.body.code,'AGENDA_RESULT_UNKNOWN');
      } finally {
        pg.Client.prototype.query = query;
      }
      const didMove = await move(appointmentId,date(151),{ operationId });
      assert.equal(didMove.status,200,JSON.stringify(didMove.body));
      assert.equal(didMove.body.data.appointmentId,appointmentId);
      assert.equal((await move(appointmentId,date(152),{ operationId })).status,409);
      const record = await http(e.psy,base+e.id+'/agenda-history?appointmentId='+appointmentId);
      assert.deepEqual(record.body.data.events.map(item=>[item.previousDate,item.date]),[[date(150),date(151)]]);
      assert.equal(record.body.data.events[0].byYou,true);
      assert.deepEqual((await client.query('SELECT actor_id FROM consultation_agenda_events WHERE appointment_id=$1',[appointmentId])).rows,
        [{ actor_id:e.psy }]);

      for (const reverse of [false,true]) {
        const from = date(reverse?161:160);
        const target = date(reverse?171:170);
        const source = (await okBook(e,from,'11:00')).appointmentId;
        const actions = [() => move(source,target),() => book(another,target,'11:00')];
        if (reverse) actions.reverse();
        const [winner, loser] = await ordered(...actions);
        assert.equal(winner.status,200,JSON.stringify(winner.body));
        assert.equal(loser.status,409,JSON.stringify(loser.body));
        assert.equal((await slot(e,source)).starts_at.toISOString().slice(0,10),reverse?from:target);
        if (reverse) await expectOk(another.pac,another,'cancel',{ appointmentId:winner.body.data.appointmentId,expectedRevision:0 });
      }

      const moving = (await okBook(e,date(162),'11:00')).appointmentId;
      const doubleMove = await ordered(() => move(moving,date(172)), () => move(moving,date(173)));
      assert.deepEqual(doubleMove.map(result=>result.status),[200,409]);
      const cancelling = (await okBook(e,date(163),'11:00')).appointmentId;
      const cancelled = await ordered(() => consult(e.pac,e,'cancel',{ appointmentId:cancelling,expectedRevision:0 }),() => move(cancelling,date(174)));
      assert.deepEqual(cancelled.map(result=>result.status),[200,409]);
      assert.deepEqual([(await slot(e,cancelling)).status,(await slot(e,cancelling)).schedule_revision],['cancelled',1]);

      const shifted = (await okBook(e,date(166),'11:00')).appointmentId;
      const cancellation = { operationId:randomUUID(),appointmentId:shifted,expectedRevision:0 };
      const cancelledWith = (who, payload = cancellation) => consult(who,e,'cancel',payload);
      const [movedFirst, staleCancellation] = await ordered(() => move(shifted,date(169)), () => cancelledWith(e.pac));
      assert.deepEqual([movedFirst.status,staleCancellation.status],[200,409]);
      const staleProjection = { staleCancellation:true,appointmentId:shifted,date:date(169),time:'11:00',
        timeZone:originalZone,status:'pending',scheduleRevision:1 };
      assert.equal(staleCancellation.body.code,'AGENDA_CANCEL_STALE');
      assert.deepEqual(staleCancellation.body.data,staleProjection);
      assert.deepEqual(await cancelledWith(e.psy),staleCancellation);
      assert.equal((await cancelledWith(e.pac,{ appointmentId:shifted })).status,400);
      assert.equal((await cancelledWith(another.pac,{ ...cancellation,expectedRevision:1 })).status,404);
      const stillBooked = await slot(e,shifted);
      assert.deepEqual([stillBooked.id,stillBooked.starts_at.toISOString(),stillBooked.status,stillBooked.schedule_revision,stillBooked.cancelled_at],
        [shifted,new Date(movedFirst.body.data.startsAt).toISOString(),'pending',1,null]);
      assert.equal((await client.query('SELECT 1 FROM admission_operations WHERE operation_id=$1',[cancellation.operationId])).rowCount,0);
      const confirmedCancellation = { ...cancellation,operationId:randomUUID(),expectedRevision:1 };
      const receipt = await cancelledWith(e.pac,confirmedCancellation);
      assert.equal(receipt.status,200,JSON.stringify(receipt.body));
      assert.deepEqual(receipt.body.data,{ saved:true,appointmentId:shifted,startsAt:movedFirst.body.data.startsAt,
        timeZone:originalZone,status:'cancelled',scheduleRevision:2 });
      assert.deepEqual(await cancelledWith(e.pac,confirmedCancellation),receipt);
      assert.equal((await cancelledWith(e.pac,{ ...confirmedCancellation,expectedRevision:2 })).status,409);
      assert.equal((await cancelledWith(e.pac,{ ...confirmedCancellation,operationId:randomUUID(),expectedRevision:2 })).status,409);
      assert.equal((await cancelledWith(another.pac,confirmedCancellation)).status,404);
      const savedCancellation = await slot(e,shifted);
      assert.deepEqual([savedCancellation.id,savedCancellation.starts_at,savedCancellation.status,savedCancellation.schedule_revision,savedCancellation.cancelled_by],
        [shifted,stillBooked.starts_at,'cancelled',2,e.pac]);
      assert.deepEqual((await client.query('SELECT result FROM admission_operations WHERE operation_id=$1',[confirmedCancellation.operationId])).rows,
        [{ result:receipt.body.data }]);
      const shiftHistory = await http(e.psy,base+e.id+'/agenda-history?appointmentId='+shifted);
      assert.deepEqual(shiftHistory.body.data.events.map(event => [event.revision,event.previousDate,event.date]),
        [[1,date(166),date(169)]]);
      const cover = (await okBook(e,date(164),'11:00')).appointmentId;
      const exception = (day) => http(e.psy,'/availability/me/exceptions/'+day,{ isUnavailable:true,blocks:[] },'PUT');
      assert.deepEqual((await ordered(() => move(cover,date(175)), () => exception(date(175)))).map(result=>result.status),[200,409]);
      assert.deepEqual((await ordered(() => exception(date(176)), () => move(cover,date(176),{ expectedRevision:1 }))).map(result=>result.status),[200,409]);

      const legacySource = (await okBook(e,date(165),'11:00')).appointmentId;
      const legacy = (day) => http(e.psy,'/appointments',{ patientId:'bq4',scheduledDate:day,scheduledTime:'11:00' });
      for (const reverse of [false,true]) {
        const day = date(reverse?178:177);
        const sourceBefore = await slot(e,legacySource);
        const actions = [() => legacy(day), () => move(legacySource,day,{ expectedRevision:sourceBefore.schedule_revision })];
        if (reverse) actions.reverse();
        const responses = await ordered(...actions);
        const [legacyResult, episodeResult] = reverse ? responses.reverse() : responses;
        assert.equal([legacyResult,episodeResult].filter(result=>result.status<300).length,1);
        if (legacyResult.status === 201) {
          assert.equal(episodeResult.status,409);
          assert.deepEqual(await slot(e,legacySource),sourceBefore);
        } else {
          assert.equal(legacyResult.status,409);
          assert.equal(episodeResult.status,200);
          assert.equal((await slot(e,legacySource)).starts_at.toISOString().slice(0,10),day);
        }
      }

      const snapshot = await slot(e,appointmentId);
      const zoneOperation = randomUUID();
      const revised = await setZone('America/Phoenix',{ operationId:zoneOperation });
      assert.equal(revised.status,200,JSON.stringify(revised.body));
      assert.deepEqual(await setZone('America/Phoenix',{ operationId:zoneOperation }),revised);
      assert.equal((await client.query('SELECT count(*)::int n FROM consultation_agenda_zone_events WHERE actor_id=$1',[e.psy])).rows[0].n,1);
      assert.deepEqual(await slot(e,appointmentId),snapshot);
      const open = await http(e.psy,base+e.id+'/slots?date='+date(179));
      assert.equal(open.body.data.timeZone,'America/Phoenix');
      assert.ok(open.body.data.times.includes('11:00'));
      assert.equal((await book(e,date(179),'11:00',{ timeZone:originalZone })).status,409);
      const phoenix = await book(e,date(179),'11:00',{ timeZone:'America/Phoenix' });
      assert.equal(phoenix.status,200,JSON.stringify(phoenix.body));
      const current = await slot(e,phoenix.body.data.appointmentId);
      assert.equal(current.schedule_timezone,'America/Phoenix');
      assert.equal(current.starts_at.toISOString(),date(179)+'T18:00:00.000Z');

      const entries = Array.from({ length:7 },(_,weekday)=>({ weekday,
        blocks:[{ startTime:'08:00',endTime:'23:00' }],
      }));
      assert.equal((await http(e.psy,'/availability/me',{ entries },'PUT')).status,200);
      const retry = await setZone('UTC',{ expectedTimeZone:'America/Phoenix' });
      assert.equal(retry.status,200,JSON.stringify(retry.body));
      assert.equal((await http(e.psy,zonePath)).body.data.timeZone,'UTC');
      assert.deepEqual(await slot(e,appointmentId),snapshot);
      assert.deepEqual(await slot(e,phoenix.body.data.appointmentId),current);

      const beforeSuspension = { appointmentId:phoenix.body.data.appointmentId,expectedRevision:0,operationId:randomUUID() };
      const professionalCancellation = await expectOk(e.psy,e,'cancel',beforeSuspension);
      assert.equal(professionalCancellation.scheduleRevision,1);
      await client.query("UPDATE psychologist_profiles SET approval_status='suspended' WHERE user_id=$1",[e.psy]);
      assert.ok([401,403,404].includes((await consult(e.psy,e,'cancel',beforeSuspension)).status));
      const retainedPath = base + 'calendar?' + new URLSearchParams({ from:date(169),through:date(175) });
      const ownWhileSuspended = await http(e.pac,retainedPath);
      assert.equal(ownWhileSuspended.status,200);
      const retainedSlot = ownWhileSuspended.body.data.find(row=>row.id===e.id).appointments.find(item=>item.id===moving);
      assert.deepEqual([retainedSlot.id,retainedSlot.canCancel,retainedSlot.scheduleRevision], [moving,true,1]);
      assert.equal((await expectOk(e.pac,e,'cancel',{ appointmentId:moving,expectedRevision:retainedSlot.scheduleRevision })).scheduleRevision,2);
    });
    await t.test('028 enforces exact atomic series, waitlist assignment and frequency by episode', async () => {
      localAddress = '127.0.0.3';
      const ledger027 = (await client.query('SELECT * FROM psicopanel_schema_migrations ORDER BY version')).rows;
      const settings = { ...options, target: '028' };
      assert.equal((await migrate(client, settings)).status, 'applied');
      assert.equal((await migrate(client, settings)).status, 'already-applied');
      assert.deepEqual((await client.query("SELECT * FROM psicopanel_schema_migrations WHERE version<'028' ORDER BY version")).rows, ledger027);
      for (const connection of [pool, restricted]) {
        await assert.rejects(connection.query('SELECT * FROM consultation_waitlist'), { code: '42501' });
        await assert.rejects(connection.query('SELECT * FROM consultation_frequency_events'), { code: '42501' });
        await assert.rejects(connection.query('SELECT * FROM consultation_series'), { code: '42501' });
      }

      const psi = 'bp23';
      const a = await prepare(psi, 'bq51');
      const b = await prepare(psi, 'bq52');
      const c = await prepare(psi, 'bq53');
      const parallel = await prepare('bp24', a.pac);
      const treatment = new Map();
      for (const episode of [a,b,c,parallel]) {
        const terms = await accept(episode, await declare(episode));
        treatment.set(episode.id, terms.consentId);
        await expectOk(episode.psy, episode, 'activate', { consentId: terms.consentId });
      }
      await client.query(`INSERT INTO psychologist_availability_blocks(psychologist_user_id,weekday,start_time,end_time)
        SELECT id,day,'08:00','18:00' FROM users CROSS JOIN generate_series(0,6) day WHERE id IN ('bp23','bp24')`);
      await client.query("INSERT INTO psychologist_patient_access(psychologist_user_id,patient_id) VALUES ($1,'bq54')", [psi]);
      const { rows: [{ owner }] } = await client.query(`SELECT proowner::regrole::text AS owner FROM pg_proc
        WHERE oid='public.admission_consultation(text,integer,text,jsonb)'::regprocedure`);
      await client.query('BEGIN');
      const seeded = [];
      try {
        await client.query("SELECT set_config('role',$1,true)", [owner]);
        for (const [episode,hour] of [[a,'09:00'],[b,'10:00'],[parallel,'11:00']]) {
          const { rows: [{ id }] } = await client.query(`INSERT INTO consultation_appointments
            (episode_id,patient_id,professional_id,scheduled_date,scheduled_time,kind,schedule_timezone,starts_at)
            VALUES($1,$2,$3,$4,$5,'first','America/Los_Angeles',public.consultation_schedule_instant($4,$5)) RETURNING id`,
          [episode.episodeId,episode.pac,episode.psy,clock.past,hour]);
          seeded.push([episode,id]);
        }
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
      for (const [episode, appointmentId] of seeded) await expectOk(episode.psy, episode, 'complete', { appointmentId });

      const timeZone = 'America/Los_Angeles';
      const base = '/admissions/consultations/';
      const preview = (episode, proposal, user = episode.psy) => http(user, base+episode.id+'/series-preview', proposal);
      const review = async (episode, proposal) => {
        const answer = await preview(episode, proposal);
        assert.equal(answer.status, 200, JSON.stringify(answer.body));
        return answer.body.data;
      };
      const confirm = (episode, proposal, plan, operation = action()) =>
        http(episode.psy, base+episode.id+'/series-confirm', { ...proposal, ...operation, proposalToken: plan.proposalToken });
      const repeat = (day, end, hour = '13:00', everyWeeks = 1) =>
        ({ action:'create', date:date(day), through:date(end), everyWeeks, time:hour, timeZone });
      const rowsOf = episode => client.query('SELECT * FROM consultation_appointments WHERE episode_id=$1 ORDER BY id', [episode.episodeId])
        .then(result => result.rows);
      const current = appointmentId => client.query('SELECT * FROM consultation_appointments WHERE id=$1', [appointmentId])
        .then(result => result.rows[0]);
      const exception = offset => http(psi, '/availability/me/exceptions/'+date(offset), { isUnavailable:true, blocks:[] }, 'PUT');

      assert.equal((await preview(c, repeat(0,7))).status, 404);
      assert.equal((await preview(a, repeat(0,7), a.pac)).status, 404);
      assert.equal((await preview(a, repeat(0,360))).status, 400);
      const capped = await preview(a, { ...repeat(0,7), everyWeeks:53 });
      assert.equal(capped.status,400);
      const nearHorizon = new Date(Date.parse(date(-29)+'T00:00:00Z')+51*7*86400000).toISOString().slice(0,10);
      const maximum = await review(a, { ...repeat(-29,0), through:nearHorizon });
      assert.equal(maximum.count,52);
      assert.ok(maximum.proposalToken);

      const firstProposal = repeat(1,15);
      const firstReview = await review(a, firstProposal);
      const firstOperation = action();
      const originalCount = (await rowsOf(a)).length;
      const [booked, blockedSeries] = await ordered(
        () => book(b,date(8),'13:00'), () => confirm(a,firstProposal,firstReview,firstOperation));
      assert.deepEqual([booked.status,blockedSeries.status], [200,409]);
      assert.equal(blockedSeries.body.code,'AGENDA_SERIES_STALE');
      assert.equal(blockedSeries.body.data.occurrences[1].conflict,'unavailable');
      assert.equal((await rowsOf(a)).length,originalCount);
      assert.equal((await current(booked.body.data.appointmentId)).status,'pending');

      const candidate = repeat(20,34);
      const [proposalA,proposalB] = [await review(a,candidate),await review(b,candidate)];
      const [series, conflict] = await ordered(
        () => confirm(a,candidate,proposalA,firstOperation), () => confirm(b,candidate,proposalB));
      assert.deepEqual([series.status,conflict.status],[200,409]);
      assert.equal(series.body.data.appointmentIds.length,3);
      assert.deepEqual(await confirm(a,candidate,proposalA,firstOperation),series);
      assert.equal((await confirm(a,{ ...candidate, through:date(35) },proposalA,firstOperation)).status,409);
      const [first, middle, last] = series.body.data.appointmentIds;
      assert.equal((await current(first)).series_id,series.body.data.seriesId);

      const late = repeat(43,57);
      const coverage = await review(a,late);
      const covered = await ordered(() => exception(50), () => confirm(a,late,coverage));
      assert.deepEqual(covered.map(item => item.status), [200,409]);
      assert.ok((await review(a,late)).occurrences.some(item => item.conflict==='unavailable'));
      assert.ok(!(await rowsOf(a)).some(row => row.scheduled_date===date(43) && row.series_id));

      const edit = { action:'edit', appointmentId:first, scope:'future', date:date(21), time:'14:00', timeZone };
      const editPlan = await review(a,edit);
      assert.equal(editPlan.count,3);
      const singleMove = (id, revision, dateOffset, time) => consult(psi,a,'reschedule', {
        ...action(), appointmentId:id, expectedRevision:revision, date:date(dateOffset), time, timeZone,
      });
      assert.equal((await singleMove(middle,0,27,'15:00')).status,200);
      assert.equal((await confirm(a,edit,editPlan)).status,409);
      assert.equal((await current(first)).schedule_revision,0);
      assert.equal((await current(last)).schedule_revision,0);
      assert.equal((await confirm(a,edit,await review(a,edit))).status,200);
      assert.deepEqual(await Promise.all([first,middle,last].map(async id => (await current(id)).schedule_revision)), [1,2,1]);

      const cancel = { action:'cancel', scope:'future', appointmentId:first };
      const cancelPlan = await review(a,cancel);
      const [moved, staleCancel] = await ordered(() => singleMove(last,1,35,'16:00'), () => confirm(a,cancel,cancelPlan));
      assert.deepEqual([moved.status,staleCancel.status],[200,409]);
      assert.ok((await Promise.all([first,middle,last].map(current))).every(slot => slot.status==='pending'));
      const cancelSingle = { ...cancel, scope:'one', appointmentId:middle };
      assert.equal((await confirm(a,cancelSingle,await review(a,cancelSingle))).status,200);
      const cancelled = await confirm(a,cancel,await review(a,cancel));
      assert.equal(cancelled.status,200);
      assert.deepEqual(new Set(cancelled.body.data.appointmentIds),new Set([first,last]));
      for (const id of [first,middle,last]) {
        const slot = await current(id);
        assert.equal(slot.status,'cancelled');
        assert.equal(slot.cancelled_by,psi);
        assert.equal(slot.series_id,series.body.data.seriesId);
      }

      const wait = (episode, operation, payload, actor = episode.psy) =>
        consult(actor,episode,'waitlist-'+operation,{ ...action(), ...payload });
      const add = (episode, offset, kind = 'follow_up', position = 'last', hour = '12:00') =>
        wait(episode,'add',{ date:date(offset),time:hour,timeZone,kind,position });
      const day = (offset, user = psi) => http(user,base+'waitlist?'+new URLSearchParams({ from:date(offset),through:date(offset) }));
      const entry = (offset, id) => day(offset).then(result => result.body.data.entries.find(row => row.id===id));
      const assign = (episode, item, extra) => wait(episode,'assign',{ entryId:item.id,expectedRevision:item.revision,...extra });
      const occupying = (await okBook(b,date(60),'12:00')).appointmentId;
      const w1 = (await add(a,60)).body.data.entryId;
      assert.equal((await add(a,60)).status,409);
      assert.equal((await add(c,60,'follow_up')).status,409);
      const w2 = (await add(c,60,'first','first')).body.data.entryId;
      assert.equal((await day(60,a.pac)).status,404);
      assert.deepEqual((await day(60,'bp24')).body.data.entries,[]);
      assert.deepEqual((await day(60)).body.data.entries.map(row => [row.id,row.priority,row.state]),
        [[w2,1,'unavailable'],[w1,2,'unavailable']]);
      const review1 = await entry(60,w1);
      assert.equal((await assign(a,review1)).status,409);
      assert.deepEqual(await entry(60,w1),review1);
      assert.equal((await wait(c,'priority',{ entryId:w1,expectedRevision:0,position:'first' })).status,404);
      assert.equal((await consult(psi,b,'cancel',{ appointmentId:occupying,expectedRevision:0 })).status,200);
      const priority = () => wait(a,'priority',{ entryId:w1,expectedRevision:0,position:'first' });
      const [reordered,added] = await ordered(priority, () => add(b,60));
      assert.deepEqual([reordered.status,added.status],[200,200]);
      const w3 = added.body.data.entryId;
      const [withdrawn, staleReorder] = await ordered(
        () => wait(b,'withdraw',{ entryId:w3,expectedRevision:0 }),
        () => wait(b,'priority',{ entryId:w3,expectedRevision:0,position:'first' }));
      assert.deepEqual([withdrawn.status,staleReorder.status],[200,409]);
      const visible = (await day(60)).body.data.entries;
      assert.deepEqual(visible.map(row => [row.id,row.priority,row.state]), [[w1,1,'eligible'],[w2,2,'eligible']]);
      assert.equal((await assign(a,review1)).status,409);

      const cBeforeAssignment = await rowsOf(c);
      await client.query("ALTER TABLE consultation_waitlist ADD CONSTRAINT test_reject_fulfillment CHECK (status<>'fulfilled') NOT VALID");
      try {
        assert.equal((await assign(c,visible[1])).status,503);
        assert.deepEqual(await rowsOf(c),cBeforeAssignment);
        assert.deepEqual(await entry(60,w2),visible[1]);
      } finally {
        await client.query("ALTER TABLE consultation_waitlist DROP CONSTRAINT test_reject_fulfillment");
      }

      const attempt = action();
      const query = pg.Client.prototype.query;
      let lostCommit = false;
      let outcomes;
      pg.Client.prototype.query = async function(statement,...args) {
        if (!lostCommit && this.connectionParameters.application_name==='psicopanel-admission-isolated'
          && statement==='COMMIT') {
          lostCommit = true;
          await query.call(this,statement,...args);
          throw Object.assign(new Error('Synthetic lost waitlist COMMIT acknowledgement'),{ code:'ECONNRESET' });
        }
        return query.call(this,statement,...args);
      };
      try {
        outcomes = await ordered(() => assign(c,visible[1],attempt), () => assign(a,visible[0]));
      } finally {
        pg.Client.prototype.query = query;
      }
      assert.deepEqual(outcomes.map(result=>result.status),[503,409]);
      assert.equal(outcomes[0].body.code,'AGENDA_RESULT_UNKNOWN');
      const assigned = await assign(c,visible[1],attempt);
      assert.equal(assigned.status,200);
      assert.deepEqual(await assign(c,visible[1],attempt),assigned);
      const reserved = await current(assigned.body.data.appointmentId);
      assert.equal(reserved.kind,'first');
      assert.notEqual(reserved.id,occupying);
      assert.equal((await current(occupying)).status,'cancelled');
      assert.equal((await entry(60,w1)).status,'active');
      assert.equal((await client.query("SELECT count(*)::int AS n FROM consultation_waitlist WHERE status='fulfilled' AND id=$1",[w2])).rows[0].n,1);

      const setFrequency = (extra, user=psi) => consult(user,a,'set-frequency',{
        ...action(),unit:'per_week',amount:3,expectedRevision:0,...extra,
      });
      const appointmentsBefore = await rowsOf(a);
      assert.equal((await setFrequency({},a.pac)).status,404);
      const frequencyAttempt = action();
      const storedFrequency = await setFrequency(frequencyAttempt);
      assert.equal(storedFrequency.status,200);
      assert.deepEqual(await setFrequency(frequencyAttempt),storedFrequency);
      assert.equal((await setFrequency({ unit:'monthly',amount:null })).status,409);
      assert.deepEqual((await ownStatus(a.pac,a)).frequency,{ unit:'per_week',amount:3 });
      assert.equal((await ownStatus(psi,a)).frequency.revision,1);
      assert.equal((await setFrequency({ unit:null,amount:null,expectedRevision:1 })).status,200);
      assert.deepEqual((await ownStatus(a.pac,a)).frequency,{ unit:null,amount:null });
      assert.deepEqual(await rowsOf(a),appointmentsBefore);
      assert.deepEqual((await client.query(`SELECT revision,author_id,unit,amount FROM consultation_frequency_events
        WHERE episode_id=$1 ORDER BY revision`,[a.episodeId])).rows,
        [{ revision:1,author_id:psi,unit:'per_week',amount:3 },{ revision:2,author_id:psi,unit:null,amount:null }]);

      const mixed = repeat(69,76,'16:00');
      const mixedPlan = await review(a,mixed);
      const legacy = () => http(psi,'/appointments',{ patientId:'bq54',scheduledDate:date(69),scheduledTime:'16:00' });
      assert.deepEqual((await ordered(legacy, () => confirm(a,mixed,mixedPlan))).map(result=>result.status),[201,409]);
      const addedBeforeZone = (await add(a,80)).body.data.entryId;
      const beforeZone = await entry(80,addedBeforeZone);
      assert.equal((await http(psi,base+'agenda-zone',{ ...action(),expectedTimeZone:timeZone,timeZone:'America/Phoenix' })).status,200);
      const afterZone = await entry(80,addedBeforeZone);
      assert.deepEqual([afterZone.startsAt,afterZone.timeZone,afterZone.state],[beforeZone.startsAt,timeZone,'zone_changed']);
      assert.equal((await assign(a,afterZone)).status,409);

      const withdrawal = () => consult(a.pac,a,'withdraw',{ consentId:treatment.get(a.id) });
      const genuine = { action:'create',date:date(81),through:date(88),time:'15:00',timeZone:'America/Phoenix',everyWeeks:1 };
      const beforeRevocation = await review(a,genuine);
      assert.deepEqual((await ordered(withdrawal, () => confirm(a,genuine,beforeRevocation))).map(result=>result.status),[200,404]);
      assert.equal((await setFrequency(frequencyAttempt)).status,404);
      assert.equal((await entry(80,addedBeforeZone)),undefined);
      assert.equal((await client.query('SELECT status FROM consultation_waitlist WHERE id=$1',[addedBeforeZone])).rows[0].status,'invalidated');
      assert.equal((await ownStatus(a.pac,a)).frequency,undefined);
    });
  } finally {
    db.query=original.query;
    db.getClient=original.getClient;
    if (server) await new Promise(resolve=>server.close(resolve));
    await closeAdmission();
    await closeBilateral();
    if (restricted) await restricted.end();
    if (pool) await pool.end();
    if (barrier) await barrier.end();
    if (client) await client.end();
    await control.end();
    await db.close();
  }
});
