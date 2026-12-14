const assert = require('node:assert/strict');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const { chromium, request } = require('playwright');

const root = process.env.REVIEW_BASE;
const results = [], events = [], screenshots = [];
let browser, professional, patient, current, expected, selectedPage, selfInterview, directedInterview;
let interviewRevokedAt;
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const heading = (scope, name) => scope.getByRole('heading', { name, exact: true });
const nav = (page, desktop = false) => page.getByRole('navigation', { name: 'Navegación ' + (desktop ? 'principal' : 'móvil') });
const save = () => fs.writeFileSync('/control/results.json', JSON.stringify({ results, events, screenshots }, null, 2));
const summary = (page, title) => page.locator('summary').filter({ hasText: title });
const civilDate = new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeZone: 'UTC' });
const shortCivilDate = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: 'UTC' });
const civilMonth = new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const agendaDateTrigger = page => page.getByRole('button', { name: /^Ir a una fecha/ });

async function selectAgendaDate(page, date) {
  await agendaDateTrigger(page).click();
  const picker = page.getByRole('dialog', { name: 'Ir a una fecha' });
  const dateValue = new Date(date + 'T00:00:00Z');
  const month = civilMonth.format(dateValue);
  const day = button(picker, civilDate.format(dateValue));
  const caption = picker.getByRole('button', { name: /^Cambiar mes y año/ });
  if (!(await caption.getAttribute('aria-label')).toLowerCase().includes(month.toLowerCase())) {
    await caption.click();
    await button(picker, month[0].toLocaleUpperCase('es-MX') + month.slice(1)).click();
  }
  await day.click();
}

async function screenshot(id, page) {
  const file = 'screenshots/' + id + '.png';
  const showcase = /^(?:0[1-8]|1[1-8]|2[0-3])-/.test(id);
  const viewport = page.viewportSize();
  const main = page.getByRole('main');
  const scroll = await main.evaluate(node => ({ top: node.scrollTop, height: node.scrollHeight, width: node.scrollWidth, client: node.clientWidth }));
  if (showcase) {
    assert.ok(scroll.width <= scroll.client, id + ' desborda la ficha');
    await page.setViewportSize({ ...viewport, height: Math.max(viewport.height, scroll.height + 8) });
    await main.evaluate(node => { node.scrollTop = 0; });
  }
  try {
    await page.screenshot({
      path: '/evidence/' + file, fullPage: true, animations: 'disabled', maskColor: '#475569',
      mask: [page.locator('input[type=password]:visible, input[type=email]:visible, textarea:visible'), page.getByText(/@|Password demo:/).filter({ visible: true })],
    });
  } finally {
    if (showcase) {
      await page.setViewportSize(viewport);
      await main.evaluate((node, top) => { node.scrollTop = top; }, scroll.top);
    }
  }
  screenshots.push({ file, scenario: current, secretsMasked: true });
}

async function scenario(id, work, statuses = []) {
  current = id;
  expected = new Set(statuses);
  try {
    await work();
    await screenshot(id, selectedPage);
    results.push({ id, status: 'PASS' });
  } catch (error) {
    fs.writeFileSync('/control/browser-failure.txt', error.stack || error.message);
    results.push({ id, status: 'FAIL', failureCategory: error.name === 'TimeoutError' ? 'timeout' : 'assertion' });
    if (selectedPage) await screenshot(id + '-failure', selectedPage).catch(() => {});
    throw error;
  } finally {
    save();
  }
  console.log(id + ' PASS');
}

async function login(who, width) {
  const context = await browser.newContext({ viewport: { width, height: 800 }, locale: 'es-MX' });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', () => events.push({ scenario: current, type: 'pageerror', expected: false }));
  page.on('response', response => {
    if (response.status() >= 400) events.push({ scenario: current, type: 'http', status: response.status(), expected: expected.has(response.status()) });
    if (current === 'CARE04' && directedInterview) {
      const endpoint = new URL(response.url()).pathname;
      const detail = '/api/admissions/consultations/' + directedInterview.id;
      if (endpoint === detail + '/revoke-admission' && response.ok()) interviewRevokedAt = Date.now();
      if (response.status() === 404 && !expected.has(404)) console.log('CARE04 unexpected response', JSON.stringify({
        method: response.request().method(), route: endpoint.replace(/[a-f0-9-]{36}/g, ':id'), sameAssignment: endpoint === detail,
        acknowledged: Boolean(interviewRevokedAt),
        requestedBeforeAcknowledgement: Boolean(interviewRevokedAt && response.request().timing().startTime <= interviewRevokedAt),
      }));
    }
    if (response.status() === 429 && !expected.has(429)) {
      const endpoint = new URL(response.url()).pathname.replace(/[a-f0-9-]{36}/g, ':id');
      console.log('Unexpected 429', endpoint, response.headers()['retry-after'], response.headers()['ratelimit']);
    }
  });
  await page.goto(root);
  await page.getByLabel(/correo/i).first().fill(who + '@bilateral.invalid');
  await page.locator('input[name=password]').fill('Episode-Demo-Only-284!');
  await button(page, 'Entrar').click();
  await nav(page, width >= 768).waitFor();
  return page;
}

