import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import React, { act } from 'react';
import { installReactDomHost } from './helpers/reactDomHost.js';

const document = installReactDomHost();
document.visibilityState = 'visible';
Object.assign(window, { setInterval, clearInterval });
const { createRoot } = await import('react-dom/client');
const sourceModule = source => ({ url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true });
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../api/client') {
      return sourceModule('export const apiRequest = (...args) => globalThis.fixtureCareRequest(...args);');
    }
    if (specifier === '../components/individualCareState') {
      return sourceModule('export const firstConsultationEnabled = true, agreementCare = () => [];');
    }
    if (specifier === '../components/useCareRead' || specifier === '../components/useVisibleCareRefresh') {
      return nextResolve(`${specifier}.js`, context);
    }
    return nextResolve(specifier, context);
  },
});
const { useCareOverview } = await import('../src/utils/useCareOverview.js');
hooks.deregister();

async function mountOverview(t, professional = true) {
  let time = 1000;
  t.mock.method(performance, 'now', () => time);
  t.mock.method(Date, 'now', () => time);
  let overview;
  const reads = [];
  const paths = [];
  const response = id => ({ data: [{ id }] });
  let links = () => ({ data: [] });
  let consultation = () => professional ? response('initial') : { data: [] };
  globalThis.fixtureCareRequest = async (path, { signal }) => {
    paths.push(path);
    if (path === '/bilateral-invitations/agreements') return links();
    if (path !== '/admissions/consultations') return { data: [] };
    reads.push(signal);
    return consultation();
  };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  t.after(async () => {
    await act(async () => root.unmount());
    document.body.removeChild(container);
    delete globalThis.fixtureCareRequest;
    document.visibilityState = 'visible';
  });
  function View({ scope }) {
    overview = useCareOverview(scope, professional);
    return null;
  }
  const render = scope => act(async () => root.render(React.createElement(View, { scope })));
  await render('first-session');
  return {
    reads, paths, response, render,
    get overview() { return overview; },
    advance(ms) { time += ms; },
    answer(callback) { consultation = callback; },
    answerLinks(callback) { links = callback; },
  };
}

test('calendar and booking reuse a recent complete overview and revalidate on return to visibility', async t => {
  const h = await mountOverview(t);
  await act(async () => h.overview.refreshAppointments());
  await act(async () => h.overview.refreshAppointments());
  assert.equal(h.reads.length, 1);

  h.advance(9000);
  document.visibilityState = 'hidden';
  await act(async () => window.dispatchEvent(new Event('focus')));
  assert.equal(h.reads.length, 1);
  document.visibilityState = 'visible';
  await act(async () => document.dispatchEvent(new Event('visibilitychange')));
  assert.equal(h.reads.length, 2);

  h.answer(() => { throw Object.assign(new Error('Fixture denied'), { status: 403 }); });
  await act(async () => h.overview.refreshAppointments(true));
  assert.equal(h.overview.consultations.data, null);
  h.answer(() => ({ ...h.response('partial'), incomplete: true }));
  await act(async () => h.overview.refreshAppointments());
  assert.equal(h.overview.consultations.incomplete, true);
  h.answer(() => h.response('restored'));
  await act(async () => h.overview.refreshAppointments());
  assert.equal(h.reads.length, 5);
  assert.deepEqual(h.overview.consultations.data, [{ id: 'restored' }]);
});

test('calendar reloads after a write and discards a late response from a replaced session', async t => {
  const h = await mountOverview(t);
  let resolveOlder;
  h.answer(() => new Promise(resolve => { resolveOlder = resolve; }));
  await act(async () => { void h.overview.refreshAppointments(true); });
  h.advance(1);
  h.overview.invalidateAppointments();
  await act(async () => { void h.overview.refreshAppointments(); });
  h.answer(() => h.response('written'));
  await act(async () => resolveOlder(h.response('before-write')));
  assert.equal(h.reads.length, 3);
  assert.deepEqual(h.overview.consultations.data, [{ id: 'written' }]);

  h.answer(() => new Promise(resolve => { resolveOlder = resolve; }));
  await act(async () => { void h.overview.refreshAppointments(true); });
  h.answer(() => h.response('next-session'));
  await h.render('second-session');
  assert.equal(h.reads[3].aborted, true);
  await act(async () => resolveOlder(h.response('obsolete')));
  assert.deepEqual(h.overview.consultations.data, [{ id: 'next-session' }]);
});

