const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { chromium } = require('playwright');

const root = process.env.REVIEW_BASE;
const frontendIp = process.env.REVIEW_FRONTEND_IP;
const apiOrigin = 'http://api:5000';
const consultation = '/admissions/consultations';
if (root !== 'http://frontend.localhost:5173' ||
    !/^(?:10\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.168\.)\d+\.\d+/.test(frontendIp ?? '')) {
  throw new Error('Use only a verified private, new fictional demo.');
}

const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const menu = (page, desktop = true) => page.getByRole('navigation', { name: desktop ? 'Navegación principal' : 'Navegación móvil' });
const agendaRow = (page, id) => page.locator('#agenda-cita-' + id);
const appointmentList = page => page.locator('.agenda-appointment-list');
const visibleIds = page => appointmentList(page).locator('.agenda-appointment-row').evaluateAll(
  rows => rows.map(row => row.id.slice('agenda-cita-'.length)),
);
const dayMs = 86_400_000;
const isoDay = value => new Date(value).toISOString().slice(0, 10);
const shift = (date, days) => isoDay(Date.parse(date) + days * dayMs);
const civilDay = new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeZone: 'UTC' });
const civilMonth = new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric', timeZone: 'UTC' });

async function selectDay(page, date) {
  await page.getByRole('button', { name: /^(Elegir fecha|Ir a una fecha)/ }).click();
  const picker = page.getByRole('dialog', { name: /^(Elegir fecha|Ir a una fecha)$/ });
  const target = new Date(date + 'T00:00:00Z');
  const month = civilMonth.format(target);
  const caption = picker.getByRole('button', { name: /^Cambiar mes y año/ });
  if (!(await caption.getAttribute('aria-label')).toLowerCase().includes(month.toLowerCase())) {
    const currentYear = Number((await caption.getAttribute('aria-label')).match(/\d{4}$/)[0]);
    await caption.click();
    for (let step = currentYear; step < target.getUTCFullYear(); step++) await button(picker, 'Año siguiente').click();
    await button(picker, month[0].toLocaleUpperCase('es-MX') + month.slice(1)).click();
  }
  await button(picker, civilDay.format(target)).click();
}

async function api(page, method, path, data) {
  return page.evaluate(async ({ origin, method, path, data }) => {
    const response = await fetch(origin + '/api' + path, {
      method, headers: {
        Authorization: 'Bearer ' + localStorage.getItem('psicopanel_auth_token'), 'Content-Type': 'application/json',
      },
      ...(data && { body: JSON.stringify(data) }),
    });
    return { status: response.status, body: await response.json() };
  }, { origin: apiOrigin, method, path, data });
}

async function successful(page, method, path, data) {
  const response = await api(page, method, path, data);
  assert.equal(response.status, 200, path.replace(/[a-f0-9-]{36}/g, ':id') + ' must succeed');
  return response.body.data;
}

async function login(browser, user, desktop, problems) {
  const page = await browser.newPage({ viewport: { width: desktop ? 1440 : 395, height: 900 }, locale: 'es-MX', timezoneId: 'UTC' });
  page.setDefaultTimeout(15000);
  page.on('pageerror', () => problems.push('pageerror'));
  page.on('response', response => {
    if (response.status() < 400) return;
    const path = new URL(response.url()).pathname;
    if (path.endsWith('/cancel') && [409, 429].includes(response.status())) problems.push(response.status());
    else problems.push('unexpected HTTP ' + response.status() + ' ' + path.replace(/[a-f0-9-]{36}/g, ':id'));
  });
  await page.goto(root);
  await page.getByLabel(/correo/i).first().fill(user + '@bilateral.invalid');
  await page.locator('input[name=password]').fill('Episode-Demo-Only-284!');
  await button(page, 'Entrar').click();
  await menu(page, desktop).waitFor();
  return page;
}

async function cancelDialog(page, appointmentId) {
  const row = agendaRow(page, appointmentId);
  if (!await button(row, 'Cancelar cita').isVisible()) {
    await row.getByLabel(/^Acciones de cita de/).click();
  }
  await button(row, 'Cancelar cita').click();
  const dialog = page.getByRole('dialog', { name: 'Cancelar cita' });
  await dialog.waitFor();
  return dialog;
}

async function waitForList(page) {
  await appointmentList(page).getByText(/^\d+ (resultado|resultados)$/).waitFor();
}

async function homeDay(page, date, expectedCount) {
  await page.clock.setFixedTime(new Date(date + 'T12:00:00Z'));
  await page.reload();
  const today = page.getByRole('button', { name: /^Citas de hoy/ });
  await today.getByText(String(expectedCount), { exact: true }).waitFor();
  return today;
}

async function seeHomeDay(page, date, expectedCount, label) {
  const today = await homeDay(page, date, expectedCount);
  await (label === 'Indicador' ? today : button(page.getByRole('region', { name: 'Agenda de hoy' }), 'Abrir Agenda')).click();
  await page.getByRole('heading', { name: 'Agenda', exact: true }).waitFor();
  await waitForList(page);
}