async function bilateral(page, path, data) {
  return page.evaluate(async ({ path, data }) => {
    const response = await fetch('http://api:5000/api/bilateral-invitations' + path, {
      method: data ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + localStorage.getItem('psicopanel_auth_token'), 'Content-Type': 'application/json' },
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
    return { status: response.status, data: (await response.json()).data };
  }, { path, data });
}

async function openCareList(page, name) {
  const back = button(page, 'Volver a ' + name);
  if (await back.count()) await back.click();
  else await button(nav(page, name === 'Mis pacientes'), name).click();
}

async function openProfessional() {
  await openCareList(professional, 'Mis pacientes');
  await button(professional, 'Abrir atención de bq2').click();
  await heading(professional, 'bq2').waitFor();
}

async function openPatient(professionalName = 'Profesional ficticio bp2') {
  await openCareList(patient, 'Mi atención');
  const card = patient.getByRole('article').filter({ has: heading(patient, professionalName) });
  await button(card, 'Ver atención').click();
  await heading(patient, professionalName).waitFor();
}

async function confirmed(page, path, data) {
  return page.evaluate(async ({ path, data }) => {
    const response = await fetch('http://api:5000/api/admissions' + path, {
      method: data ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + localStorage.getItem('psicopanel_auth_token'), 'Content-Type': 'application/json' },
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
    return { status: response.status, body: await response.json() };
  }, { path, data });
}

async function assertAdmissionConsent(page, assignment) {
  const detail = await confirmed(page, '/' + assignment.id);
  assert.equal(detail.status, 200);
  const terms = detail.body.data.consentText;
  const reference = 'Episodio ' + assignment.episodeId + '.';
  assert.ok(terms.includes(reference));
  const paragraph = page.getByRole('region', { name: 'Entrevista inicial', exact: true }).getByText(reference);
  await paragraph.waitFor();
  const displayed = await paragraph.locator('..').getByRole('paragraph').allTextContents();
  assert.equal(displayed.join(' '), terms);
}

const focus = async page => {
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
};
const label = (page, text) => page.getByLabel(text, { exact: true });
const statusBox = page => page.getByRole('region', { name: 'Estado de la primera consulta' });
const appointmentRow = (scope, hour, status) => scope.locator('li').filter({
  hasText: new RegExp(' · ' + hour + '.* · ' + status),
});
const tab = (page, name) => page.getByRole('tablist', { name: 'Secciones de esta atención' })
  .getByRole('tab', { name, exact: true });

function steps() {
  const acts = [];
  return {
    async click(page, name) {
      await button(page, name).click();
      acts.push(name);
    },
    async select(page, name, value) {
      await page.getByLabel(name).selectOption(value);
      acts.push(name);
    },
    async check(field, name) {
      await field.evaluate(input => input.closest('label').click());
      assert.equal(await field.isChecked(), true);
      acts.push(name);
    },
    async fill(page, name, value) {
      await page.getByLabel(name).fill(value);
      acts.push(name);
    },
    assertCount(expected) { assert.equal(acts.length, expected, acts.join(' · ')); },
  };
}

async function conclude(flow, hour, daysAgo, { assignmentId, professionalName } = {}) {
  await focus(professional);
  if (current === 'CARE02') await screenshot('04-entrevista-recibida', professional);
  const review = assignmentId && professional.waitForResponse(response =>
    new URL(response.url()).pathname === '/api/admissions/consultations/' + assignmentId + '/care-review'
      && response.request().method() === 'POST');
  await flow.click(professional, 'Confirmar entrevista para iniciar la atención');
  if (review) assert.equal((await review).status(), 200);
  await professional.getByRole('heading', { name: 'Entrevista confirmada', exact: true }).waitFor();
  await focus(patient);
  // CARE04 crosses a second agreement in another browser context. Open that
  // agreement after the committed review instead of relying on focus polling.
  if (professionalName) await openPatient(professionalName);
  await button(patient, 'Aceptar tratamiento').waitFor();
  if (current === 'CARE02') await screenshot('05-consentimiento-pendiente', patient);
  await flow.click(patient, 'Aceptar tratamiento');
  await patient.getByRole('heading', { name: 'Tratamiento aceptado', exact: true }).waitFor();
  await focus(professional);
  const activation = assignmentId && professional.waitForResponse(response =>
    new URL(response.url()).pathname === '/api/admissions/consultations/' + assignmentId + '/activate'
      && response.request().method() === 'POST' && response.status() === 200);
  await flow.click(professional, 'Iniciar tratamiento');
  const consentId = activation && (await activation).request().postDataJSON().consentId;
  const agenda = professional.getByRole('dialog', { name: 'Agendar primera cita' });
  await agenda.waitFor();
  if (current === 'CARE02') {
    await button(agenda, 'Volver a la ficha').click();
    await heading(professional, 'Tratamiento activo').waitFor();
    await screenshot('06-tratamiento-iniciado', professional);
    await button(professional, 'Agendar primera cita').click();
  }
  const date = new Date(Date.now() - daysAgo * 24 * 3600 * 1000).toISOString().slice(0, 10);
  await flow.fill(professional, 'Fecha de la primera cita', date);
  const slot = agenda.locator(`input[type=radio][value="${hour}"]`);
  await slot.waitFor({ state: 'attached' });
  assert.equal(await agenda.locator('input[type=radio][value="04:00"]').count(), 0);
  await flow.check(slot, 'Hora de inicio');
  if (current === 'CARE02') {
    await screenshot('09-agenda-desde-la-ficha', professional);
    await professional.keyboard.press('Escape');
    await agenda.waitFor({ state: 'hidden' });
    await professional.waitForFunction(() => document.activeElement?.textContent.includes('Agendar primera cita'));
    await button(professional, 'Agendar primera cita').click();
    assert.equal(await label(agenda, 'Fecha de la primera cita').inputValue(), date);
    await slot.waitFor({ state: 'attached' });
    assert.equal(await slot.isChecked(), true);
  }
  await flow.click(professional, 'Reservar primera cita');
  await appointmentRow(statusBox(professional), hour, 'Pendiente').waitFor();
  await focus(patient);
  await appointmentRow(statusBox(patient), hour, 'Pendiente').waitFor({ timeout: 24000 });
  if (current === 'CARE02') {
    await screenshot('07-primera-cita', patient);
    await tab(patient, 'Documentos').click();
    await summary(patient, /^Gestionar atención/).click();
    const withdrawal = button(patient, 'Retirar consentimiento de tratamiento');
    await withdrawal.waitFor();
    const management = patient.locator('details[open]').filter({ has: summary(patient, /^Gestionar atención/) });
    await button(management, 'Retirar consentimiento de entrevista').waitFor();
    await button(management, 'Terminar vinculación').waitFor();
    await screenshot('08-acciones-sensibles', patient);
    await withdrawal.click();
    const dialog = patient.getByRole('dialog', { name: 'Retirar consentimiento de tratamiento' });
    await dialog.waitFor();
    await patient.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await patient.waitForFunction(() => document.activeElement?.textContent === 'Retirar consentimiento de tratamiento');
    assert.equal(await label(patient, 'Etapas completadas').count(), 0);
  }
  return consentId;
}

async function timeout(promise, message) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), 10000);
    })]);
  } finally { clearTimeout(timer); }
}

