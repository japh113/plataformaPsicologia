const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');

const origin = process.env.AGENDA_FRONTEND;
const forwarded = process.env.AGENDA_API_ORIGIN;
const api = process.env.AGENDA_API_TARGET;
const frontendIp = process.env.AGENDA_FRONTEND_IP;
const output = process.env.AGENDA_REVIEW_OUT || '/review';
if (origin !== 'http://frontend.localhost:5173' || api !== 'http://api:5000' ||
    !/^http:\/\/127\.0\.0\.1:[0-9]{1,5}$/.test(forwarded || '') ||
    !/^(?:10\.|172\.(?:1[6-9]|2[0-9]|3[01])\.|192\.168\.)[0-9.]+$/.test(frontendIp || '')) {
  throw new Error('Use the private network of a new fictional episode demo.');
}

const button = (scope, name) => scope.getByRole('button', { name, exact: typeof name === 'string' });
const heading = (scope, name) => scope.getByRole('heading', { name, exact: true });
const dialog = (page, name) => page.getByRole('dialog', { name, exact: true });
const civil = new Intl.DateTimeFormat('sv-SE', { dateStyle:'short',timeZone:'America/Los_Angeles' });
const spanish = new Intl.DateTimeFormat('es-MX', { dateStyle:'long',timeZone:'UTC' });
const monthTitle = new Intl.DateTimeFormat('es-MX', { year:'numeric',month:'long',timeZone:'UTC' });
const dateAt = offset => civil.format(new Date(Date.now() + offset * 86400000));
const calendarTime = date => new Date(date + 'T12:00:00Z');

async function chooseCalendarDay(panel, date) {
  const target = button(panel, spanish.format(calendarTime(date)));
  const caption = button(panel, /Cambiar mes y año/);
  await caption.waitFor();
  for (let attempt = 0; attempt < 3; attempt++) {
    if (await target.isVisible()) {
      await target.click();
      return;
    }
    const text = (await caption.getAttribute('aria-label')).toLowerCase();
    const month = monthTitle.format(calendarTime(date)).toLowerCase();
    if (text.includes(month)) {
      await target.click();
      return;
    }
    await button(panel,'Mes siguiente').click();
  }
  throw new Error('Date unavailable in fixture: ' + date);
}
async function chooseDate(scope, label, offset) {
  const picker = scope.locator('.agenda-inline-calendar').filter({ hasText: label });
  await button(picker, new RegExp('^' + label)).click();
  await chooseCalendarDay(picker.getByRole('region', { name: label }), dateAt(offset));
}
async function selectAgendaDate(page, offset) {
  const trigger = button(page, /^Elegir fecha/);
  await trigger.click();
  await chooseCalendarDay(dialog(page,'Elegir fecha'), dateAt(offset));
  await heading(page, 'Citas del ' + spanish.format(calendarTime(dateAt(offset)))).waitFor();
}
async function selectPatient(page, form, name) {
  await button(form, /^Paciente/).click();
  await page.getByRole('option', { name, exact:true }).click();
}
async function sizing(page, selector) {
  const size = await page.locator(selector).evaluate(node => [node.scrollWidth,node.clientWidth]);
  assert.ok(size[0] <= size[1] + 1, selector + ' horizontal overflow ' + JSON.stringify(size));
}

