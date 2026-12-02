import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {conditionsVersion} from '../src/modules/bilateral/bilateral.policy.js';
import {validateRequest} from '../src/modules/bilateral/public-requests.service.js';

test('request messages use Unicode code points and are optional plain text', () => {
  const id = randomUUID(), operationId = randomUUID();
  assert.deepEqual(validateRequest('create', {operationId}, id), {operationId, message: ''});
  const message = '🌱'.repeat(300);
  assert.equal(validateRequest('create', {operationId, message}, id).message, message);
  for (const invalid of [message + 'x', '\u0000', '\ud800', {text: 'hola'}]) {
    assert.throws(() => validateRequest('create', {operationId, message: invalid}, id), {status: 400});
  }
  assert.throws(() => validateRequest('create', {operationId, patientId: 'foreign'}, id), {status: 400});
});

test('decisions require an explicit current version and exact consent fields', () => {
  const id = randomUUID();
  const base = {operationId: randomUUID(), expectedVersion: 1, confirmed: true, conditionsVersion, conditionsHash: 'a'.repeat(64)};
  assert.deepEqual(validateRequest('confirm', base, id), base);
  for (const changes of [{expectedVersion: 0}, {expectedVersion: 2147483648}, {confirmed: false}, {conditionsHash: ''}]) {
    assert.throws(() => validateRequest('confirm', {...base, ...changes}, id));
  }
  assert.throws(() => validateRequest('cancel', base, id), {status: 400});
});