async function main() {
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox',
    '--host-resolver-rules=MAP frontend.localhost ' + process.env.REVIEW_FRONTEND_IP] });
  fs.writeFileSync('/control/runtime.json', JSON.stringify({
    playwright: require('playwright/package.json').version, chromium: browser.version(), node: process.version,
    revision: process.env.REVIEW_REVISION, headless: true,
  }));

  await scenario('CARE01', async () => {
    professional = await login('bp2', 1280);
    patient = await login('bq2', 320);
    selectedPage = patient;
    const first = await bilateral(professional, '/professional-reference', { operationId: randomUUID() });
    assert.equal(first.status, 200);
    const directed = await bilateral(patient, '/recipient-reference', {
      operationId: randomUUID(), professionalReference: first.data.reference, confirmed: true,
    });
    assert.equal(directed.status, 200);
    await button(nav(professional, true), 'Mis pacientes').click();
    await button(professional, 'Invitar paciente').click();
    await button(professional, 'Ya recibí el código del paciente').press('Enter');
    await professional.getByLabel('Código del paciente', { exact: true }).fill(directed.data.reference);
    await professional.getByLabel('Correo conocido de la persona', { exact: true }).fill('bq2@bilateral.invalid');
    const terms = (await bilateral(professional, '/terms')).data;
    await professional.getByLabel(terms.declarationText, { exact: true }).check();
    await professional.getByLabel(/Propongo expresamente/).check();
    await button(professional, 'Registrar solicitud').click();
    await professional.getByRole('status').filter({ hasText: 'Solicitud registrada' }).waitFor();
    await button(nav(patient), 'Mi atención').click();
    for (let attempt = 0; attempt < 8 && !(await button(patient, 'Revisar invitación').count()); attempt++) {
      await button(patient, 'Actualizar seguimiento').click();
      await button(patient, 'Revisar invitación').waitFor({ timeout: 1500 }).catch(() => {});
    }
    await summary(professional, /^Solicitudes registradas$/).waitFor();
    assert.equal(await professional.getByRole('heading', { name: 'Mis pacientes', exact: true }).count(), 1);
    assert.equal(await professional.getByText('Expedientes existentes', { exact: true }).count(), 0);
    await nav(patient).getByText('1 acción pendiente', { exact: true }).waitFor({ state: 'attached' });
    assert.equal(await patient.getByText('No tienes pendientes', { exact: true }).count(), 0);
    assert.equal(await patient.getByText(/Solicitud registrada/).count(), 0);
    await patient.getByText('Invitación de vinculación individual', { exact: true }).waitFor();
    await screenshot('10-invitacion-en-mi-seguimiento', patient);
    await button(patient, 'Revisar invitación').click();
    await patient.getByLabel(/Acepto expresamente/).check();
    await button(patient, 'Aceptar vinculación').click();
    await patient.getByText('Tu profesional te enviará la entrevista inicial desde esta ficha.', { exact: true }).waitFor();
    assert.equal(await button(patient, 'Continuar a mi atención').count(), 0);
    await button(patient, 'Volver a Mi atención').click();
    await button(patient, 'Ver atención').waitFor();
    assert.equal(await button(patient, 'Ver atención').count(), 1);
    assert.equal(await button(patient, 'Revisar invitación').count(), 0);
    assert.equal(await button(nav(patient), 'Admisión').count(), 0);
    assert.ok(await nav(patient).evaluate(node => node.scrollWidth <= node.clientWidth));
  });

  await scenario('CARE02', async () => {
    selectedPage = professional;
    const flow = steps();
    await button(nav(professional, true), 'Mis pacientes').click();
    const linked = professional.getByRole('region', { name: 'Mis pacientes' });
    await focus(professional);
    await button(linked, 'Actualizar pacientes').click();
    await linked.getByText('Siguiente paso', { exact: true }).waitFor();
    const legacy = summary(linked, /^Expedientes autorizados$/);
    await legacy.click();
    const records = linked.getByRole('region', { name: 'Expedientes autorizados' });
    await records.getByRole('heading', { name: 'bq4', exact: true }).waitFor();
    await button(records, 'Expediente').click();
    await heading(professional, 'bq4').waitFor();
    await button(professional, 'Volver').click();
    await button(linked, 'Opciones de estado de atención').click();
    await linked.getByRole('menuitemradio', { name: 'Preatención', exact: true }).click();
    await linked.getByText('Siguiente paso', { exact: true }).waitFor();
    await button(linked, 'Por documentar').click();
    await linked.getByText('No hay atenciones para esta selección.').waitFor();
    const chips = linked.getByRole('list', { name: 'Filtros activos' });
    assert.equal(await chips.getByRole('button').count(), 2);
    await button(chips, 'Quitar filtro Por documentar').click();
    await linked.getByText('Siguiente paso', { exact: true }).waitFor();
    await button(linked, 'Opciones de estado de atención').click();
    await linked.getByRole('menuitemradio', { name: 'En tratamiento', exact: true }).click();
    await linked.getByText('No hay atenciones para esta selección.').waitFor();
    await button(linked, 'Quitar filtro En tratamiento').click();
    const listPath = '**/api/admissions';
    await professional.route(listPath, route => route.fulfill({
      status: 403, headers: { 'access-control-allow-origin': '*' }, json: { message: 'Consulta ficticia no autorizada' },
    }));
    await button(linked, 'Actualizar pacientes').click();
    await linked.getByText('Próxima acción por confirmar.', { exact: true }).waitFor();
    assert.equal(await linked.getByText('Conteo por confirmar', { exact: true }).count(), 3);
    assert.equal(await linked.getByText('Siguiente paso', { exact: true }).count(), 0);
    await legacy.click();
    const retainedRecord = records.getByRole('heading', { name: 'bq4', exact: true });
    await retainedRecord.waitFor();
    assert.equal(await retainedRecord.count(), 1);
    await professional.unroute(listPath);
    await button(linked, 'Actualizar pacientes').click();
    await linked.getByText('Siguiente paso', { exact: true }).waitFor();
    await screenshot('01-mis-pacientes-con-pendientes', professional);
    await nav(professional, true).getByText('1 acción pendiente', { exact: true }).waitFor({ state: 'attached' });
    await button(professional, 'Abrir atención de bq2').click();
    await summary(professional, /^Invitación y vinculación$/).click();
    await professional.getByText(/^Invitación aceptada el/).waitFor();
    await summary(professional, /^Invitación y vinculación$/).click();
    await button(professional, 'Enviar entrevista inicial').waitFor();
    await professional.getByText('1 de 6 completados', { exact: true }).waitFor();
    await screenshot('02-ficha-recien-vinculada', professional);
    await openPatient();
    const path = '**/api/admissions/care-start';
    await professional.route(path, async route => {
      if (route.request().method() !== 'POST') return route.continue();
      const response = await route.fetch();
      assert.equal(response.status(), 200);
      selfInterview = (await response.json()).data;
      await route.fulfill({ response, status: 503, json: { success: false, message: 'Respuesta ficticia perdida' } });
    });
    await flow.click(professional, 'Enviar entrevista inicial');
    await heading(professional, 'Entrevista enviada al paciente').waitFor();
    await professional.unroute(path);
    await professional.reload();
    await openProfessional();
    await heading(professional, 'Entrevista enviada al paciente').waitFor();
    assert.equal(await button(professional, 'Preparar episodio individual').count(), 0);
    await focus(patient);
    await button(patient, 'Aceptar y empezar').waitFor();
    await button(patient, 'Volver a Mi atención').click();
    const ownCare = patient.getByRole('region', { name: 'Vinculaciones actuales' });
    await ownCare.getByText('1 tarea pendiente', { exact: true }).waitFor();
    await nav(patient).getByText('1 acción pendiente', { exact: true }).waitFor({ state: 'attached' });
    const consultationList = '**/api/admissions/consultations';
    await patient.route(consultationList, route => route.fulfill({
      status: 503, headers: { 'access-control-allow-origin': '*' }, json: { message: 'Estado ficticio no disponible' },
    }));
    await button(patient, 'Actualizar seguimiento').click();
    await ownCare.getByText('No pudimos confirmar tus pendientes', { exact: true }).waitFor();
    assert.equal(await ownCare.getByText('No tienes pendientes', { exact: true }).count(), 0);
    await patient.unroute(consultationList);
    await button(patient, 'Actualizar seguimiento').click();
    await ownCare.getByText('1 tarea pendiente', { exact: true }).waitFor();
    await button(ownCare, 'Ver atención').click();
    await button(patient, 'Aceptar y empezar').waitFor();
    await assertAdmissionConsent(patient, selfInterview);
    await screenshot('03-entrevista-pendiente', patient);
    await flow.click(patient, 'Aceptar y empezar');
    const answers = patient.locator('textarea');
    await answers.first().waitFor();
    for (const field of await answers.all()) await field.fill('Respuesta ficticia de prueba');
    await patient.getByText('Borrador guardado en privado.', { exact: true }).waitFor();
    await patient.reload();
    await openPatient();
    assert.equal(await patient.locator('textarea').first().inputValue(), 'Respuesta ficticia de prueba');
    assert.equal(await professional.getByText('Respuesta ficticia de prueba', { exact: true }).count(), 0);

    let held, deliver;
    const ready = new Promise(resolve => { held = resolve; });
    const gate = new Promise(resolve => { deliver = resolve; });
    const autosave = '**/api/admissions/' + selfInterview.id + '/save';
    await patient.route(autosave, async route => {
      if (route.request().method() !== 'POST') return route.continue();
      const response = await route.fetch();
      held(response.status());
      await gate;
      await route.fulfill({ response }).catch(() => {});
    });
    try {
      await patient.locator('textarea').first().fill('Borrador anterior a la confirmación');
      assert.equal(await timeout(ready, 'No se inició el autoguardado'), 200);
      await patient.locator('textarea').first().fill('Texto exacto confirmado por el paciente');
      await flow.click(patient, 'Enviar mis respuestas a Profesional ficticio bp2');
    } finally {
      deliver();
      await patient.unroute(autosave);
    }
    await patient.getByRole('heading', { name: 'Entrevista en revisión', exact: true }).waitFor();
    await focus(professional);
    // A focus refresh can coalesce with an in-flight read. Allow the next
    // foreground polling interval to observe the committed submission.
    await professional.getByText('Texto exacto confirmado por el paciente', { exact: true }).waitFor({ timeout: 24000 });
    await conclude(flow, '10:00', 2);
    flow.assertCount(9);
    assert.equal(await professional.locator('input[type=checkbox]').count(), 0);
    assert.equal(await patient.locator('input[type=checkbox]').count(), 0);
  }, [403, 503, 429]);

  await scenario('CARE03', async () => {
    selectedPage = professional;
    await tab(professional, 'Documentos').click();
    await summary(professional, /^Ver entrevista inicial$/).click();
    await professional.getByText('Texto exacto confirmado por el paciente', { exact: true }).waitFor();
    await tab(professional, 'Resumen').click();
    const completed = professional.waitForResponse(response => response.url().endsWith('/complete')
      && response.request().method() === 'POST' && response.status() === 200);
    await button(professional, 'Completar cita').click();
    const completion = await completed;
    const path = new URL(completion.url()).pathname.replace(/\/complete$/, '/save-session-draft');
    const { appointmentId } = completion.request().postDataJSON();
    const requests = [];
    const countDocumentationRequests = request => {
      const pathname = new URL(request.url()).pathname;
      if (/\/(documentation|save-session-draft|finalize-session-note|add-session-addendum)$/.test(pathname)) {
        requests.push(pathname.split('/').at(-1));
      }
    };
    professional.on('request', countDocumentationRequests);
    const overviewTab = tab(professional, 'Resumen');
    const notesTab = tab(professional, 'Notas');
    await overviewTab.focus();
    await professional.keyboard.press('ArrowRight');
    assert.equal(await notesTab.evaluate(node => node === document.activeElement), true);
    assert.equal(await overviewTab.getAttribute('aria-selected'), 'true');
    await professional.keyboard.press('Enter');
    const notesPanel = professional.getByRole('tabpanel', { name: 'Notas' });
    await notesPanel.waitFor();
    assert.equal(await professional.getByRole('tabpanel').count(), 1);
    assert.equal(await notesTab.getAttribute('aria-selected'), 'true');
    assert.deepEqual(requests, []);
    const period = notesPanel.getByRole('button', { name: /^Período / });
    await period.press('ArrowDown');
    const periodMenu = notesPanel.getByRole('listbox', { name: 'Período' });
    const allPeriods = periodMenu.getByRole('option', { name: 'Todos los períodos', exact: true });
    await allPeriods.waitFor();
    assert.equal(await allPeriods.evaluate(node => node === document.activeElement), true);
    await professional.keyboard.press('Escape');
    await periodMenu.waitFor({ state: 'hidden' });
    assert.equal(await period.evaluate(node => node === document.activeElement), true);
    const month = notesPanel.locator('.care-note-group summary').first();
    await month.waitFor();
    if (await month.evaluate(node => node.parentElement.open)) await month.press('Enter');
    await month.focus();
    const group = await month.elementHandle();
    try {
      const history = await professional.waitForResponse(response => response.request().method() === 'GET'
        && new URL(response.url()).pathname === path.replace(/\/save-session-draft$/, '/history'));
      assert.equal(history.status(), 200);
      assert.equal(await group.evaluate(node => node.isConnected && node === document.activeElement && !node.parentElement.open), true,
        'CARE03: automatic revalidation preserves the document group and keyboard focus');
    } finally {
      await group.dispose();
    }
    await month.press('Enter');
    await notesPanel.getByRole('button', { name: /^Documentar sesión del / }).click();
    const editor = professional.getByRole('dialog', { name: 'Documentación de la sesión' });
    const evolution = editor.getByLabel('Evolución del paciente');
    await evolution.fill('Evolución ficticia reservada CARE03');
    await professional.keyboard.press('Escape');
    await heading(editor, '¿Cerrar la documentación?').waitFor();
    await button(editor, 'Seguir en la documentación').click();
    assert.equal(await evolution.inputValue(), 'Evolución ficticia reservada CARE03');
    await screenshot('20-editor-escritorio', professional);
    await button(editor, 'Guardar borrador').click();
    await editor.getByText('Borrador guardado.').waitFor();
    const token = await professional.evaluate(() => localStorage.getItem('psicopanel_auth_token'));
    const competingClient = await request.newContext({
      baseURL: 'http://api:5000', extraHTTPHeaders: { Authorization: 'Bearer ' + token },
    });
    try {
      const simultaneous = await competingClient.post(path, { data: {
        confirmed: true, operationId: randomUUID(), appointmentId, expectedRevision: 1,
        fields: { evolution: 'Evolución ficticia reservada CARE03', interventions: 'Otro cliente', observations: '', plan: '' },
      } });
      assert.equal(simultaneous.status(), 200);
    } finally {
      await competingClient.dispose();
    }
    await editor.getByLabel('Plan de continuidad').fill('Plan ficticio local');
    await button(editor, 'Guardar borrador').click();
    await button(editor, 'Consultar versión vigente').click();
    await editor.getByText('Otro cliente', { exact: true }).waitFor();
    await button(editor, 'Usar versión vigente').click();
    await editor.getByLabel('Plan de continuidad').fill('Plan revisado de continuidad');
    await button(editor, 'Guardar borrador').click();
    await editor.getByText('Borrador guardado.').waitFor();
    await button(editor, 'Revisar y finalizar').click();
    await button(editor, 'Finalizar esta revisión').click();
    await heading(editor, 'Nota finalizada').waitFor();
    await editor.getByLabel('Motivo', { exact: true }).fill('Precisión ficticia');
    await editor.getByLabel('Corrección o ampliación').fill('Adenda ficticia reservada');
    await button(editor, 'Incorporar adenda').click();
    await heading(editor, 'Adendas').waitFor();
    await editor.getByText('Adenda ficticia reservada', { exact: true }).waitFor();
    assert.deepEqual(requests, [
      'documentation', 'save-session-draft', 'save-session-draft', 'documentation', 'save-session-draft',
      'finalize-session-note', 'documentation', 'add-session-addendum', 'documentation',
    ]);
    professional.off('request', countDocumentationRequests);
    await screenshot('19-nota-finalizada-escritorio', professional);
    await button(editor, 'Cerrar').click();
    const legacyAppointmentWrites = [];
    for (const page of [professional, patient]) {
      page.on('request', request => {
        if (new URL(request.url()).pathname.startsWith('/api/appointments') &&
          !['GET', 'OPTIONS'].includes(request.method())) legacyAppointmentWrites.push(request.method());
      });
    }
    const bookedDay = new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString().slice(0, 10);
    await button(nav(professional, true), 'Agenda').click();
    await professional.reload();
    await button(nav(professional, true), 'Agenda').click();
    await selectAgendaDate(professional, bookedDay);
    await professional.getByText(new RegExp(bookedDay + ' · 10:00 · 60 minutos · Completada')).waitFor();
    await screenshot('12-agenda-psicologo', professional);
    await button(professional, 'Abrir ficha de atención').click();
    await appointmentRow(statusBox(professional), '10:00', 'Completada').waitFor();
    await button(professional, 'Volver a Agenda').click();
    assert.equal(await agendaDateTrigger(professional).innerText(), shortCivilDate.format(new Date(bookedDay + 'T00:00:00Z')));
    await openProfessional();

    selectedPage = patient;
    await patient.reload();
    await button(nav(patient), 'Mis citas').press('Enter');
    assert.equal(await button(nav(patient), 'Mis citas').getAttribute('aria-current'), 'page');
    assert.equal(await button(nav(patient), 'Mi atención').getAttribute('aria-current'), null);
    await selectAgendaDate(patient, bookedDay);
    await patient.getByText(new RegExp(bookedDay + ' · 10:00 · 60 minutos · Completada')).waitFor();
    await screenshot('13-mis-citas-paciente', patient);
    await button(patient, 'Abrir ficha de atención').click();
    const detail = statusBox(patient);
    await appointmentRow(detail, '10:00', 'Completada').waitFor();
    assert.doesNotMatch(await detail.innerText(), /Evolución ficticia reservada|Adenda ficticia reservada|Nota finalizada|documentación pendiente/i);
    await button(patient, 'Volver a Mis citas').click();
    assert.equal(await agendaDateTrigger(patient).innerText(), shortCivilDate.format(new Date(bookedDay + 'T00:00:00Z')));
    assert.deepEqual(legacyAppointmentWrites, []);

    const clinician = await login('bp3', 1280);
    const owner = await login('bq3', 320);
    try {
      const previous = { reason: 'Motivo ficticio', context: 'Contexto ficticio' };
      const message = '¿Puedes describir un ejemplo concreto?';
      const updated = 'Me cuesta organizarme cuando cambian mis horarios.';
      await button(nav(clinician, true), 'Mis pacientes').click();
      await button(clinician, 'Abrir atención de bq3').click();
      await summary(clinician, /^Pedir una aclaración$/).click();
      const question = clinician.getByLabel('Pregunta que necesita aclaración');
      const focusedLabel = await question.locator('option[value="context"]').textContent();
      await question.selectOption('context');
      await clinician.getByText(/^Respuesta original · /).waitFor();
      await clinician.getByLabel('Qué necesita aclararse').fill(message);
      await button(clinician, 'Pedir una aclaración').click();
      await clinician.getByRole('heading', { name: 'Corrección pendiente', exact: true }).waitFor();
      const openOwner = async () => {
        await button(nav(owner), 'Mi atención').click();
        await button(owner, 'Ver atención').click();
      };
      const clarificationIn = page => page.getByRole('region', { name: 'Aclaración de entrevista', exact: true });
      const clarification = clarificationIn(owner);
      const responseField = clarification.getByRole('textbox', { name: 'Tu respuesta aclarada', exact: true });
      const originalAnswer = clarification.getByText(previous.context, { exact: true }).and(clarification.getByRole('paragraph'));
      const otherAnswers = summary(owner, /^Consultar otras respuestas$/);
      await openOwner();
      await clarification.getByText(message, { exact: true }).waitFor();
      await clarification.getByText(focusedLabel, { exact: true }).waitFor();
      await originalAnswer.waitFor();
      assert.equal(await responseField.inputValue(), previous.context);
      assert.equal(await owner.getByRole('textbox').count(), 1);
      assert.equal(await owner.getByText(previous.reason, { exact: true }).isVisible(), false);
      await otherAnswers.click();
      await owner.getByText(previous.reason, { exact: true }).waitFor();
      assert.equal(await owner.getByRole('textbox').count(), 1);
      await button(owner, 'Editar otras respuestas').click();
      assert.equal(await owner.getByRole('textbox').count(), 2);
      await otherAnswers.click();
      await owner.setViewportSize({ width: 1280, height: 800 });
      assert.equal(await responseField.isVisible(), true);
      assert.equal(await owner.getByRole('textbox').count(), 1);
      await owner.setViewportSize({ width: 320, height: 800 });
      await screenshot('15-aclaracion-paciente-antes', owner);

      const saved = owner.waitForResponse(response => response.url().endsWith('/save') && response.request().method() === 'POST');
      await responseField.fill(updated);
      const autosave = await saved;
      assert.equal(autosave.status(), 200);
      const answers = { ...previous, context: updated };
      assert.deepEqual(autosave.request().postDataJSON().answers, answers);
      const assignment = new URL(autosave.url()).pathname.match(/^\/api\/admissions(\/.+)\/save$/)[1];
      const professionalBefore = await confirmed(clinician, assignment);
      assert.equal(professionalBefore.status, 200);
      assert.deepEqual(professionalBefore.body.data.submissions.map(item => item.answers), [previous]);
      assert.equal(JSON.stringify(professionalBefore.body.data).includes(updated), false);
      await owner.getByRole('status').filter({ hasText: 'Borrador guardado en privado.' }).waitFor();
      await owner.reload();
      await openOwner();
      assert.equal(await responseField.inputValue(), updated);
      await originalAnswer.waitFor();
      const sent = owner.waitForResponse(response => response.url().endsWith('/care-send') && response.request().method() === 'POST');
      await button(owner, 'Enviar aclaración').click();
      const submission = await sent;
      assert.equal(submission.status(), 200);
      assert.deepEqual(submission.request().postDataJSON().answers, answers);

      async function checkComparison(page) {
        const comparison = clarificationIn(page);
        await comparison.getByText('Respuesta actualizada', { exact: true }).waitFor();
        await comparison.getByText(focusedLabel, { exact: true }).first().waitFor();
        await comparison.getByText(message, { exact: true }).waitFor();
        await summary(comparison, /^Ver cambios \(1\)$/).click();
        const pair = comparison.locator('dl');
        assert.deepEqual(await pair.locator('dt').allTextContents(), ['Antes', 'Ahora']);
        assert.deepEqual(await pair.locator('dd').allTextContents(), [previous.context, updated]);
        const detail = await confirmed(page, assignment);
        assert.equal(detail.status, 200);
        assert.deepEqual(detail.body.data.submissions.map(item => item.answers), [previous, answers]);
      }
      await checkComparison(owner);
      await screenshot('16-aclaracion-paciente-despues', owner);
      await focus(clinician);
      await checkComparison(clinician);
      await screenshot('11-aclaracion-comparada', clinician);
      await summary(clinician, /^Ver versiones anteriores$/).waitFor();

      // The focus events belong to this clinical context, which closes below.
      const contextReads = await clinician.waitForFunction(() => {
        const fetch = window.fetch;
        const now = Date.now;
        let time = now() + 5000;
        let reads = 0;
        window.fetch = (url, options) => {
          if (options?.method === 'POST' && new URL(url, location.href).pathname === '/api/admissions/care-context') reads++;
          return fetch(url, options);
        };
        try {
          Date.now = () => time;
          window.dispatchEvent(new Event('focus'));
          if (reads === 0) return null;
          const first = reads;
          time += 500;
          window.dispatchEvent(new Event('focus'));
          const recent = reads;
          time += 4500;
          window.dispatchEvent(new Event('focus'));
          return [first, recent, reads];
        } finally {
          Date.now = now;
          window.fetch = fetch;
        }
      });
      assert.deepEqual(await contextReads.jsonValue(), [1, 1, 2], 'CARE03: recent foreground events share a read and a later focus revalidates');
      await contextReads.dispose();
    } finally {
      await clinician.context().close();
      await owner.context().close();
    }
  }, [409]);

  await scenario('CARE04', async () => {
    selectedPage = professional;
    await openProfessional();
    await heading(professional, 'Tratamiento activo').waitFor();
    assert.equal(await summary(professional, /^Preparar una nueva atención$/).count(), 0);
    assert.equal(await button(professional, 'Enviar entrevista inicial').count(), 0);
    await professional.context().close();
    professional = await login('bp3', 1280);
    selectedPage = professional;
    const flow = steps();
    const first = await bilateral(professional, '/professional-reference', { operationId: randomUUID() });
    assert.equal(first.status, 200);
    const recipient = await bilateral(patient, '/recipient-reference', {
      operationId: randomUUID(), professionalReference: first.data.reference, confirmed: true,
    });
    assert.equal(recipient.status, 200);
    const terms = (await bilateral(professional, '/terms')).data;
    const issued = await bilateral(professional, '', {
      operationId: randomUUID(), declared: true, proposed: true, recipientReference: recipient.data.reference,
      email: 'bq2@bilateral.invalid', conditionsVersion: terms.conditionsVersion, conditionsHash: terms.conditionsHash,
      declarationVersion: terms.declarationVersion,
    });
    assert.equal(issued.status, 202);
    await openCareList(patient, 'Mi atención');
    for (let attempt = 0; attempt < 8 && !(await button(patient, 'Revisar invitación').count()); attempt++) {
      await button(patient, 'Actualizar seguimiento').click();
      await button(patient, 'Revisar invitación').waitFor({ timeout: 1500 }).catch(() => {});
    }
    await button(patient, 'Revisar invitación').click();
    await patient.getByLabel(/Acepto expresamente/).check();
    await button(patient, 'Aceptar vinculación').click();
    await heading(patient, 'Profesional ficticio bp3').waitFor();
    await openProfessional();
    await flow.select(professional, 'Modalidad', 'directed');
    const started = professional.waitForResponse(response => response.url().endsWith('/admissions/care-start')
      && response.request().method() === 'POST' && response.status() === 200);
    await flow.click(professional, 'Enviar entrevista inicial');
    directedInterview = (await (await started).json()).data;

    await openPatient('Profesional ficticio bp3');
    await assertAdmissionConsent(patient, directedInterview);
    await flow.click(patient, 'Aceptar entrevista con mi profesional');
    await focus(professional);
    await professional.locator('textarea').first().waitFor();
    for (const field of await professional.locator('textarea').all()) await field.fill('Declaración ficticia CARE04');
    await flow.click(professional, 'Registrar entrevista realizada');
    const consentId = await conclude(flow, '11:00', 3, { assignmentId: directedInterview.id, professionalName: 'Profesional ficticio bp3' });
    assert.ok(typeof consentId === 'string' && consentId.length > 0);
    flow.assertCount(10);
    await tab(professional, 'Documentos').click();
    await summary(professional, /^Ver entrevista inicial$/).click();
    await professional.getByText('Declaración ficticia CARE04', { exact: true }).first().waitFor();

    // Hold the authorized second interview while switching to the first.
    const target = await confirmed(patient, '/' + directedInterview.id);
    assert.equal(target.status, 200);
    await openPatient();
    let delivered, entered;
    const enteredGate = new Promise(resolve => { entered = resolve; });
    const deliverGate = new Promise(resolve => { delivered = resolve; });
    const routePath = '**/api/admissions/' + directedInterview.id;
    await patient.route(routePath, async route => {
      if (route.request().method() !== 'GET') return route.continue();
      entered();
      await deliverGate;
      await route.fulfill({ json: target.body, headers: { 'access-control-allow-origin': '*' } }).catch(() => {});
    });
    try {
      await openPatient('Profesional ficticio bp3');
      await tab(patient, 'Documentos').click();
      await summary(patient, /^Ver entrevista inicial$/).click();
      await timeout(enteredGate, 'No se inició la lectura del segundo episodio');
      await openPatient();
    } finally {
      delivered();
      await patient.unrouteAll({ behavior: 'wait' });
    }
    await tab(patient, 'Documentos').click();
    await summary(patient, /^Ver entrevista inicial$/).click();
    await patient.getByText('Texto exacto confirmado por el paciente', { exact: true }).waitFor();
    assert.equal(await patient.getByText(/Declaración ficticia CARE04/).count(), 0);
    await openPatient('Profesional ficticio bp3');
    await tab(patient, 'Documentos').click();
    await summary(patient, /^Gestionar atención/).click();
    await button(patient, 'Retirar consentimiento de tratamiento').waitFor();
    await button(patient, 'Retirar consentimiento de entrevista').click();
    const revoke = patient.getByRole('dialog', { name: 'Retirar consentimiento de entrevista' });
    const consultationPath = '/api/admissions/consultations/' + directedInterview.id;
    const withdrawalPath = '/api/admissions/consultations/withdrawals';
    let revoked = false;
    const readsAfterRevocation = [];
    const withdrawalReads = new Set();
    const recordRevocation = response => {
      if (response.request().method() === 'POST'
        && new URL(response.url()).pathname === consultationPath + '/revoke-admission' && response.ok()) revoked = true;
    };
    const recordRevokedReads = request => {
      if (!revoked || request.method() !== 'GET') return;
      const path = new URL(request.url()).pathname;
      if (path === consultationPath) readsAfterRevocation.push(request.method());
      if (path === withdrawalPath) withdrawalReads.add(request);
    };
    patient.on('response', recordRevocation);
    patient.on('request', recordRevokedReads);
    // The context refresh can abort a withdrawal read after its headers arrive.
    const withdrawalReferences = patient.waitForEvent('requestfinished', request => withdrawalReads.has(request))
      .then(async request => {
        const response = await request.response();
        return { status: response.status(), body: await response.json() };
      });
    await button(revoke, 'Confirmar').click();
    const references = await withdrawalReferences;
    assert.equal(references.status, 200);
    assert.ok(references.body.data.some(reference => reference.assignmentId === directedInterview.id
      && reference.episodeId === directedInterview.episodeId && reference.consentId === consentId));
    await patient.getByText('Historial de atenciones', { exact: true }).waitFor();
    await button(patient, 'Retirar consentimiento de tratamiento').waitFor();
    patient.off('response', recordRevocation);
    patient.off('request', recordRevokedReads);
    assert.equal(revoked, true);
    assert.deepEqual(readsAfterRevocation, []);
    await screenshot('14-historial-paciente', patient);
  });
  await scenario('CARE05', async () => {
    await professional.context().close();
    await patient.context().close();
    professional = await login('bp4', 1280);
    patient = await login('bq5', 390);
    selectedPage = professional;
    await button(nav(professional, true), 'Mis pacientes').click();
    await button(professional, 'Abrir atención de bq5').click();
    await button(nav(patient), 'Mi atención').click();
    await button(patient, 'Ver atención').click();
    await conclude(steps(), '09:00', 2);
    for (const page of [professional, patient]) {
      const metadata = page.locator('.care-hero__meta');
      await metadata.getByText('Episodio actual', { exact: true }).waitFor();
      await metadata.getByText('Individual', { exact: true }).waitFor();
      await metadata.getByText(/^(Iniciado hoy|Menos de un día)$/).waitFor();
      assert.equal(await metadata.locator('time[datetime]').count(), 1);
      assert.equal(await button(page.locator('.care-hero'), 'Gestionar atención').count(), 0);
      assert.ok(await metadata.locator('.care-hero__fact').evaluateAll(facts => facts.every(fact => {
        const center = element => { const rect = element.getBoundingClientRect(); return rect.top + rect.height / 2; };
        return Math.abs(center(fact.querySelector('svg')) - center(fact.querySelector('dl'))) <= 1;
      })));
    }
    await button(professional, 'Completar cita').click();
    await appointmentRow(statusBox(professional), '09:00', 'Completada').waitFor();
    const day = offset => new Date(Date.now() + offset*86400000).toISOString().slice(0,10);
    const reserve = async date => {
      await button(professional, 'Agendar cita de seguimiento').click();
      const dialog = professional.getByRole('dialog', { name:'Agendar cita de seguimiento' });
      await dialog.getByLabel('Fecha de la cita de seguimiento').fill(date);
      await dialog.locator('input[type=radio][value="11:00"]').press('Space');
      await button(dialog, 'Reservar cita de seguimiento').click();
      await dialog.waitFor({ state:'hidden' });
      await professional.getByRole('region', { name:'Próximas reservas' }).getByText(/ · 11:00$/).first().waitFor();
    };
    await reserve(day(7));
    await reserve(day(8));
    assert.equal(await professional.getByRole('region', { name:'Próximas reservas' }).getByText('Cita de seguimiento · Pendiente',{ exact:true }).count(),2);
    await screenshot('17-continuidad-escritorio',professional);
    await button(professional, 'Volver a Mis pacientes').click();
    const professionalCard = professional.getByRole('article').filter({ has: heading(professional, 'bq5') });
    await professionalCard.getByText('Última sesión', { exact: true }).waitFor();
    await screenshot('21-mis-pacientes-escritorio', professional);
    await button(professional, 'Abrir atención de bq5').click();
    await statusBox(professional).getByText('Última sesión', { exact: true }).waitFor();
    selectedPage = patient;
    await button(patient, 'Volver a Mi atención').click();
    await patient.getByRole('article').getByText('Próxima consulta', { exact: true }).waitFor();
    await screenshot('22-mi-atencion-movil', patient);
    await button(patient, 'Ver atención').click();
    await patient.emulateMedia({ reducedMotion: 'reduce' });
    const documents = tab(patient, 'Documentos');
    await documents.focus();
    await patient.keyboard.press('Enter');
    await patient.getByRole('tabpanel', { name: 'Documentos' }).waitFor();
    assert.equal(await documents.evaluate(node => node === document.activeElement), true);
    assert.equal(await documents.evaluate(node => parseFloat(getComputedStyle(node).transitionDuration) <= 0.001), true);
    assert.equal(await tab(patient, 'Notas').count(), 0);
    assert.equal(await patient.getByText(/Última sesión|documentación pendiente|Documentar sesión/).count(), 0);
    await screenshot('23-ficha-paciente-movil', patient);
    await button(nav(patient),'Mis citas').click();
    await selectAgendaDate(patient, day(7));
    await button(patient,'Cancelar cita').click();
    await button(patient.getByRole('dialog',{name:'Cancelar cita'}),'Confirmar').click();
    await patient.getByText(new RegExp(day(7)+' · 11:00 · 60 minutos · Cancelada')).waitFor();
    assert.ok(await patient.getByText(/11:00 AM · Cita de seguimiento/).count()>0);
    await screenshot('18-continuidad-movil',patient);
    await focus(professional);
    await reserve(day(7));
    await button(nav(professional,true),'Agenda').click();
    await selectAgendaDate(professional, day(7));
    await professional.getByText(new RegExp(day(7)+' · 11:00 · 60 minutos · Cancelada')).waitFor();
    await professional.getByText(new RegExp(day(7)+' · 11:00 · 60 minutos · Pendiente')).waitFor();
  });
  assert.equal(events.filter(event => !event.expected).length, 0);
}

main().catch(() => { process.exitCode = 1; }).finally(async () => {
  save();
  if (browser) await browser.close();
});