async function main() {
  const browser = await chromium.launch({ headless:true, args:['--no-sandbox','--disable-dev-shm-usage',
    '--host-resolver-rules=MAP frontend.localhost ' + frontendIp] });
  const errors = [];
  const checks = [];
  let page;
  try {
    async function login(account, width) {
      const context = await browser.newContext({ viewport:{ width,height:width<500?844:1080 },
        isMobile:width<500,hasTouch:width<500,locale:'es-MX',timezoneId:'America/Los_Angeles',reducedMotion:'reduce' });
      await context.route(forwarded + '/api/**', async route => {
        const response = await route.fetch({ url:route.request().url().replace(forwarded,api) });
        await route.fulfill({ response });
      });
      const tab = await context.newPage();
      tab.setDefaultTimeout(12500);
      tab.on('pageerror', error => errors.push(error.message));
      await tab.goto(origin);
      await tab.getByLabel(/correo/i).first().fill(account + '@bilateral.invalid');
      await tab.locator('input[name=password]').fill('Episode-Demo-Only-284!');
      await button(tab,'Entrar').click();
      await heading(tab,account==='bp4'?'Agenda de hoy':'Tu próxima consulta').waitFor();
      return tab;
    }
    const capture = name => page.screenshot({ path:output+'/'+name+'.png', animations:'disabled' });
    page = await login('bp4',1440);
    await button(page,'Abrir Agenda').click();
    await heading(page,'Agenda').waitFor();
    for (const label of ['Agendar cita','Lista de espera']) {
      const control = label === 'Agendar cita' ? button(page,label) : button(page,/^Lista de espera/);
      await control.focus();
      await page.keyboard.press('Enter');
      await dialog(page,label).waitFor();
      await page.keyboard.press('Escape');
      await dialog(page,label).waitFor({ state:'hidden' });
      assert.equal(await control.evaluate(element => document.activeElement===element),true);
    }
    checks.push('apertura y cierre por teclado con devolución del foco en Agenda');
    async function series(patient) {
      await button(page,'Agendar cita').click();
      const booking = dialog(page,'Agendar cita');
      await selectPatient(page,booking,patient);
      await booking.getByLabel('Repetir consulta').check();
      await chooseDate(booking,'Primera fecha',2);
      await booking.getByLabel('Hora de inicio').selectOption('12:00');
      await chooseDate(booking,'Hasta el día',16);
      await button(booking,'Revisar citas').click();
      await heading(booking,'3 citas para reservar').waitFor();
      return booking;
    }
    let booking = await series('bq5');
    await sizing(page,'dialog[open]');
    assert.equal(await booking.locator('.agenda-series-occurrences li').count(),3);
    await capture('serie-escritorio');
    await button(booking,'Confirmar y reservar').click();
    await booking.waitFor({ state:'hidden' });
    checks.push('serie de tres citas confirmada');
    booking = await series('bq6');
    await booking.getByText('Turno no disponible.', { exact:true }).first().waitFor();
    assert.equal(await button(booking,'Confirmar y reservar').count(),0);
    await button(booking,'Cerrar').click();
    checks.push('conflicto neutro visible y confirmación bloqueada');

    await selectAgendaDate(page,2);
    const appointment = (patient, hour) => page.locator('.agenda-appointment-row').filter({ has:heading(page,patient), hasText:hour }).first();
    const booked = appointment('bq5','12:00');
    await booked.getByText('En serie',{exact:true}).waitFor();
    await booked.getByLabel('Acciones de cita de bq5',{exact:true}).click();
    await button(booked,'Gestionar serie').click();
    const manage = dialog(page,'Gestionar serie');
    await manage.getByLabel('Hora de inicio').selectOption('13:00');
    await button(manage,'Revisar citas').click();
    await heading(manage,'1 cita para reprogramar').waitFor();
    await button(manage,'Confirmar y reprogramar').click();
    await manage.waitFor({state:'hidden'});
    const rescheduled = appointment('bq5','13:00');
    await rescheduled.getByText('En serie',{exact:true}).waitFor();
    await rescheduled.getByLabel('Acciones de cita de bq5',{exact:true}).click();
    await button(rescheduled,'Gestionar serie').click();
    await manage.getByLabel('Citas que deseas cambiar').selectOption('future');
    await manage.getByLabel('Hora de inicio').selectOption('14:00');
    await button(manage,'Revisar citas').click();
    await heading(manage,'3 citas para reprogramar').waitFor();
    await button(manage,'Confirmar y reprogramar').click();
    await manage.waitFor({state:'hidden'});
    await appointment('bq5','14:00').getByText('En serie',{exact:true}).waitFor();
    checks.push('reprogramación individual y conjunta desde la fila de Agenda');
    await appointment('bq5','14:00').getByLabel('Acciones de cita de bq5',{exact:true}).click();
    await button(appointment('bq5','14:00'),'Gestionar serie').click();
    await manage.getByLabel('Acción').selectOption('cancel');
    await manage.getByLabel('Citas que deseas cambiar').selectOption('future');
    await button(manage,'Revisar citas').click();
    await heading(manage,'3 citas para cancelar').waitFor();
    await button(manage,'Confirmar y cancelar').click();
    await manage.waitFor({state:'hidden'});
    await appointment('bq5','14:00').getByText('Cancelada',{exact:true}).waitFor();
    checks.push('serie cancelada conservando la fila de historial');

    await selectAgendaDate(page,12);
    await button(page,/^Lista de espera/).click();
    const waiting = dialog(page,'Lista de espera');
    async function add(patient) {
      await button(waiting,'Añadir a la espera').click();
      await selectPatient(page,waiting,patient);
      await waiting.getByLabel('Hora de inicio').selectOption('11:00');
      await button(waiting,'Confirmar inscripción').click();
      await waiting.getByText('Atención añadida a la espera.',{exact:true}).waitFor();
      await waiting.locator('.agenda-waitlist-entry').filter({ hasText:patient }).waitFor();
    }
    await add('bq6');
    await add('bq7');
    const first = waiting.locator('.agenda-waitlist-entry').filter({ hasText:'bq7' });
    const follow = waiting.locator('.agenda-waitlist-entry').filter({ hasText:'bq6' });
    await first.getByText('Primera consulta · Prioridad 1',{exact:true}).waitFor();
    await button(follow,'Pasar al inicio').click();
    await follow.getByText('Seguimiento · Prioridad 1',{exact:true}).waitFor();
    await capture('espera-escritorio');
    await page.setViewportSize({ width:395,height:844 });
    await sizing(page,'dialog[open]');
    await capture('espera-vertical');
    await page.setViewportSize({ width:1440,height:1080 });
    await button(waiting,'Cerrar').click();

    const original = appointment('bq5','11:00');
    await original.getByLabel('Acciones de cita de bq5',{exact:true}).click();
    await button(original,'Cancelar cita').click();
    await button(dialog(page,'Cancelar cita'),'Confirmar').click();
    await original.getByText('Cancelada',{exact:true}).waitFor();
    await button(page,/^Lista de espera/).click();
    await first.getByText('Turno disponible',{exact:true}).waitFor();
    await button(first,'Reservar turno').click();
    await button(dialog(page,'Reservar turno'),'Confirmar').click();
    await waiting.getByText('Turno reservado.',{exact:true}).waitFor();
    await button(waiting,'Cerrar').click();
    await appointment('bq7','11:00').getByText('Primera cita',{exact:true}).waitFor();
    await original.getByText('Cancelada',{exact:true}).waitFor();
    checks.push('espera de primera consulta y seguimiento con prioridad y asignación manual');

    await button(original,'Ver ficha').click();
    await page.getByText('Frecuencia terapéutica',{exact:true}).waitFor();
    await button(page,'Editar frecuencia terapéutica').click();
    const frequency = dialog(page,'Frecuencia terapéutica');
    await frequency.getByLabel('Frecuencia',{exact:true}).selectOption('multiple');
    await frequency.getByLabel('Consultas por semana').fill('2');
    await button(frequency,'Guardar frecuencia').click();
    await page.getByText('2 consultas por semana',{exact:true}).waitFor();
    await page.locator('.care-hero').screenshot({ path:output+'/frecuencia-profesional.png', animations:'disabled' });

    page = await login('bq5',395);
    await button(page,'Abrir Mi atención').click();
    const care = page.getByRole('article').filter({ hasText:/Profesional ficticio bp4/i });
    await button(care,'Ver atención').click();
    await page.getByText('2 consultas por semana',{exact:true}).waitFor();
    assert.equal(await button(page,'Editar frecuencia terapéutica').count(),0);
    await sizing(page,'main');
    await capture('frecuencia-paciente-vertical');
    checks.push('frecuencia editada por profesional y consultada por paciente en móvil');
    assert.deepEqual(errors,[]);
    await fs.writeFile(output+'/results.json', JSON.stringify({ checks, browserErrors:errors }, null, 2)+'\n');
  } catch (error) {
    if (page) await page.screenshot({ path:output+'/failure.png', animations:'disabled' }).catch(() => {});
    throw error;
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode=1; });
