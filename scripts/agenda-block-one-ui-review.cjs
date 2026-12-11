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
      const context = await browser.newContext({ viewport:{width,height:width<500?844:1080},locale:'es-MX',timezoneId:tz,reducedMotion:'reduce' });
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
      await heading(page,audience==='profesional'?'Agenda de atención':'Tu próxima consulta').waitFor();
      await page.getByText('Hora de Los Ángeles',{exact:false}).first().waitFor();
      await page.screenshot({path:output+'/inicio-'+audience+'.png',animations:'disabled'});
      await button(page,audience==='profesional'?'Abrir Agenda':'Ver mis citas').click();
      await heading(page,audience==='profesional'?'Agenda de Citas':'Mis Citas').waitFor();
      await page.getByText('El calendario muestra el período visible', {exact:false}).waitFor();
      await page.getByText('Consultando citas de atención…',{exact:false}).waitFor({state:'hidden'});
      const size = await page.getByRole('main').evaluate(node => ({ scroll:node.scrollWidth, content:node.clientWidth }));
      assert.ok(size.scroll <= size.content + 1, JSON.stringify({ audience, size }));
      const calendar = page.locator('.agenda-composition');
      const spanish = new Intl.DateTimeFormat('es-MX', { dateStyle:'long', timeZone:'America/Los_Angeles' });
      const civil = new Intl.DateTimeFormat('sv-SE', { dateStyle:'short', timeZone:'America/Los_Angeles' });
      const capture = name => page.screenshot({ path:output+'/'+name+'.png', animations:'disabled' });
      const dateAt = offset => new Date(Date.now() + offset * 86400000);
      async function pickDate(offset) {
        const trigger = page.getByRole('button',{name:/^Ir a una fecha/});
        await trigger.click();
        const picker = page.getByRole('dialog',{name:'Ir a una fecha'});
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
        await page.getByRole('heading',{name:'Citas del '+spanish.format(target)}).waitFor();
      }

      await pickDate(5);
      if (audience==='profesional') {
        const row = page.locator('.agenda-appointment-row').filter({has:heading(page,'bq5')});
        const other = page.locator('.agenda-appointment-row').filter({has:heading(page,'bq6')});
        await row.waitFor();
        await other.waitFor();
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
        await button(page,'Espacio de trabajo').click();
        const positions = await calendar.evaluate(element => [...element.children].map(child => child.getBoundingClientRect().top));
        assert.ok(Math.abs(positions[0] - positions[1]) <= 1);
        await capture('agenda-lateral-semanal');
        await button(page,'Mensual').click();
        await page.getByRole('button',{name:/^Programadas\s*\d+/}).waitFor();
        await row.waitFor();
        await other.waitFor();
        await capture('agenda-lateral-mensual');
        await button(page,'Vista amplia').click();
        await page.getByRole('button',{name:/^Programadas/}).click();
        const select = page.getByRole('button',{name:/^Estado de cita/});
        await select.click();
        await page.getByRole('listbox',{name:'Estado de cita'}).waitFor();
        await capture('agenda-filtros');
        await page.keyboard.press('Escape');
        assert.equal(await select.evaluate(el=>el===document.activeElement),true);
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

        await button(page,'Zona de Agenda · Hora de Los Ángeles').click();
        const settings = page.getByRole('dialog',{name:'Zona horaria de Agenda'});
        await settings.getByRole('heading',{name:'Zona horaria de Agenda'}).waitFor();
        await settings.getByRole('textbox',{name:'Buscar zona horaria'}).fill('Mexico');
        await settings.getByRole('radio',{name:/Ciudad de México/}).waitFor();
        await capture('zona-selector');
        await settings.getByRole('textbox',{name:'Buscar zona horaria'}).fill('UTC');
        await settings.getByRole('radio',{name:/Tiempo universal coordinado/}).check();
        await button(settings,'Confirmar cambio de zona').click();
        const conflict = page.getByRole('dialog',{name:'No se pudo cambiar la zona horaria'});
        await conflict.waitFor();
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
        const dayField = reschedule.getByRole('button',{name:/Nueva fecha/});
        await dayField.click();
        const dates = page.getByRole('dialog',{name:'Nueva fecha',exact:true});
        await dates.waitFor();
        assert.notEqual(await dates.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
        await capture('reprogramacion-fecha');
        await page.keyboard.press('Escape');
        assert.equal(await dayField.evaluate(el=>el===document.activeElement),true);
        await reschedule.getByRole('button',{name:/Nueva hora/}).click();
        await page.getByRole('listbox',{name:'Nueva hora'}).waitFor();
        await capture('reprogramacion-hora');
        await page.getByRole('option',{name:'12:00',exact:true}).click();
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

        await button(page,'Zona de Agenda · Hora de Los Ángeles').click();
        await settings.getByRole('textbox',{name:'Buscar zona horaria'}).fill('Phoenix');
        await settings.getByRole('radio',{name:/Phoenix/}).check();
        await button(settings,'Confirmar cambio de zona').click();
        await button(page,'Zona de Agenda · America/Phoenix').waitFor();
      } else {
        const row = page.locator('.agenda-appointment-row').filter({has:heading(page,'Profesional ficticio bp4')});
        await row.waitFor();
        await row.getByText('En tu dispositivo',{exact:false}).waitFor();
        await capture('agenda-paciente');
        await row.scrollIntoViewIfNeeded();
        await capture('agenda-paciente-citas');
        assert.equal(await button(page,'Reservar por atención').count(),0);
        assert.equal(await button(page,'Reprogramar').count(),0);
        assert.equal(await page.getByText('Por documentar',{exact:true}).count(),0);
        await button(row,'Ver ficha').click();
        await button(page,'Volver a Mis citas').click();
        await row.waitFor();
      }
      await context.unrouteAll({ behavior:'ignoreErrors' });
      await context.close();
    }
    assert.deepEqual(failures,[]);
    assert.deepEqual(observations,[
      { audience:'profesional',status:404,path:'/api/admissions/consultations/:id' },
      { audience:'profesional',status:409,path:'/api/admissions/consultations/agenda-zone' },
      { audience:'profesional',status:429,path:'/api/admissions/consultations/:id/reschedule' },
    ]);
    fs.writeFileSync(output+'/results.json',JSON.stringify({ chromium:browser.version(),failures,observations,
      exactRescheduleReplay:operations.length===3, sameDayReschedule:true,
      professionalNavigationWithoutAdmissionList:true, deniedNavigationRemainsInAgenda:true, patientNavigation:true, coverageConflict:true, validZoneChange:true,
      attendanceHistory:true, opaqueDatePicker:true, sharedLayoutControls:true },null,2));
  } finally {
    await browser.close();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
