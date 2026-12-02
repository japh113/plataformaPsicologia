import assert from 'node:assert/strict';
import test from 'node:test';
import crypto, {randomUUID} from 'node:crypto';
import {syncBuiltinESMExports} from 'node:module';
import {performance} from 'node:perf_hooks';
import {setTimeout as delay} from 'node:timers/promises';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import pg from 'pg';
import app from '../src/app.js';
import db from '../src/config/db.js';
import env from '../src/config/env.js';
import {createSandboxDatabase, installBaseline} from '../scripts/episode-sandbox.js';
import {installConsultationSandbox} from '../scripts/admission-directed-sandbox.js';
import {migrate} from '../scripts/episode-migration.js';
import {directoryCredentials, directoryReview, directoryReviewer, fixtureAccreditationExpiry, seedDirectoryProfessional} from '../scripts/directory-fixtures.js';
import {seedRequestPatient} from '../scripts/public-request-fixtures.js';
import {decideManualAccreditation, submitManualAccreditation} from '../src/modules/professional/manual-accreditation.service.js';
import {getProfile} from '../src/modules/professional/professional.service.js';
import {closeBilateral, processQueue} from '../src/modules/bilateral/bilateral.service.js';
import {conditionsText, conditionsVersion, declarationVersion, sha256} from '../src/modules/bilateral/bilateral.policy.js';

const path = '/care-requests';
const operation = () => ({operationId: randomUUID()});
const exactAct = (item, op, options = operation()) => ({
  ...options, confirmed: true, expectedVersion: item.version,
  ...(['accept','confirm'].includes(op) && {conditionsVersion: item.conditionsVersion, conditionsHash: item.conditionsHash}),
});

// Intercept only the selected request's client. Every operation still executes
// on PostgreSQL, including COMMIT and any deferred constraints.
function instrumentRequest(t, actor, op, hooks) {
  const query = pg.Client.prototype.query;
  let connection;
  const boundary = op === 'create' ? 'bilateral_request_context' : 'bilateral_request_command';
  t.mock.method(pg.Client.prototype, 'query', function(sql, ...args) {
    if (typeof sql === 'string' && sql.includes('SELECT public.' + boundary) &&
        args[0]?.[0] === actor && args[0][3] === op) {
      connection = this;
      hooks.started?.(this.processID, args[0][2]);
      return query.call(this, sql, ...args).then(async result => {
        await hooks.projected?.(result.rows[0].data);
        return result;
      });
    }
    if (this === connection && sql === 'COMMIT') {
      return (async () => {
        await hooks.beforeCommit?.();
        const result = await query.call(this, sql, ...args);
        await hooks.afterCommit?.();
        return result;
      })();
    }
    return query.call(this, sql, ...args);
  });
}

function trackDecryption(t, onDecrypt = () => {}) {
  const decipher = crypto.createDecipheriv;
  const instrumented = t.mock.method(crypto, 'createDecipheriv', (...args) => {
    onDecrypt();
    return decipher(...args);
  });
  syncBuiltinESMExports();
  t.after(() => {
    instrumented.mock.restore();
    syncBuiltinESMExports();
  });
  return instrumented.mock;
}

const reached = (signal, response) => Promise.race([
  signal.promise, response.then(() => assert.fail('The request completed before its expected barrier')),
]);