async function main() {
  const problems = [];
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage',
    '--host-resolver-rules=MAP frontend.localhost ' + frontendIp] });
  try {
    const professional = await login(browser, 'bp4', true, problems);
    const assignments = await successful(professional, 'GET', consultation);
    const bq5 = assignments.find(row => row.patientName === 'bq5' && row.status === 'active');
    const bq6 = assignments.find(row => row.patientName === 'bq6' && row.status === 'active');
    assert.ok(bq5 && bq6);
    const workDay = isoDay(Date.UTC(new Date().getUTCFullYear() + Number(new Date().getUTCMonth() === 11 && new Date().getUTCDate() >= 17), 11, 18));
    const nextMonth = isoDay(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 2, 1));
    const acknowledge = payload => ({ ...payload, confirmed: true, operationId: randomUUID() });
    const book = (assignment, date, time, timeZone) => successful(professional, 'POST', consultation + '/' + assignment.id + '/book',
      acknowledge({ date, time, timeZone }));
    const reschedule = (appointmentId, expectedRevision, date, time, timeZone) =>
      successful(professional, 'POST', consultation + '/' + bq5.id + '/reschedule',
        acknowledge({ appointmentId, expectedRevision, date, time, timeZone }));
    const changeZone = (expectedTimeZone, timeZone) => successful(professional, 'POST', consultation + '/agenda-zone',
      acknowledge({ expectedTimeZone, timeZone }));
    const entries = Array.from({ length: 7 }, (_, weekday) => ({ weekday, blocks: [{ startTime: '00:00', endTime: '24:00' }] }));
    await successful(professional, 'PUT', '/availability/me', { entries });
    const workWindow = consultation + '/calendar?' + new URLSearchParams({ from: workDay, through: workDay });
    const existing = (await successful(professional, 'GET', workWindow)).find(row => row.id === bq5.id)
      ?.appointments.find(slot => slot.status === 'pending');
    const representative = existing
      ? await reschedule(existing.id, existing.scheduleRevision, workDay, '18:00', 'America/Los_Angeles')
      : await book(bq5, workDay, '18:00', 'America/Los_Angeles');
    const work = representative.appointmentId;
    const workRevision = representative.scheduleRevision ?? 0;
    const west = (await book(bq5, shift(nextMonth, -1), '18:00', 'America/Los_Angeles')).appointmentId;
    await changeZone('America/Los_Angeles', 'Asia/Tokyo');
    const east = (await book(bq6, shift(nextMonth, 1), '06:00', 'Asia/Tokyo')).appointmentId;
    await changeZone('Asia/Tokyo', 'UTC');
    const original = await successful(professional, 'GET', workWindow);
    assert.deepEqual(original.flatMap(row => row.appointments).filter(slot => slot.id === work)
      .map(slot => [slot.date, slot.time, slot.timeZone, new Date(slot.startsAt).toISOString()]),
    [[workDay, '18:00', 'America/Los_Angeles', shift(workDay, 1) + 'T02:00:00.000Z']]);

    await seeHomeDay(professional, shift(workDay, 1), 1, 'Indicador');
    const workIds = await visibleIds(professional);
    console.log('P2-02 UTC midnight:', JSON.stringify({ originalDate: workDay, matches: workIds.includes(work), visible: workIds.length }));
    assert.deepEqual(workIds, [work], 'Agenda from Inicio must include the exact original Los Angeles booking');

    await button(menu(professional), 'Inicio').click();
    await seeHomeDay(professional, nextMonth, 2, 'Abrir Agenda');
    assert.deepEqual(await visibleIds(professional), [west, east]);
    await appointmentList(professional).getByText('Listado e indicadores del día según UTC.', { exact: true }).waitFor();
    await button(agendaRow(professional, west), 'Ver ficha').click();
    await button(professional, 'Volver a Agenda').click();
    await waitForList(professional);
    assert.deepEqual(await visibleIds(professional), [west, east]);
    await button(professional, 'Quitar contexto de Citas de hoy').click();
    await waitForList(professional);
    await selectDay(professional, shift(nextMonth, 1));
    await waitForList(professional);
    assert.deepEqual(await visibleIds(professional), [east]);
    console.log('P2-02 exact cross-month IDs, original grouping and return PASS');

    await button(menu(professional), 'Inicio').click();
    const today = await homeDay(professional, nextMonth, 2);
    const calendarRoute = '**/api/admissions/consultations/calendar?**';
    const partial = async route => {
      const actual = await route.fetch();
      assert.equal(actual.status(), 200);
      const body = await actual.json();
      await route.fulfill({ response: actual, json: { ...body, data: [], incomplete: true } });
    };
    await professional.route(calendarRoute, partial);
    await today.click();
    await appointmentList(professional).getByText('Por confirmar', { exact: true }).waitFor();
    assert.deepEqual(await visibleIds(professional), []);
    assert.equal(await appointmentList(professional).getByText('Tu agenda esta despejada en esta vista', { exact: true }).count(), 0);
    await professional.unroute(calendarRoute, partial);

    await button(menu(professional), 'Inicio').click();
    const activeToday = await homeDay(professional, nextMonth, 2);
    const loaded = Promise.withResolvers();
    const deliver = Promise.withResolvers();
    let held = false;
    await professional.route(calendarRoute, async route => {
      if (held) return route.continue();
      held = true;
      try {
        const response = await route.fetch();
        assert.equal(response.status(), 200);
        loaded.resolve();
        await deliver.promise;
        await route.fulfill({ response }).catch(() => {});
      } catch (error) { loaded.reject(error); }
    });
    try {
      const request = professional.waitForRequest(url => new URL(url.url()).pathname === '/api/admissions/consultations/calendar');
      await activeToday.click();
      await request;
      await loaded.promise;
      await button(professional, 'Semana siguiente').click();
      await waitForList(professional);
    } finally {
      deliver.resolve();
      await professional.unrouteAll({ behavior: 'wait' });
    }
    assert.equal(await button(professional, 'Quitar contexto de Citas de hoy').count(), 0);
    assert.ok(!(await visibleIds(professional)).some(id => id === west || id === east));

    const patient = await login(browser, 'bq5', false, problems);
    const own = await successful(patient, 'GET', consultation + '/calendar?' +
      new URLSearchParams({ from: shift(nextMonth, -1), through: shift(nextMonth, 1) }));
    const ownIds = own.flatMap(row => row.appointments).map(slot => slot.id);
    assert.ok(ownIds.includes(west) && !ownIds.includes(east));
    console.log('P2-02 incomplete and late reads, and authorized appointment IDs PASS');
    await button(menu(patient, false), 'Mis citas').click();
    await selectDay(patient, workDay);
    await agendaRow(patient, work).getByText(/18:00/).first().waitFor();
    const move = (revision, time) => reschedule(work, revision, workDay, time, 'UTC');
    const patientCalendar = '**/api/admissions/consultations/calendar?**';
    const refresh = Promise.withResolvers();
    await patient.route(patientCalendar, async route => {
      await refresh.promise;
      await route.continue().catch(() => {});
    });
    const initial = await cancelDialog(patient, work);
    try {
      await move(workRevision, '10:00');
      const response = patient.waitForResponse(result => result.url().endsWith('/cancel') && result.request().method() === 'POST');
      await button(initial, 'Confirmar').click();
      const rejected = await response;
      assert.equal(rejected.request().postDataJSON().expectedRevision, workRevision);
      assert.equal(rejected.status(), 409);
      await patient.getByText(/La cita ahora figura el .*10:00 \(UTC\)/).waitFor();
    } finally {
      refresh.resolve();
      await patient.unroute(patientCalendar);
    }

    await agendaRow(patient, work).getByText(/10:00/).first().waitFor();
    const stale = await cancelDialog(patient, work);
    await move(workRevision + 1, '11:00');
    await patient.bringToFront();
    await stale.getByText(/La cita cambió al .*11:00/).waitFor({ timeout: 25000 });
    assert.equal(await button(stale, 'Confirmar').isDisabled(), true);
    await button(stale, 'Volver').click();

    const attempts = [];
    await patient.route('**/api/admissions/consultations/' + bq5.id + '/cancel', async route => {
      attempts.push(route.request().postDataJSON());
      if (attempts.length === 1) {
        const committed = await route.fetch();
        assert.equal(committed.status(), 200);
        await route.abort('failed');
      } else if (attempts.length === 2) {
        await route.fulfill({ status: 429, json: { message: 'Cuota temporal de la prueba' },
          headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Retry-After', 'Retry-After': '1' } });
      } else await route.continue();
    });
    const fresh = await cancelDialog(patient, work);
    await fresh.getByText(/11:00 \(UTC\)/).waitFor();
    await button(fresh, 'Confirmar').click();
    await button(patient, 'Confirmar resultado').click();
    await patient.getByText(/El resultado sigue por confirmar/).waitFor();
    await button(patient, 'Confirmar resultado').click();
    await patient.getByText(/Operación confirmada/).waitFor();
    await agendaRow(patient, work).getByText(/Cancelada/).first().waitFor();
    assert.equal(attempts.length, 3);
    assert.deepEqual(attempts[1], attempts[0]);
    assert.deepEqual(attempts[2], attempts[0]);
    assert.equal(attempts[0].expectedRevision, workRevision + 2);
    assert.equal(attempts[0].appointmentId, work);
    assert.deepEqual(problems, [409, 429]);
    console.log('P2-01 stale HTTP 409, invalidated open dialog, new confirmation, lost receipt and exact replay after HTTP 429 PASS');
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error.stack);
  process.exitCode = 1;
});
