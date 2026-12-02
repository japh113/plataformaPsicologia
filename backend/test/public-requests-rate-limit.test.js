import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {request} from 'node:http';
import {performance} from 'node:perf_hooks';
import {randomUUID} from 'node:crypto';
import express from 'express';
import jwt from 'jsonwebtoken';

const fixtureId = randomUUID();
const protectedEndpoints = [
  ['GET', ''], ['GET', '/summary'], ['POST', '/professional/' + fixtureId],
  ...['accept', 'decline', 'cancel', 'withdraw', 'confirm'].map(op => ['POST', '/' + fixtureId + '/' + op]),
];

async function startRouter(t, fixture) {
  const configuration = {
    VERIFICATION_DELIVERY: 'simulated', BILATERAL_ENABLED: 'true', PUBLIC_CARE_REQUESTS_ENABLED: 'true',
    UNIFIED_CARE_ENABLED: 'true', ADMISSION_ENABLED: 'true', EPISODE_TEST_RUN_ID: fixtureId,
    BILATERAL_SECRET: 'disposable-public-requests-limiter-test-key',
    BILATERAL_DATABASE_URL: 'postgresql://unused:unused@127.0.0.1/psicopanel_episode_limiter',
  };
  const previous = Object.fromEntries(Object.keys(configuration).map(key => [key, process.env[key]]));
  Object.assign(process.env, configuration);
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const {default: env} = await import('../src/config/env.js');
  const oldDirectory = env.directoryEnabled;
  env.directoryEnabled = true;
  t.after(() => { env.directoryEnabled = oldDirectory; });
  const {default: db} = await import('../src/config/db.js');
  const lookup = t.mock.method(db, 'query', async () => { throw new Error('private-fixture-auth-query'); });
  const logger = t.mock.method(console, 'error', () => {});

  // Exercise the production middleware with independently controlled clocks.
  let monotonic = 0;
  t.mock.method(performance, 'now', () => monotonic);
  t.mock.timers.enable({apis: ['Date'], now: Date.UTC(2026, 0, 1)});
  const {default: router} = await import('../src/modules/bilateral/public-requests.routes.js?' + fixture);
  const app = express();
  app.set('trust proxy', 'loopback');
  app.use('/api/care-requests', router);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const token = jwt.sign({sub: 'private-fixture-account', sv: 0}, env.jwtSecret, {expiresIn: '1h'});

  function call(path, {source = '127.0.0.1', method = 'GET', headers = {}, body} = {}) {
    return new Promise((resolve, reject) => {
      const req = request({
        host: '127.0.0.1', port: server.address().port, localAddress: source, method,
        path: '/api/care-requests' + path, headers: {Authorization: 'Bearer ' + token, ...headers},
      }, response => {
        const chunks = [];
        response.on('data', chunk => chunks.push(chunk));
        response.on('error', reject);
        response.on('end', () => resolve({
          status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString(),
        }));
      });
      req.on('error', reject);
      req.end(body);
    });
  }
  return {call, lookup, logger, advanceMonotonic: milliseconds => { monotonic += milliseconds; }};
}

function assertLimited(response) {
  assert.equal(response.status, 429);
  assert.ok(Number(response.headers['retry-after']) > 0);
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.equal(response.headers['referrer-policy'], 'no-referrer');
  const {success, message, details = null, ...extra} = JSON.parse(response.body);
  assert.deepEqual(extra, {});
  assert.equal(success, false);
  assert.equal(typeof message, 'string');
  assert.equal(details, null);
  assert.doesNotMatch(response.body, /private-fixture|Bearer|unused/);
}

test('public requests bound each socket peer before JSON and authentication, despite forged forwarding headers', async t => {
  const {call, lookup, logger, advanceMonotonic} = await startRouter(t, 'peer-budget');
  for (let index = 0; index < 180; index++) {
    const response = await call(index % 2 ? '/summary' : '');
    assert.equal(response.status, 503, 'a valid session should reach the fixture authentication lookup within budget');
    assert.ok(response.headers.ratelimit, 'the library applies its rate limit to admitted requests');
  }
  assert.equal(lookup.mock.callCount(), 180);
  for (const [index, [method, path]] of protectedEndpoints.entries()) {
    assertLimited(await call(path, {
      method,
      headers: {
        'X-Forwarded-For': '192.0.2.' + (index + 1),
        Forwarded: 'for=198.51.100.' + (index + 1),
        'X-Real-IP': '203.0.113.' + (index + 1),
        ...(method === 'POST' && {'Content-Type': 'application/json'}),
      },
      ...(method === 'POST' && {body: '{private-fixture-malformed-json'}),
    }));
  }
  assert.equal(lookup.mock.callCount(), 180);
  assert.equal((await call('/summary', {source: '127.0.0.2'})).status, 503, 'another socket peer still has budget');

  advanceMonotonic(60_001);
  const libraryLimited = await call('/summary');
  assertLimited(libraryLimited);
  assert.ok(libraryLimited.headers.ratelimit);
  assert.equal(lookup.mock.callCount(), 181, 'the library still denies when its own clock has not rolled over');

  t.mock.timers.tick(60_001);
  assert.equal((await call('/summary')).status, 503, 'notification reads resume when both windows reset');
  assert.equal(lookup.mock.callCount(), 182);
  assert.equal(logger.mock.callCount(), 0);
});

test('public requests share a pre-authentication process budget across distinct socket peers and endpoints', async t => {
  const {call, lookup, logger, advanceMonotonic} = await startRouter(t, 'process-budget');
  for (const [lastOctet, count] of [[1, 180], [2, 180], [3, 180], [4, 60]]) {
    for (let index = 0; index < count; index++) {
      const response = await call(index % 2 ? '/summary' : '', {source: '127.0.0.' + lastOctet});
      assert.equal(response.status, 503);
    }
  }
  assert.equal(lookup.mock.callCount(), 600);
  assertLimited(await call('/summary', {source: '127.0.0.5', headers: {'X-Forwarded-For': '192.0.2.5'}}));
  assertLimited(await call('/professional/' + fixtureId, {
    source: '127.0.0.6', method: 'POST', headers: {'Content-Type': 'application/json'},
    body: '{private-fixture-malformed-json',
  }));
  assert.equal(lookup.mock.callCount(), 600, 'the aggregate rejection happens before either parser or account lookup');
  advanceMonotonic(60_001);
  t.mock.timers.tick(60_001);
  assert.equal((await call('/summary', {source: '127.0.0.5'})).status, 503);
  assert.equal(lookup.mock.callCount(), 601);
  assert.equal(logger.mock.callCount(), 0);
});
