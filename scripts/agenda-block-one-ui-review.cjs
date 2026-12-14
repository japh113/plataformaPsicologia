const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const origin = process.env.AGENDA_FRONTEND;
const apiForward = process.env.AGENDA_API_ORIGIN;
const proxyApi = process.env.AGENDA_API_TARGET;
const output = process.env.AGENDA_REVIEW_OUT || '/review';
const frontendIp = process.env.AGENDA_FRONTEND_IP;
if (origin !== 'http://frontend.localhost:5173' || proxyApi !== 'http://api:5000' ||
    !/^http:\/\/127\.0\.0\.1:[0-9]{1,5}$/.test(apiForward || '') ||
    !/^(?:10\.|172\.(?:1[6-9]|2[0-9]|3[01])\.|192\.168\.)[0-9.]+$/.test(frontendIp || '')) {
  throw new Error('Use the private network and the verified addresses of a new fictional Agenda demo.');
}
const operations = [];
let dropReceipt = false;
let denyConsultation = false;
let nextAvailabilityResult;
const failures = [];
const observations = [];
const button = (page, name) => page.getByRole('button', { name, exact: true });
const heading = (page, name) => page.getByRole('heading', { name, exact: true });
async function main() {
  const browser = await chromium.launch({ headless:true, args:['--no-sandbox', '--disable-dev-shm-usage',
    '--host-resolver-rules=MAP frontend.localhost ' + frontendIp] });
  try {
    for (const [who, width, tz, audience] of [
      ['bq5', 395, 'America/Chihuahua', 'paciente'],
      ['bp4', 1440, 'America/Los_Angeles', 'profesional'],
    ]) {
      const context = await browser.newContext({ viewport:{width,height:width<500?844:1080},isMobile:width<500,hasTouch:width<500,locale:'es-MX',timezoneId:tz,reducedMotion:'reduce' });
      await context.route(apiForward + '/api/**', async route => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        if (audience === 'profesional' && request.method() === 'GET' && path === '/api/admissions') {
          // The authorized consultation window must still resolve an exact
          // episode when the general admission list omits its assignment.
          return route.fulfill({ json:{ success:true, data:[], incomplete:true }, headers:{ 'Access-Control-Allow-Origin':'*' } });
        }
        if (denyConsultation && request.method() === 'GET' && /^\/api\/admissions\/consultations\/[a-f0-9-]{36}$/.test(path)) {
          denyConsultation = false;
          return route.fulfill({ status:404, json:{ message:'Atención no disponible' }, headers:{ 'Access-Control-Allow-Origin':'*' } });
        }
        if (nextAvailabilityResult && request.method() === 'GET' && path.endsWith('/slots')) {
          const mode = nextAvailabilityResult;
          nextAvailabilityResult = undefined;
          return route.fulfill({ status:mode === 'error' ? 503 : 200,
            json:mode === 'error' ? { message:'Disponibilidad de prueba no accesible.' } : { success:true, data:null, incomplete:true },
            headers:{ 'Access-Control-Allow-Origin':'*' } });
        }
        if (dropReceipt && request.method() === 'POST' && request.url().endsWith('/reschedule')) {
          operations.push(request.postDataJSON());
          if (operations.length === 1) {
            const committed = await route.fetch({ url: request.url().replace(apiForward,proxyApi) });
            assert.equal(committed.status(), 200);
            await route.abort('failed');
            return;
          }
          if (operations.length === 2) {
            await route.fulfill({ status:429, json:{ message:'Límite temporal ficticio' },
              headers:{ 'Access-Control-Allow-Origin':'*','Access-Control-Expose-Headers':'Retry-After','Retry-After':'1' } });
            return;
          }
        }
        const response = await route.fetch({ url:route.request().url().replace(apiForward,proxyApi) });
        await route.fulfill({ response });
      });
      const page = await context.newPage();
      page.setDefaultTimeout(12500);
      page.on('pageerror', error => { failures.push('page: '+error.message); });
      page.on('response', r => {
        if (r.status() >= 400 && r.url().startsWith(apiForward)) {
          const path = new URL(r.url()).pathname.replace(/[a-f0-9-]{36}/g, ':id');
          observations.push({ audience, status:r.status(), path });
        }
      });
      await page.goto(origin);
      await page.getByLabel(/correo/i).first().fill(who+'@bilateral.invalid');
      await page.locator('input[name=password]').fill('Episode-Demo-Only-284!');
      await button(page,'Entrar').click();
      await heading(page,audience==='profesional'?'Agenda de hoy':'Tu próxima consulta').waitFor();
      if (audience==='profesional') await page.locator('.home-agenda-row').first().waitFor();
      else await page.getByText('Próximas citas con otros profesionales',{exact:true}).waitFor();
      await page.getByText('Hora de Los Ángeles',{exact:false}).first().waitFor();
      await page.screenshot({path:output+'/inicio-'+audience+'.png',animations:'disabled'});
      let patientPreviews;
      if (audience === 'paciente') {
        patientPreviews = await page.locator('.home-agenda-preview').evaluateAll(nodes => nodes.map(node => ({
          name: node.querySelector('strong').textContent,
          start: node.querySelector('time').dateTime,
        })));
        await button(page,'Abrir Mi atención').click();
        await heading(page,'Mi atención').waitFor();
        for (const preview of patientPreviews) await page.getByText(preview.name,{exact:true}).first().waitFor();
        await page.screenshot({path:output+'/cabecera-mi-atencion.png',animations:'disabled'});
        await button(page.getByRole('navigation',{name:'Navegación móvil'}),'Inicio').click();
      }
      await button(page,audience==='profesional'?'Abrir Agenda':'Ver mis citas').click();
      await heading(page,audience==='profesional'?'Agenda':'Mis Citas').waitFor();
      await page.getByText('El calendario muestra el período visible', {exact:false}).waitFor();
      await page.getByText('Consultando citas de atención…',{exact:false}).waitFor({state:'hidden'});
      const size = await page.getByRole('main').evaluate(node => ({ scroll:node.scrollWidth, content:node.clientWidth }));
      assert.ok(size.scroll <= size.content + 1, JSON.stringify({ audience, size }));
      const calendar = page.locator('.agenda-composition');
      const spanish = new Intl.DateTimeFormat('es-MX', { dateStyle:'long', timeZone:'America/Los_Angeles' });
      const civil = new Intl.DateTimeFormat('sv-SE', { dateStyle:'short', timeZone:'America/Los_Angeles' });
      const capture = name => page.screenshot({ path:output+'/'+name+'.png', animations:'disabled' });
      const dateAt = offset => new Date(Date.now() + offset * 86400000);
      async function chooseDate(picker,offset) {
        const target = dateAt(offset);
        const day = picker.getByRole('button',{name:spanish.format(target),exact:true});
        if (!await day.count()) {
          const targetMonth = new Intl.DateTimeFormat('es-MX',{month:'long',year:'numeric',timeZone:'America/Los_Angeles'}).format(target);
          const caption = picker.getByRole('button',{name:/Cambiar mes y año/});
          if (!(await caption.getAttribute('aria-label')).toLowerCase().includes(targetMonth.toLowerCase())) {
            await button(picker,offset > 0 ? 'Mes siguiente' : 'Mes anterior').click();
          }
        }
        await day.click();
      }
      async function pickDate(offset) {
        const trigger = page.getByRole('button',{name:/^Elegir fecha/});
        if (width<500) await trigger.tap();
        else await trigger.click();
        await chooseDate(page.getByRole('dialog',{name:'Elegir fecha'}),offset);
        await heading(page,'Citas del '+spanish.format(dateAt(offset))).waitFor();
      }

      const configuration = page.getByRole('dialog',{name:'Configurar agenda'});
      async function openConfig() {
        await button(page,'Configurar agenda').click();
        await configuration.waitFor();
      }
      async function changeLayout(name) {
        await openConfig();
        await configuration.getByRole('radio',{name:new RegExp(name)}).check();
        await button(configuration,'Cerrar').click();
      }
      async function openZone() {
        await openConfig();
        await configuration.getByRole('button',{name:/^Zona horaria/}).click();
        await configuration.waitFor({state:'hidden'});
      }

      if (audience === 'paciente') {
        await button(page,'Mensual').click();
        assert.equal(patientPreviews.length,2);
        assert.equal(await page.getByRole('button',{name:'Quitar filtro de fecha',exact:true}).count(),0);
        for (const preview of patientPreviews) {
          const fixtureDay = new Date(preview.start);
          const short = new Intl.DateTimeFormat('es-MX',{dateStyle:'medium',timeZone:'America/Los_Angeles'}).format(fixtureDay);
          const providerRow = page.locator('.agenda-appointment-row').filter({has:heading(page,preview.name)}).filter({hasText:short}).first();
          await page.getByText('Consultando citas de atención…',{exact:false}).waitFor({state:'hidden'});
          const nextPage = button(page.getByRole('navigation',{name:'Paginación de citas'}),'Página siguiente');
          while (!await providerRow.count() && await nextPage.count() && await nextPage.isEnabled()) await nextPage.click();
          await providerRow.waitFor();
          const detail = page.waitForResponse(response => response.request().method()==='GET' &&
            /\/api\/admissions\/consultations\/[a-f0-9-]{36}$/.test(new URL(response.url()).pathname))
            .then(async response => ({status:response.status(),data:(await response.json()).data}));
          await button(providerRow,'Ver ficha').click();
          const episode = await detail;
          assert.equal(episode.status,200);
          assert.equal(episode.data.workspace.nextAppointment.startsAt,preview.start);
          if (preview === patientPreviews[0]) {
            await page.getByRole('tab',{name:'Documentos'}).click();
            await page.getByText('Gestionar atención',{exact:true}).click();
            await button(page,'Retirar consentimiento de tratamiento').waitFor();
            await button(page,'Terminar vinculación').waitFor();
            assert.equal(await page.getByText('Por documentar',{exact:true}).count(),0);
            await page.screenshot({path:output+'/gestionar-atencion-paciente.png',animations:'disabled'});
          }
          await button(page,'Volver a Mis citas').click();
        }
        await page.screenshot({path:output+'/cabecera-mis-citas.png',animations:'disabled'});
        await page.setViewportSize({width:1440,height:1020});
        await button(page,'Diseño de vista').click();
        const patientLayout = page.getByRole('dialog',{name:'Diseño de vista'});
        await patientLayout.getByRole('radio',{name:/Vista con panel lateral/}).check();
        await button(patientLayout,'Cerrar').click();
        assert.equal(await calendar.getAttribute('data-layout'),'workspace');
        const pair = await calendar.evaluate(element => [...element.children].map(child => child.getBoundingClientRect().top));
        assert.ok(Math.abs(pair[0]-pair[1])<=1);
        await page.screenshot({path:output+'/mis-citas-panel-lateral.png',animations:'disabled'});
        assert.equal(await button(page,'Configurar agenda').count(),0);
        await page.setViewportSize({width:395,height:844});
        const stacked = await calendar.evaluate(element => [...element.children].map(child => child.getBoundingClientRect().top));
        assert.ok(stacked[1]>stacked[0]);
      }
      await pickDate(5);
      if (audience==='profesional') {
        const row = page.locator('.agenda-appointment-row').filter({has:heading(page,'bq5')});
        const other = page.locator('.agenda-appointment-row').filter({has:heading(page,'bq6')});
        await row.waitFor();
        await other.waitFor();
        const selectedDay = calendar.locator('section button[aria-pressed="true"]').filter({ hasText:/\d+ [a-z]{3}/i });
        await selectedDay.click();
        await heading(page,'Citas registradas').waitFor();
        await pickDate(5);
        await row.waitFor();
        const identity = await row.getAttribute('id');
        assert.equal(await calendar.getAttribute('data-layout'),'wide');
        await capture('agenda-profesional');
        await page.setViewportSize({ width:740, height:1020 });
        const vertical = await calendar.evaluate(element => ({
          calendarBottom:element.children[0].getBoundingClientRect().bottom,
          listTop:element.children[1].getBoundingClientRect().top,
          visibleWidth:element.clientWidth,
          scrollWidth:element.scrollWidth,
        }));
        assert.ok(vertical.listTop >= vertical.calendarBottom && vertical.scrollWidth <= vertical.visibleWidth + 1);
        await capture('agenda-profesional-vertical');
        await page.setViewportSize({ width:1440, height:1050 });
        await openConfig();
        await capture('agenda-configuracion');
        await configuration.getByRole('button',{name:/Disponibilidad semanal/}).click();
        const weekly = page.getByRole('dialog',{name:'Disponibilidad semanal'});
        await weekly.waitFor();
        assert.equal(await page.locator('dialog[open]').count(),1);
        const monday = weekly.getByRole('region',{name:'Lunes'});
        const start = monday.getByRole('button',{name:/^Inicio del bloque 1/});
        await start.click();
        await page.getByRole('listbox',{name:'Inicio del bloque 1'}).getByRole('option',{name:/09:00/}).click();
        await capture('disponibilidad-semanal');
        await button(weekly,'Volver').click();
        await configuration.waitFor();
        await configuration.getByRole('button',{name:/Disponibilidad semanal/}).click();
        assert.match(await start.innerText(),/09:00/);
        await button(weekly,'Guardar cambios').click();
        await configuration.waitFor();
        await configuration.getByRole('button',{name:/Excepciones y bloqueos/}).click();
        const exceptions = page.getByRole('dialog',{name:'Excepciones y bloqueos'});
        await exceptions.waitFor();
        assert.equal(await page.locator('dialog[open]').count(),1);
        async function exceptionDate(label, offset) {
          await exceptions.getByRole('button',{name:new RegExp('^'+label)}).click();
          await chooseDate(page.getByRole('dialog',{name:label,exact:true}),offset);
        }
        await exceptionDate('Fecha',5);
        await capture('excepciones-bloquear-dia');
        await button(exceptions,'Bloquear día').click();
        await exceptions.getByRole('alert').waitFor();
        await exceptions.waitFor();
        await exceptionDate('Fecha',13);
        await button(exceptions,'Bloquear día').click();
        await configuration.waitFor();
        await configuration.getByRole('button',{name:/Excepciones y bloqueos/}).click();
        await exceptions.getByRole('radio',{name:/Bloquear varios días/}).check();
        await exceptionDate('Fecha de inicio',9);
        await exceptionDate('Fecha de fin',10);
        await capture('excepciones-bloquear-periodo');
        await button(exceptions,'Bloquear período').click();
        await configuration.waitFor();
        await configuration.getByRole('button',{name:/Excepciones y bloqueos/}).click();
        await exceptions.getByRole('radio',{name:/Establecer un horario especial/}).check();
        await exceptionDate('Fecha',11);
        await capture('excepciones-horario-especial');
        await button(exceptions,'Guardar horario especial').click();
        await configuration.waitFor();
        await configuration.getByRole('button',{name:/Excepciones y bloqueos/}).click();
        await exceptions.getByRole('region',{name:'Fechas configuradas'}).getByRole('button',{name:'Eliminar',exact:true}).click();
        await exceptions.getByRole('button',{name:'Eliminar excepcion',exact:true}).waitFor();
        assert.equal(await page.locator('dialog[open]').count(),1);
        await button(exceptions,'Eliminar excepcion').click();
        await button(exceptions,'Bloquear día').or(button(exceptions,'Guardar horario especial')).waitFor();
        await page.keyboard.press('Escape');
        await configuration.waitFor();
        await button(configuration,'Cerrar').click();
        await configuration.waitFor({state:'hidden'});
        assert.equal(await button(page,'Configurar agenda').evaluate(el=>el===document.activeElement),true);
        await changeLayout('Vista con panel lateral');
        const positions = await calendar.evaluate(element => [...element.children].map(child => child.getBoundingClientRect().top));
        assert.ok(Math.abs(positions[0] - positions[1]) <= 1);
        await capture('agenda-lateral-semanal');
        await button(page,'Mensual').click();
        await page.getByRole('button',{name:/^Programadas\s*\d+/}).waitFor();
        await row.waitFor();
        await other.waitFor();
        await capture('agenda-lateral-mensual');
        await changeLayout('Vista amplia');
        await capture('agenda-amplia-mensual');
        await page.getByRole('button',{name:'Quitar filtro de fecha',exact:true}).click();
        const completed = page.getByRole('button',{name:/^Completadas/});
        const scheduled = page.getByRole('button',{name:/^Programadas/});
        const originalCompletedCount = await completed.innerText();
        await scheduled.click();
        await completed.click();
        assert.equal(await completed.innerText(), originalCompletedCount);
        await page.getByRole('button',{name:'Quitar filtro Programadas',exact:true}).waitFor();
        await page.getByRole('button',{name:'Quitar filtro Completadas',exact:true}).waitFor();
        await page.locator('.agenda-status').getByText('Completada',{exact:true}).first().waitFor();
        const attendance = page.getByRole('button',{name:/^Pendientes de asistencia/});
        const cancelled = page.getByRole('button',{name:/^Canceladas/});
        const noShow = page.getByRole('button',{name:/^Inasistencias/});
        await attendance.press('Space');
        await cancelled.click();
        assert.equal(await attendance.getAttribute('aria-pressed'),'true');
        assert.equal(await cancelled.getAttribute('aria-pressed'),'true');
        assert.equal(await noShow.getAttribute('aria-pressed'),'false');
        await capture('agenda-filtros-secundarios');
        await button(page,'Limpiar filtros').click();
        assert.equal(await scheduled.getAttribute('aria-pressed'),'false');
        assert.equal(await completed.getAttribute('aria-pressed'),'false');
        await button(page,'Mes anterior').click();
        const pagination = page.getByRole('navigation',{name:'Paginación de citas'});
        await pagination.getByText(/1–10 de (2[1-9]|[3-9]\d) citas/).waitFor();
        await capture('agenda-paginacion');
        await button(pagination,'Página siguiente').click();
        await pagination.getByText(/11–20 de/).waitFor();
        const firstOnSecond = await page.locator('.agenda-appointment-row').first().getAttribute('id');
        await changeLayout('Vista con panel lateral');
        await pagination.getByText(/11–15 de/).waitFor();
        assert.equal(await page.locator('.agenda-appointment-row').first().getAttribute('id'),firstOnSecond);
        await changeLayout('Vista amplia');
        await pickDate(5);
        await scheduled.click();
        await completed.click();
        await page.getByRole('button',{name:'Quitar filtro Completadas',exact:true}).click();
        await row.waitFor();
        await button(row,'Ver ficha').click();
        await button(page,'Volver a Agenda').waitFor();
        await heading(page,'bq5').first().waitFor({state:'attached'});
        await button(page,'Volver a Agenda').click();
        assert.equal(await button(page,'Mensual').getAttribute('aria-pressed'),'true');
        assert.equal(await page.getByRole('button',{name:/^Programadas/}).getAttribute('aria-pressed'),'true');
        await row.waitFor();
        denyConsultation = true;
        await button(row,'Ver ficha').click();
        await page.getByText('Esta ficha de atención ya no está disponible desde Agenda.',{exact:true}).waitFor();
        assert.equal(await button(page,'Volver a Agenda').count(),0);

        await openZone();
        const settings = page.getByRole('dialog',{name:'Zona horaria de Agenda'});
        await settings.getByRole('heading',{name:'Zona horaria de Agenda'}).waitFor();
        await settings.getByRole('textbox',{name:'Buscar zona horaria'}).fill('Mexico');
        await settings.getByRole('radio',{name:/Ciudad de México/}).waitFor();
        await capture('zona-selector');
        await settings.getByRole('textbox',{name:'Buscar zona horaria'}).fill('UTC');
        await settings.getByRole('radio',{name:/Tiempo universal coordinado/}).check();
        await button(settings,'Confirmar cambio de zona').click();
        const conflict = settings;
        await heading(conflict,'No se pudo cambiar la zona horaria').waitFor();
        assert.ok(await conflict.getByRole('listitem').count());
        await capture('zona-conflicto');
        await button(conflict,'Consultar cita').first().click();
        await conflict.waitFor({state:'hidden'});
        await page.locator('.agenda-appointment-row:focus').waitFor();

        await pickDate(5);
        await row.getByText('Programada',{exact:true}).waitFor();
        await row.getByLabel('Acciones de cita de bq5',{exact:true}).click();
        await button(row,'Reprogramar').click();
        const reschedule = page.getByRole('dialog',{name:'Reprogramar cita',exact:true});
        await reschedule.getByText('Consulta de seguimiento',{exact:true}).waitFor();
        const dayField = reschedule.getByRole('button',{name:/Nueva fecha/});
        await dayField.click();
        const dates = reschedule.getByRole('region',{name:'Nueva fecha',exact:true});
        await dates.waitFor();
        assert.notEqual(await dates.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
        const monthWeeks = await dates.getByRole('grid').locator('tbody tr').count();
        assert.ok(monthWeeks >= 4);
        assert.equal(await dates.evaluate(element=>element.clientHeight >= element.scrollHeight - 1),true);
        await capture('reprogramacion-fecha');
        await page.keyboard.press('Escape');
        assert.equal(await dayField.evaluate(el=>el===document.activeElement),true);
        const hours = reschedule.getByRole('group',{name:'Horario disponible'});
        assert.equal(await button(hours,'11:00').count(),0);
        await button(hours,'12:00').click();
        await capture('reprogramacion-hora');
        dropReceipt = true;
        await button(reschedule,'Confirmar reprogramación').click();
        await button(page,'Confirmar resultado').click();
        await page.getByText('El resultado sigue por confirmar.',{exact:false}).waitFor();
        await button(page,'Confirmar resultado').click();
        await page.getByText('Operación confirmada.',{exact:false}).waitFor();
        assert.equal(operations.length,3);
        assert.deepEqual(operations[0],operations[1]);
        assert.deepEqual(operations[0],operations[2]);
        assert.equal(operations[0].date,civil.format(dateAt(5)));
        await row.getByText(/12:00/).first().waitFor();
        assert.equal(await row.getAttribute('id'),identity);

        await button(page,'Agendar cita').click();
        const booking = page.getByRole('dialog',{name:'Agendar cita',exact:true});
        const patientPicker = booking.getByRole('button',{name:/^Paciente/});
        await patientPicker.click();
        const patients = booking.getByRole('listbox',{name:'Pacientes disponibles'});
        await patients.getByRole('option',{name:'bq5',exact:true}).waitFor();
        await capture('agenda-selector-paciente');
        await patients.getByRole('option',{name:'bq5',exact:true}).click();
        await booking.getByText('No hay horarios disponibles para esta fecha.',{exact:true}).waitFor();
        const bookingDate = booking.getByRole('button',{name:/^Fecha de la consulta/});
        const bookingCalendar = booking.getByRole('region',{name:'Fecha de la consulta'});
        await bookingDate.click();
        await capture('agenda-calendario-reserva');
        nextAvailabilityResult = 'incomplete';
        await chooseDate(bookingCalendar,7);
        await booking.getByText('Disponibilidad por confirmar.',{exact:false}).waitFor();
        assert.equal(await button(booking,'Confirmar cita').isDisabled(),true);
        nextAvailabilityResult = 'error';
        await button(booking,'Actualizar horarios').click();
        await booking.getByRole('alert').getByText(/Disponibilidad de prueba no accesible/).waitFor();
        assert.equal(await button(booking,'Confirmar cita').isDisabled(),true);
        await button(booking,'Actualizar horarios').click();
        await button(booking,'11:00').click();
        assert.equal(await button(booking,'Confirmar cita').isEnabled(),true);
        await bookingDate.click();
        await chooseDate(bookingCalendar,8);
        assert.equal(await button(booking,'Confirmar cita').isDisabled(),true);
        await button(booking,'11:00').click();
        await patientPicker.click();
        await patients.getByRole('option',{name:'bq6',exact:true}).click();
        await booking.getByText('No hay horarios disponibles para esta fecha.',{exact:true}).waitFor();
        assert.equal(await button(booking,'Confirmar cita').isDisabled(),true);
        await bookingDate.click();
        await chooseDate(bookingCalendar,7);
        await button(booking,'11:00').click();
        await capture('agenda-horarios-reserva');
        await button(booking,'Confirmar cita').click();
        await booking.waitFor({state:'hidden'});
        await pickDate(7);
        await other.getByText('Programada',{exact:true}).waitFor();

        await pickDate(-2);
        const past = page.locator('.agenda-appointment-row').filter({has:heading(page,'bq5')});
        await past.getByText('Pendiente de asistencia',{exact:true}).waitFor();
        await past.getByLabel('Acciones de cita de bq5',{exact:true}).click();
        await button(past,'Registrar inasistencia').click();
        await button(page.getByRole('dialog',{name:'Registrar inasistencia'}),'Confirmar').click();
        await past.getByText('No asistió',{exact:true}).waitFor();
        if (!await button(past,'Corregir a completada').isVisible()) await past.getByLabel('Acciones de cita de bq5',{exact:true}).click();
        await button(past,'Corregir a completada').click();
        await button(page.getByRole('dialog',{name:'Corregir a completada'}),'Confirmar').click();
        await past.getByText('Completada',{exact:true}).waitFor();
        if (!await button(past,'Ver cambios').isVisible()) await past.getByLabel('Acciones de cita de bq5',{exact:true}).click();
        await button(past,'Ver cambios').click();
        await page.getByRole('dialog',{name:'Cambios de la cita'}).getByText('Asistencia corregida',{exact:true}).waitFor();
        await capture('agenda-asistencia');
        await button(page.getByRole('dialog',{name:'Cambios de la cita'}),'Cerrar').click();

        await openZone();
        await settings.getByRole('textbox',{name:'Buscar zona horaria'}).fill('Phoenix');
        await settings.getByRole('radio',{name:/Phoenix/}).check();
        await button(settings,'Confirmar cambio de zona').click();
        await configuration.waitFor();
        await configuration.getByRole('button',{name:/Zona horaria.*America\/Phoenix/}).waitFor();
        await button(configuration,'Cerrar').click();
      } else {
        const row = page.locator('.agenda-appointment-row').filter({has:heading(page,'Profesional ficticio bp4')});
        await row.waitFor();
        await row.getByText('En tu dispositivo',{exact:false}).waitFor();
        await capture('agenda-paciente');
        await row.scrollIntoViewIfNeeded();
        await capture('agenda-paciente-citas');
        assert.equal(await button(page,'Agendar cita').count(),0);
        assert.equal(await button(page,'Reprogramar').count(),0);
        assert.equal(await page.getByText('Por documentar',{exact:true}).count(),0);
        await button(row,'Ver ficha').click();
        await button(page,'Volver a Mis citas').click();
        await row.waitFor();
      }
      await context.unrouteAll({ behavior:'ignoreErrors' });
      await context.close();
    }
    for (const [account, audience] of [['bp3','profesional'],['bq3','paciente']]) {
      const context = await browser.newContext({ viewport:{width:1350,height:940}, locale:'es-MX' });
      await context.route(apiForward + '/api/**', async route => {
        const response = await route.fetch({ url:route.request().url().replace(apiForward,proxyApi) });
        await route.fulfill({ response });
      });
      const page = await context.newPage();
      page.setDefaultTimeout(12500);
      page.on('pageerror', error => { failures.push('page: '+error.message); });
      await page.goto(origin);
      await page.getByLabel(/correo/i).first().fill(account+'@bilateral.invalid');
      await page.locator('input[name=password]').fill('Episode-Demo-Only-284!');
      await button(page,'Entrar').click();
      if (audience === 'profesional') {
        await page.getByText('Hoy no hay citas por atención.',{exact:true}).waitFor();
        await page.screenshot({ path:output+'/inicio-profesional-sin-citas.png', animations:'disabled' });
        await button(page,'Disponibilidad').click();
        await page.getByRole('dialog',{name:'Configurar agenda'}).waitFor();
      } else {
        await page.getByText('Cuando se confirme una cita, aparecerá aquí.',{exact:true}).waitFor();
        assert.equal(await page.getByText('Por documentar',{exact:true}).count(),0);
        await page.screenshot({ path:output+'/inicio-paciente-sin-reservas.png', animations:'disabled' });
      }
      await context.unrouteAll({ behavior:'ignoreErrors' });
      await context.close();
    }
    assert.deepEqual(failures,[]);
    assert.deepEqual(observations,[
      { audience:'profesional',status:409,path:'/api/availability/me/exceptions/'+new Intl.DateTimeFormat('sv-SE',{dateStyle:'short',timeZone:'America/Los_Angeles'}).format(new Date(Date.now()+5*86400000)) },
      { audience:'profesional',status:404,path:'/api/admissions/consultations/:id' },
      { audience:'profesional',status:409,path:'/api/admissions/consultations/agenda-zone' },
      { audience:'profesional',status:429,path:'/api/admissions/consultations/:id/reschedule' },
      { audience:'profesional',status:503,path:'/api/admissions/consultations/:id/slots' },
    ]);
    fs.writeFileSync(output+'/results.json',JSON.stringify({ chromium:browser.version(),failures,observations,
      exactRescheduleReplay:operations.length===3, sameDayReschedule:true,
      professionalNavigationWithoutAdmissionList:true, deniedNavigationRemainsInAgenda:true, patientNavigation:true, coverageConflict:true, validZoneChange:true,
      attendanceHistory:true, completeInlineCalendar:true, sharedLayoutControls:true, booking:true, multipleStatusFilters:true,
      localPagination:true, availabilitySettings:true, dayRangeAndSpecialHours:true, patientCareAgendaCoherence:true, patientLayout:true, uncertainAvailabilityAndRecovery:true, professionalHomeWithoutAppointments:true, patientHomeWithoutBookings:true },null,2));
  } finally {
    await browser.close();
  }
}
main().catch(error=>{console.error(error.stack?.split('\n').slice(0,9).join('\n').replace(/Bearer [^\s]+/gi,'[masked]'));process.exitCode=1;});