const patientOverviewPaths = ['/bilateral-invitations/agreements', '/admissions', '/admissions/consultations'];

test('refreshing invitations checks links without repeating confirmed empty clinical lists', async t => {
  const h = await mountOverview(t, false);
  assert.deepEqual(h.paths, patientOverviewPaths);
  h.advance(8000);
  await act(async () => h.overview.refreshPatientOverview());
  assert.deepEqual(h.paths.slice(3), [patientOverviewPaths[0]]);

  h.advance(1000);
  await act(async () => window.dispatchEvent(new Event('focus')));
  assert.deepEqual(h.paths.slice(4), patientOverviewPaths);

  h.answerLinks(() => ({ data: [{ id: 'linked-elsewhere', status: 'completed' }] }));
  h.answer(() => h.response('new-consultation'));
  await act(async () => h.overview.refreshPatientOverview());
  assert.deepEqual(h.paths.slice(7), patientOverviewPaths);
  assert.deepEqual(h.overview.consultations.data, [{ id: 'new-consultation' }]);

  h.answerLinks(() => ({ data: [{ id: 'linked-elsewhere', status: 'unlinked' }] }));
  h.answer(() => ({ data: [] }));
  await act(async () => h.overview.reload(false, true));
  assert.deepEqual(h.paths.slice(10), patientOverviewPaths);
  await act(async () => h.overview.refreshPatientOverview());
  assert.deepEqual(h.paths.slice(13), patientOverviewPaths);
});

test('invitation refresh revalidates failed or partial results and a new session starts with full reads', async t => {
  const h = await mountOverview(t, false);
  h.answerLinks(() => { throw Object.assign(new Error('Links unavailable'), { status: 503 }); });
  h.answer(() => ({ data: [], incomplete: true }));
  await act(async () => h.overview.refreshPatientOverview());
  assert.deepEqual(h.paths.slice(3), patientOverviewPaths);
  assert.equal(h.overview.links.error, 'Links unavailable');
  assert.equal(h.overview.consultations.incomplete, true);

  h.answerLinks(() => ({ data: [] }));
  await act(async () => h.overview.refreshPatientOverview());
  assert.deepEqual(h.paths.slice(6), patientOverviewPaths);
  h.answer(() => ({ data: [] }));
  await act(async () => h.overview.refreshPatientOverview());
  assert.deepEqual(h.paths.slice(9), patientOverviewPaths);
  await h.render('second-session');
  assert.deepEqual(h.paths.slice(12), patientOverviewPaths);
});

test('an invitation refresh cannot satisfy a required consultation read after a write', async t => {
  const h = await mountOverview(t, false);
  let releaseLinks;
  h.answerLinks(() => new Promise(resolve => { releaseLinks = resolve; }));
  h.overview.invalidateAppointments();
  h.advance(1);
  await act(async () => { void h.overview.refreshPatientOverview(); });
  h.answer(() => h.response('confirmed-after-write'));
  await act(async () => { void h.overview.refreshAppointments(); });
  assert.deepEqual(h.paths.slice(3), [patientOverviewPaths[0]]);
  await act(async () => releaseLinks({ data: [] }));
  assert.deepEqual(h.paths.slice(3), [patientOverviewPaths[0], patientOverviewPaths[2]]);
  assert.deepEqual(h.overview.consultations.data, [{ id: 'confirmed-after-write' }]);
});