test('024 public requests through HTTP and restricted PostgreSQL capabilities', {
  skip: process.env.RUN_EPISODE_INTEGRATION !== 'true',
}, async t => {
  assert.equal(env.nodeEnv, 'test');
  assert.equal(env.localDevelopment, true);
  assert.equal(env.dbHost, 'db');
  assert.equal(env.databaseUrl, '');
  const config = {host: 'db', database: 'psicopanel_integrity_test', user: env.dbUser, password: env.dbPassword};
  const name = 'psicopanel_episode_requests_' + randomUUID().replaceAll('-', '');
  const control = new pg.Client(config);
  const originalDb = {...db};
  let client, pool, runtime, server;
  try {
    await control.connect();
    client = await createSandboxDatabase(control, name);
    await installBaseline(client);
    const options = await installConsultationSandbox(client, name, {unifiedCare: true});
    await migrate(client, {...options, target: '024'});
    const historical = await client.query("SELECT version, file_sha256 FROM psicopanel_schema_migrations WHERE version<'024' ORDER BY version");
    assert.equal(historical.rowCount, 23);
    assert.equal((await migrate(client, {...options, target: '024'})).status, 'already-applied');

    Object.assign(env, {d2Enabled: true, manualAccreditationEnabled: true, directoryEnabled: true});
    Object.assign(process.env, {
      BILATERAL_ENABLED: 'true', UNIFIED_CARE_ENABLED: 'true', PUBLIC_CARE_REQUESTS_ENABLED: 'true', ADMISSION_ENABLED: 'true',
      FIRST_CONSULTATION_ENABLED: 'true', BILATERAL_SECRET: 'isolated-public-requests-bilateral-key-32chars',
      ADMISSION_SECRET: 'isolated-public-requests-admission-key-32chars',
      BILATERAL_DATABASE_URL: 'postgres://'+options.bilateralClientRole+':disposable_bilateral_roles@db:5432/'+name,
      ADMISSION_DATABASE_URL: 'postgres://'+options.admissionClientRole+':disposable_admission_roles@db:5432/'+name,
    });
    runtime = new pg.Client({connectionString: process.env.BILATERAL_DATABASE_URL});
    await runtime.connect();
    pool = new pg.Pool({...config, database: name, user: options.consultationLegacyRole, password: 'disposable_consultation_legacy'});
    db.query = (...args) => pool.query(...args);
    db.getClient = () => pool.connect();
    const passwordHash = await bcrypt.hash('Episode-Demo-Only-284!', 4);
    await client.query(`INSERT INTO users(id,first_name,email,password_hash,role)
      VALUES($1,'Revisión','reviewer@requests.invalid',$2,'admin'),('requests-support','Soporte','support@requests.invalid',$2,'support')`,
    [directoryReviewer.id, passwordHash]);
    const professional = (slug, license, overrides = {}) => seedDirectoryProfessional(client, {
      slug, name: slug + ' Profesional', license, passwordHash, publishes: true, accepts: true, ...overrides,
    });
    const first = await professional('Elena', '913001');
    const second = await professional('Bruno', '913002');
    const privateOwner = await professional('Clara', '913003', {publishes: false});
    const stopped = await professional('Diana', '913004', {accepts: false});
    const expiring = await professional('Emilio', '913005');
    const caller = (slug, order, verified = true) => seedRequestPatient(client, slug, passwordHash, {order, verified});
    const ana = await caller('Ana', 1), bob = await caller('Bob', 2);
    const clara = await caller('PacienteClara', 3, false), diego = await caller('Diego', 4);
    const eva = await caller('Eva', 5), felix = await caller('Felix', 6), gema = await caller('Gema', 7);
    const hilda = await caller('Hilda', 8), ines = await caller('Ines', 9);
    const jorge = await caller('Jorge', 10), lucia = await caller('Lucia', 11);
    const marta = await caller('Marta', 12), noel = await caller('Noel', 13), olga = await caller('Olga', 14);
    const pro = first.actor.id, pro2 = second.actor.id;
    server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const base = 'http://127.0.0.1:' + server.address().port + '/api';
    async function http(id, route, body, method = body ? 'POST' : 'GET') {
      const session = id && (await pool.query('SELECT session_version FROM users WHERE id=$1', [id])).rows[0];
      const token = session && jwt.sign({sub: id, sv: session.session_version}, env.jwtSecret, {expiresIn: '1h'});
      const response = await fetch(base + route, {
        method, headers: {...(token && {Authorization: 'Bearer ' + token}), 'Content-Type': 'application/json'},
        ...(body && {body: JSON.stringify(body)}),
      });
      return {status: response.status, ...(await response.json()), cache: response.headers.get('cache-control')};
    }
    async function expect(status, ...args) {
      const response = await http(...args);
      assert.equal(response.status, status, response.message);
      return response.data;
    }
    const create = (id, target = first, body = operation()) => http(id, path + '/professional/' + target.publicId, body);
    const list = id => expect(200, id, path);
    const itemFor = (id, request) => list(id).then(items => items.find(item => item.id === request));
    const decide = (id, item, op, payload) => http(id, path + '/' + item.id + '/' + op, exactAct(item, op, payload));
    async function queued(psy, pac) {
      const reference = await expect(200, psy.id, '/bilateral-invitations/professional-reference', operation());
      const directed = await expect(200, pac.id, '/bilateral-invitations/recipient-reference', {
        ...operation(), confirmed: true, professionalReference: reference.reference,
      });
      return expect(202, psy.id, '/bilateral-invitations', {
        ...operation(), email: pac.email, recipientReference: directed.reference, conditionsVersion,
        conditionsHash: sha256(conditionsText(psy.fullName)), declarationVersion, declared: true, proposed: true,
      });
    }
    async function waitForLock(queryName, blockerPid = null) {
      for (let attempt = 0; attempt < 80; attempt++) {
        const waiting = (await client.query(`SELECT 1 FROM pg_stat_activity WHERE datname=current_database()
         AND application_name='psicopanel-bilateral-isolated' AND wait_event_type='Lock' AND strpos(query,$1)>0
         AND ($2::integer IS NULL OR $2=ANY(pg_blocking_pids(pid)))`,[queryName, blockerPid])).rowCount;
        if (waiting) return;
        await delay(35);
      }
      assert.fail('Operation did not wait for the expected lock');
    }
    async function lockOrProjection(pid, blockerPid, projected = () => false) {
      const deadline = performance.now() + 3000;
      while (performance.now() < deadline) {
        if (projected()) return 'projected';
        const {rows: [row]} = await client.query('SELECT $2::integer=ANY(pg_blocking_pids($1)) AS blocked', [pid, blockerPid]);
        if (row.blocked) return 'blocked';
        await delay(10);
      }
      assert.fail('Expected a PostgreSQL blocking relationship or a projection');
    }

    await t.test('requires a registered verified adult and a published receiving professional', async () => {
      assert.equal((await create(clara.id)).status, 403);
      assert.equal((await create(null)).status, 401);
      assert.equal((await create(directoryReviewer.id)).status, 403);
      const denied = await create(ana.id, privateOwner);
      assert.equal(denied.status, 409);
      assert.equal(denied.message, (await create(ana.id, stopped)).message);
      assert.equal(denied.message, (await create(ana.id, {publicId: randomUUID()})).message);
      assert.equal((await expect(200, null, '/directory/' + first.publicId)).requestsAvailable, true);
      assert.equal((await expect(200, null, '/directory/' + stopped.publicId)).requestsAvailable, false);
      assert.equal((await expect(200, pro, path + '/summary')).count, 0);
    });

    let completed;
    await t.test('atomic confirmation, exact immutable origin, DTO privacy and downstream admission', async () => {
      const createInput = {...operation(), message: '<nota>Detalle ficticio del paciente 🌱</nota>'};
      const created = await create(ana.id, first, createInput);
      assert.equal(created.status, 201);
      assert.equal(created.cache, 'no-store');
      assert.deepEqual((await create(ana.id, first, createInput)).data, created.data);
      assert.equal((await create(ana.id, first, {...createInput, message: 'distinto'})).status, 409);
      assert.equal((await list(bob.id)).length, 0);
      assert.equal((await http(directoryReviewer.id, path)).status, 403);
      assert.equal((await http('requests-support', path)).status, 403);
      await assert.rejects(runtime.query('SELECT * FROM bilateral_request_messages'), {code: '42501'});
      await assert.rejects(pool.query('SELECT * FROM bilateral_request_messages'), {code: '42501'});
      const messageRow = (await client.query('SELECT envelope FROM bilateral_request_messages WHERE request_id=$1', [created.data.id])).rows[0];
      assert.doesNotMatch(JSON.stringify(messageRow), /ficticio|nota/);
      assert.doesNotMatch(JSON.stringify((await client.query('SELECT * FROM bilateral_request_operations')).rows), /ficticio|nota/);
      const review = await itemFor(pro, created.data.id);
      assert.equal(review.message, createInput.message);
      assert.equal(review.patientName, 'Ana Ficticia');
      assert.doesNotMatch(JSON.stringify(review), /@|\+52|envelope/);
      assert.equal((await decide(pro2, review, 'accept')).status, 404);
      assert.equal((await expect(200, pro, path + '/summary')).count, 1);
      assert.deepEqual(await expect(200, pro, '/bilateral-invitations/linked-patients'), []);

      const accepted = await decide(pro, review, 'accept');
      assert.equal(accepted.status, 200);
      const before = await itemFor(ana.id, created.data.id);
      assert.equal((await expect(200, ana.id, path + '/summary')).count, 1);
      assert.equal((await decide(ana.id, {...before, conditionsHash:'0'.repeat(64)}, 'confirm')).status, 409);
      const replay = operation();
      const finished = await Promise.all([decide(ana.id, before, 'confirm', replay), decide(ana.id, before, 'confirm', replay)]);
      assert.equal(finished[0].status, 200);
      assert.deepEqual(finished[0].data, finished[1].data);
      completed = finished[0].data;
      assert.equal((await itemFor(pro, created.data.id)).message, undefined);
      assert.equal((await itemFor(ana.id, created.data.id)).message, undefined);
      const [origin] = (await client.query('SELECT invitation_id,request_id FROM bilateral_agreements WHERE id=$1', [completed.agreementId])).rows;
      assert.deepEqual(origin, {invitation_id: null, request_id: created.data.id});
      assert.deepEqual((await expect(200, pro, '/bilateral-invitations/care-context')).agreements,
        [{agreementId: completed.agreementId, invitationId: null, requestId: created.data.id}]);
      assert.deepEqual(await expect(200, pro, '/bilateral-invitations/linked-patients'), [{agreementId: completed.agreementId, displayName:'Ana Ficticia'}]);
      const context = await expect(200, pro, '/admissions/care-context', {agreementId: completed.agreementId});
      assert.ok(context);
      assert.equal((await client.query('SELECT * FROM care_relationships')).rowCount, 0);
      await processQueue();
      assert.equal((await client.query('SELECT * FROM bilateral_request_messages WHERE request_id=$1',[created.data.id])).rowCount, 0);
    });

    await t.test('serializes two simultaneous initial requests and opposing decisions', async () => {
      const blocker = new pg.Client({...config, database: name});
      await blocker.connect();
      try {
        await blocker.query('BEGIN');
        await blocker.query('SELECT pg_advisory_xact_lock(73013,1)');
        const choices = Promise.all([create(bob.id, first), create(bob.id, second)]);
        await waitForLock('bilateral_request_context');
        await blocker.query('COMMIT');
        const responses = await choices;
        assert.deepEqual(responses.map(r => r.status).sort(), [200, 201]);
        const [item] = await list(bob.id);
        const owner = responses[0].status === 201 ? pro : pro2;
        const decisions = await Promise.all([decide(owner,item,'decline'), decide(bob.id,item,'cancel')]);
        assert.deepEqual(decisions.map(r => r.status).sort(), [200,409]);
        assert.equal((await itemFor(bob.id,item.id)).message, undefined);
      } finally { await blocker.end(); }
    });

    await t.test('avoids duplicate invitation processes in both orders and preserves unrelated invitations', async () => {
      const invite = await queued(first.actor, diego);
      await processQueue();
      assert.deepEqual((await create(diego.id)).data, {id: invite.receiptId, status: 'existing_invitation'});
      const request = (await create(eva.id)).data;
      await queued(first.actor, eva);
      await queued(second.actor, eva);
      await processQueue();
      const received = await expect(200, eva.id, '/bilateral-invitations/received');
      assert.equal(received.length, 1);
      assert.equal(received[0].professionalName, second.actor.fullName);
      assert.equal((await itemFor(eva.id,request.id)).status, 'requested');
      const agreement = await create(ana.id);
      assert.deepEqual(agreement.data, {id:completed.agreementId,status:'existing_agreement'});
    });

    await t.test('voluntary withdrawal and suspension preserve relevant deadlines; disablement is terminal', async () => {
      const created = (await create(felix.id)).data;
      const old = await itemFor(pro, created.id);
      await client.query(`UPDATE professional_publication_profiles SET is_public=false,accepts_new_patients=false,row_version=row_version+1 WHERE owner_user_id=$1`,[pro]);
      await client.query("UPDATE bilateral_restrictions SET state='suspended' WHERE psychologist_id=$1",[pro]);
      assert.equal((await decide(pro,old,'accept')).status, 409);
      const waiting = await itemFor(felix.id,created.id);
      assert.equal(waiting.expiresAt, old.expiresAt);
      assert.equal(waiting.status, 'requested');
      await client.query("UPDATE bilateral_restrictions SET state='enabled' WHERE psychologist_id=$1",[pro]);
      assert.equal((await decide(pro,old,'accept')).status, 200);
      await client.query("UPDATE bilateral_restrictions SET state='disabled' WHERE psychologist_id=$1",[pro]);
      await client.query("UPDATE bilateral_restrictions SET state='enabled' WHERE psychologist_id=$1",[pro]);
      assert.equal((await itemFor(felix.id,created.id)).status, 'invalidated');
    });

    await t.test('rejection cooldown, configured durable quota and pending capacity are independent', async () => {
      await client.query('UPDATE bilateral_request_policy SET short_limit=2, inbox_limit=1');
      assert.equal((await create(hilda.id,second)).status, 201);
      const [pending] = await list(hilda.id);
      assert.equal((await create(ines.id,second)).status, 409);
      assert.equal((await decide(pro2,pending,'decline')).status, 200);
      assert.equal((await create(hilda.id,second)).status, 409);
      assert.equal((await create(hilda.id,second)).status, 429);
      assert.equal((await create(ines.id,second)).status, 201);
      await client.query('UPDATE bilateral_request_policy SET short_limit=5, inbox_limit=50');
    });

    await t.test('expiry and accreditation gaps are effective before cleanup and remain terminal', async () => {
      const expiry = (await create(gema.id,second)).data;
      await client.query(`WITH t AS (SELECT clock_timestamp()-interval '169 hours' AS stamp)
        UPDATE bilateral_care_requests SET created_at=t.stamp,professional_deadline=t.stamp+interval '168 hours' FROM t WHERE id=$1`,[expiry.id]);
      assert.equal((await itemFor(gema.id,expiry.id)).status, 'expired');
      const {id} = (await create(jorge.id,expiring)).data;
      await client.query("UPDATE bilateral_care_requests SET accredited_until=clock_timestamp()-interval '1 second' WHERE id=$1",[id]);
      assert.equal((await itemFor(jorge.id,id)).status, 'invalidated');
      assert.equal((await itemFor(jorge.id,id)).message, undefined);
    });

    await t.test('observes uninterrupted exact renewal despite preferences being off', async () => {
      await fixtureAccreditationExpiry(client, expiring, {daysUntilExpiry: 1, keepPreferences: true});
      const {id} = (await create(lucia.id,expiring)).data;
      const previous = (await client.query('SELECT accredited_until FROM bilateral_care_requests WHERE id=$1',[id])).rows[0].accredited_until;
      await client.query(`UPDATE professional_publication_profiles SET is_public=false,accepts_new_patients=false,row_version=row_version+1 WHERE owner_user_id=$1`,[expiring.actor.id]);
      const profile = (await getProfile(expiring.actor)).profile;
      const {version} = await submitManualAccreditation(expiring.actor, {
        rowVersion: profile.rowVersion, ...directoryCredentials(expiring.actor.fullName,'913005'),
      });
      const current = (await getProfile(expiring.actor)).profile;
      await decideManualAccreditation(directoryReviewer, expiring.actor.id, version, directoryReview(current.rowVersion), 'proposal');
      const observed = (await client.query('SELECT accredited_until,state FROM bilateral_care_requests WHERE id=$1',[id])).rows[0];
      assert.ok(observed.accredited_until > previous);
      assert.equal(observed.state, 'requested');
    });


    const acceptForSecond = async patient => {
      const created = await create(patient.id, second);
      assert.equal(created.status, 201, created.message);
      const offered = await itemFor(pro2, created.data.id);
      const accepted = await decide(pro2, offered, 'accept');
      assert.equal(accepted.status, 200, accepted.message);
      return itemFor(patient.id, offered.id);
    };

    await t.test('read clock after the decision row lock and release the cupo after deadline', async () => {
      const request = await acceptForSecond(marta);
      const blocker = new pg.Client({...config, database: name});
      await blocker.connect();
      try {
        const edge = (await client.query(`WITH t AS (SELECT clock_timestamp()+interval '1 second' AS cutoff)
          UPDATE bilateral_care_requests SET created_at=t.cutoff-interval '169 hours',
            professional_deadline=t.cutoff-interval '1 hour',accepted_at=t.cutoff-interval '168 hours',
            patient_deadline=t.cutoff FROM t WHERE id=$1 RETURNING t.cutoff`,[request.id])).rows[0].cutoff;
        await blocker.query('BEGIN');
        await blocker.query('SELECT id FROM bilateral_care_requests WHERE id=$1 FOR UPDATE',[request.id]);
        const decision = decide(marta.id,request,'confirm');
        await waitForLock('bilateral_request_command');
        await delay(Math.max(0, edge.getTime()-Date.now())+100);
        await blocker.query('COMMIT');
        assert.equal((await decision).status,409);
        assert.equal((await itemFor(marta.id,request.id)).status,'expired');
        assert.equal((await client.query('SELECT 1 FROM bilateral_agreements WHERE request_id=$1',[request.id])).rowCount,0);
      } finally { await blocker.end(); }
    });

    await t.test('a contact revocation wins over a concurrent final confirmation', async () => {
      const request = await acceptForSecond(noel);
      const blocker = new pg.Client({...config, database: name});
      await blocker.connect();
      try {
        await blocker.query('BEGIN');
        await blocker.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[noel.id]);
        const confirmation = decide(noel.id,request,'confirm');
        await waitForLock('bilateral_request_context');
        await blocker.query("DELETE FROM contact_verification_state WHERE user_id=$1 AND channel='sms'",[noel.id]);
        await blocker.query('COMMIT');
        assert.equal((await confirmation).status,409);
        assert.equal((await itemFor(noel.id,request.id)).status,'invalidated');
        assert.equal((await client.query('SELECT 1 FROM bilateral_agreements WHERE request_id=$1',[request.id])).rowCount,0);
      } finally { await blocker.end(); }
    });

    await t.test('a failing COMMIT leaves confirmation retryable with the original operation', async () => {
      const request = await acceptForSecond(olga);
      await client.query(`CREATE FUNCTION test_deny_commit() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'isolated fixture COMMIT failure'; END $$;
        CREATE CONSTRAINT TRIGGER test_deny_commit AFTER INSERT ON bilateral_agreements DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION test_deny_commit()`);
      const receipt = operation();
      try {
        assert.equal((await decide(olga.id,request,'confirm',receipt)).status,503);
        assert.equal((await itemFor(olga.id,request.id)).status,'awaiting_confirmation');
        assert.equal((await client.query('SELECT 1 FROM bilateral_agreements WHERE request_id=$1',[request.id])).rowCount,0);
      } finally {
        await client.query('DROP TRIGGER test_deny_commit ON bilateral_agreements; DROP FUNCTION test_deny_commit()');
      }
      const retried = await decide(olga.id,request,'confirm',receipt);
      assert.equal(retried.status,200,retried.message);
      assert.deepEqual((await decide(olga.id,request,'confirm',receipt)).data,retried.data);
    });

    await t.test('unlinks the request-origin agreement through the existing unilateral flow', async () => {
      await expect(200, ana.id, '/bilateral-invitations/' + completed.agreementId + '/unlink',
        {...operation(),confirmed:true,expectedVersion:1});
      assert.deepEqual(await expect(200, pro, '/bilateral-invitations/linked-patients'), []);
      assert.equal((await expect(200, ana.id, '/bilateral-invitations/agreements'))[0].status, 'unlinked');
      assert.equal((await client.query("SELECT 1 FROM bilateral_events WHERE request_id=$1 AND action='unlinked'",[completed.id])).rowCount, 1);
    });

    const proof = await professional('Lectura', '913006');
    const proofId = proof.actor.id;
    const message = 'Mensaje ficticio de lectura protegida';
    async function seedMessage(slug, order, target = proof) {
      const patient = await caller(slug, order);
      const created = await create(patient.id, target, {...operation(), message});
      assert.equal(created.status, 201);
      return {author: patient.id, id: created.data.id, version: 1};
    }
    const restrictions = (connection, state) => connection.query(
      'UPDATE bilateral_restrictions SET state=$2 WHERE psychologist_id=$1', [proofId, state]);

    async function assertReadFirst(t, item, transition) {
      const beforeCommit = Promise.withResolvers(), allowCommit = Promise.withResolvers();
      const committed = Promise.withResolvers(), allowResponse = Promise.withResolvers();
      const events = [];
      let readerPid, reading, change, writer;
      trackDecryption(t, () => events.push('decrypted'));
      instrumentRequest(t, proofId, 'list', {
        started(pid) { readerPid = pid; },
        async beforeCommit() { beforeCommit.resolve(); await allowCommit.promise; },
        async afterCommit() { committed.resolve(); await allowResponse.promise; },
      });
      try {
        reading = http(proofId, path);
        await reached(beforeCommit, reading);
        if (transition === 'cancel') {
          change = decide(item.author, item, 'cancel');
          await waitForLock('bilateral_request_context', readerPid);
        } else {
          writer = new pg.Client({...config, database: name});
          await writer.connect();
          change = restrictions(writer, 'disabled');
          assert.equal(await lockOrProjection(writer.processID, readerPid), 'blocked');
        }

        // Force the competing change to commit before returning COMMIT to the HTTP
        // service. The old implementation decrypts only after that release.
        allowCommit.resolve();
        await reached(committed, reading);
        const changed = await change;
        assert.equal(transition === 'cancel' ? changed.status : changed.rowCount, transition === 'cancel' ? 200 : 1);
        events.push('revoked');
        allowResponse.resolve();
        const response = await reading;
        assert.equal(response.status, 200);
        const row = response.data.find(row => row.id === item.id);
        assert.equal(row.message, message);
        assert.equal(response.cache, 'no-store');
        assert.doesNotMatch(JSON.stringify(row), /"envelope"|"messageAccreditedUntil"/);
        assert.deepEqual(events, ['decrypted','revoked']);
        assert.equal((await itemFor(proofId,item.id)).message, undefined);
        assert.deepEqual(events, ['decrypted','revoked']);
      } finally {
        allowCommit.resolve();
        allowResponse.resolve();
        await Promise.allSettled([reading,change]);
        if (writer) await writer.end();
      }
    }

    await t.test('a read ahead of concurrent cancellation decrypts under the lock and later reads omit the message', async t => {
      const item = await seedMessage('LecturaCancelar', 15);
      await assertReadFirst(t, item, 'cancel');
    });

    await t.test('a read ahead of concurrent restriction revocation decrypts before that revocation can commit', async t => {
      const item = await seedMessage('LecturaRevocar', 16);
      try { await assertReadFirst(t, item, 'disable'); }
      finally { await restrictions(client, 'enabled'); }
    });

    await t.test('a restriction that acquires the lock first allows no recipient decryption and preserves the suspended author view', async t => {
      const item = await seedMessage('LecturaSuspendida', 17);
      const started = Promise.withResolvers();
      const writer = new pg.Client({...config, database: name});
      await writer.connect();
      let response;
      let projectedEnvelope = false;
      const decrypt = trackDecryption(t);
      instrumentRequest(t, proofId, 'list', {
        started: started.resolve,
        projected(rows) { projectedEnvelope = rows.some(row => row.envelope); },
      });
      try {
        await writer.query('BEGIN');
        await restrictions(writer, 'suspended');
        response = http(proofId, path);
        const pid = await reached(started, response);
        assert.equal(await lockOrProjection(pid,writer.processID), 'blocked');
        await writer.query('COMMIT');
        const denied = await response;
        assert.equal(denied.status, 200);
        assert.equal(denied.data.find(row => row.id === item.id).message, undefined);
        assert.equal(projectedEnvelope, false);
        assert.equal(decrypt.callCount(), 0);

        const own = await itemFor(item.author,item.id);
        assert.equal(own.message, message);
        assert.equal(own.actionsAvailable, false);
        assert.equal(decrypt.callCount(), 1);

        await restrictions(writer, 'disabled');
        const terminal = await itemFor(item.author,item.id);
        assert.equal(terminal.status, 'invalidated');
        assert.equal(terminal.message, undefined);
        assert.equal(decrypt.callCount(), 1);
      } finally {
        await writer.end();
        await Promise.allSettled([response]);
        await restrictions(client, 'enabled');
      }
    });

    async function ensureDeadline(t, stage) {
      const fixtures = {projection: ['LecturaCaduca',18], commit: ['LecturaCommitCaduca',19], session: ['LecturaSesionCaduca',20]};
      const item = await seedMessage(...fixtures[stage]);
      // Keep the request cutoff inside the test JWT's lifetime so only the
      // selected boundary is crossed. Move the application clock at that boundary.
      const {rows:[row]} = await client.query(`WITH stamp AS (SELECT clock_timestamp()+interval '10 minutes' AS cutoff)
        UPDATE bilateral_care_requests SET created_at=stamp.cutoff-interval '168 hours',professional_deadline=stamp.cutoff
        FROM stamp WHERE id=$1 RETURNING stamp.cutoff`, [item.id]);
      let simulatedNow, sessionExpiry;
      const now = Date.now;
      t.mock.method(Date, 'now', () => simulatedNow ?? now());
      let decryptions = 0;
      const cutoff = row.cutoff.getTime() + 1;
      trackDecryption(t, () => { decryptions++; });
      instrumentRequest(t, item.author, 'list', {
        started(_pid, expires) { sessionExpiry = expires; },
        projected(rows) {
          assert.ok(rows.find(row => row.id === item.id).envelope);
          if (stage === 'projection') simulatedNow = cutoff;
        },
        afterCommit() {
          if (stage === 'commit') simulatedNow = cutoff;
          if (stage === 'session') simulatedNow = sessionExpiry * 1000 + 1;
        },
      });
      const response = await http(item.author, path);
      simulatedNow = undefined;
      assert.doesNotMatch(JSON.stringify(response), /Mensaje ficticio de lectura protegida|"envelope"|"messageAccreditedUntil"/);
      if (stage === 'session') {
        assert.equal(response.status, 401);
        assert.equal(response.data, undefined);
      } else {
        assert.equal(response.status, 200);
        assert.equal(response.data.find(row => row.id === item.id).message, undefined);
      }
      assert.equal(decryptions, stage === 'projection' ? 0 : 1);
    }

    await t.test('a message that expires before in-transaction decryption is never opened', async t => {
      await ensureDeadline(t, 'projection');
    });

    await t.test('a message that expires during COMMIT is omitted from the response', async t => {
      await ensureDeadline(t, 'commit');
    });

    await t.test('a session that expires during COMMIT returns 401 without protected data', async t => {
      await ensureDeadline(t, 'session');
    });

    await t.test('a PostgreSQL COMMIT failure releases no plaintext from the authorized read', async t => {
      const live = await seedMessage('LecturaRollback', 21);
      const expiring = await seedMessage('LecturaRollbackCaduca', 22);
      await client.query(`WITH stamp AS (SELECT clock_timestamp()-interval '1 minute' AS cutoff)
        UPDATE bilateral_care_requests SET created_at=stamp.cutoff-interval '168 hours',professional_deadline=stamp.cutoff
        FROM stamp WHERE id=$1`,[expiring.id]);
      await client.query(`CREATE FUNCTION test_deny_read_commit() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'isolated fixture read COMMIT failure'; END $$;
        CREATE CONSTRAINT TRIGGER test_deny_read_commit AFTER UPDATE ON bilateral_care_requests
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (OLD.state='requested' AND NEW.state='expired')
        EXECUTE FUNCTION test_deny_read_commit()`);
      const decrypt = trackDecryption(t);
      try {
        const response = await http(live.author, path);
        assert.equal(response.status, 503);
        assert.equal(response.data, undefined);
        assert.doesNotMatch(JSON.stringify(response), /Mensaje ficticio|envelope|fixture/);
        assert.equal(decrypt.callCount(),1);
        assert.equal((await client.query('SELECT state FROM bilateral_care_requests WHERE id=$1',[expiring.id])).rows[0].state,'requested');
      } finally {
        await client.query('DROP TRIGGER test_deny_read_commit ON bilateral_care_requests; DROP FUNCTION test_deny_read_commit()');
      }
    });

    await t.test('creation waits for the owner before taking the bilateral lock during concurrent publication', async t => {
      const target = await professional('PublicacionConcurrente','913007',{publishes:false});
      const patient = await caller('CrearPublicacion',23);
      const writer = new pg.Client({...config,database:name});
      await writer.connect();
      const started = Promise.withResolvers(), releaseProjection = Promise.withResolvers();
      let projected = false, attempts = 0, creation;
      instrumentRequest(t, patient.id, 'create', {
        started(pid) { attempts++; started.resolve(pid); },
        async projected() { projected = true; await releaseProjection.promise; },
      });
      try {
        await writer.query('BEGIN');
        await writer.query('SELECT id FROM users WHERE id=$1 FOR NO KEY UPDATE',[target.actor.id]);
        await writer.query(`UPDATE professional_publication_profiles SET is_public=true,row_version=row_version+1
          WHERE owner_user_id=$1`,[target.actor.id]);
        creation = create(patient.id,target);
        const pid = await reached(started,creation);
        const observed = await lockOrProjection(pid,writer.processID,() => projected);
        const {rows:[lock]} = await client.query(`SELECT EXISTS (SELECT 1 FROM pg_locks
          WHERE pid=$1 AND granted AND locktype='advisory' AND classid=73013 AND objid=1) AS held`,[pid]);
        await writer.query('COMMIT');
        releaseProjection.resolve();
        const response = await creation;
        assert.equal(response.status,201);
        assert.equal(observed,'blocked');
        assert.equal(lock.held,false);
        assert.equal(attempts,1);
      } finally {
        releaseProjection.resolve();
        await writer.end();
        await Promise.allSettled([creation]);
      }
    });
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    const {closeAdmission} = await import('../src/modules/admission/admission.service.js');
    await closeAdmission();
    await closeBilateral();
    Object.assign(db, originalDb);
    if (pool) await pool.end();
    if (runtime) await runtime.end();
    if (client) await client.end();
    await control.end();
  }
});
