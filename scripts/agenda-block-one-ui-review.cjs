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
      const context = await browser.newContext({ viewport:{width,height:width<500?844:900},locale:'es-MX',timezoneId:tz,reducedMotion:'reduce' });
      await context.route(apiForward + '/api/**', async route => {
        const request = route.request();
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
      if (audience==='profesional') await button(page,'Semana siguiente').click();
      else await button(page,'Mensual').click();
      const reservedDay = page.getByRole('button').filter({ hasText: audience==='profesional' ? /11:00.*(?:Bq5|Paciente|ficticio)|11:00.*Cita de seguimiento/i : /Cita de seguimiento/ }).first();
      await reservedDay.waitFor();
      await page.screenshot({path:output+'/agenda-'+audience+'.png',animations:'disabled'});
      const size = await page.getByRole('main').evaluate(node=>({ scroll:node.scrollWidth, content:node.clientWidth }));
      assert.ok(size.scroll<=size.content+1,JSON.stringify({audience,size}));
      if (audience==='profesional') {
        await button(page,'Zona de Agenda · Hora de Los Ángeles').click();
        await heading(page,'Zona de Agenda').waitFor();
        await page.getByLabel('Zona horaria').fill('UTC');
        await button(page,'Confirmar cambio de zona').click();
        await page.getByText('La zona sigue igual.',{exact:false}).waitFor();
        assert.ok(await page.getByRole('dialog').getByRole('listitem').count());
        await page.screenshot({path:output+'/zona-conflicto.png',animations:'disabled'});
        await button(page,'Volver').click();
        await button(page,'Reservar por atención').click();
        await page.getByRole('button',{name:/Atención Elige/}).click();
        await page.getByRole('listbox',{name:'Atención'}).getByRole('option').filter({hasNotText:'Elige una atención'}).first().click();
        await page.getByText('Horarios de 60 minutos',{exact:false}).or(page.getByText('No hay turnos disponibles en esta fecha.',{exact:true})).first().waitFor();
        await button(page,'Cerrar').click();
        await reservedDay.click();
        await button(page,'Reprogramar').first().click();
        const reschedule = page.getByRole('dialog',{name:'Reprogramar cita'});
        await reschedule.getByRole('button',{name:/Nueva fecha/}).click();
        const date = new Date(Date.now() + 2*86400000);
        const label = new Intl.DateTimeFormat('es-MX',{dateStyle:'long',timeZone:'America/Los_Angeles'}).format(date);
        if (date.getMonth() !== new Date().getMonth()) await reschedule.getByRole('button',{name:'Mes siguiente'}).click();
        await reschedule.getByRole('button',{name:label,exact:true}).click();
        await reschedule.getByRole('button',{name:/Nueva hora/}).click();
        await reschedule.getByRole('option',{name:'11:00',exact:true}).click();
        await page.screenshot({path:output+'/reprogramacion.png',animations:'disabled'});
        dropReceipt = true;
        await button(reschedule,'Confirmar reprogramación').click();
        await button(page,'Confirmar resultado').click();
        await page.getByText('El resultado sigue por confirmar.',{exact:false}).waitFor();
        await button(page,'Confirmar resultado').click();
        await page.getByText('Operación confirmada.',{exact:false}).waitFor();
        assert.equal(operations.length,3);
        assert.deepEqual(operations[0],operations[1]);
        assert.deepEqual(operations[0],operations[2]);
      } else {
        assert.equal(await button(page,'Reservar por atención').count(),0);
        assert.equal(await button(page,'Reprogramar').count(),0);
        assert.equal(await page.getByText('Por documentar',{exact:true}).count(),0);
      }
      await context.close();
    }
    assert.deepEqual(failures,[]);
    assert.deepEqual(observations,[
      { audience:'profesional',status:409,path:'/api/admissions/consultations/agenda-zone' },
      { audience:'profesional',status:429,path:'/api/admissions/consultations/:id/reschedule' },
    ]);
    fs.writeFileSync(output+'/results.json',JSON.stringify({ chromium:browser.version(),failures,observations,
      exactRescheduleReplay:operations.length===3 },null,2));
  } finally {
    await browser.close();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
