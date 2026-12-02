const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require('playwright');

const base = process.env.REVIEW_BASE;
const password = 'Episode-Demo-Only-284!';
const sampleMessage = 'Mensaje ficticio enviado desde el directorio.';
const survey = {results: [], events: [], screenshots: []};
const button = (page, name) => page.getByRole('button', {name, exact: true});
const heading = (page, name) => page.getByRole('heading', {name, exact: true});
const link = (page, name) => page.getByRole('link', {name, exact: true});
const selectedCard = (page, name) => page.getByRole('article').filter({has: heading(page, name)});
let active = 'SETUP', browser, patient, psychologist, professionalPath;

async function pageFor(width) {
  const page = await browser.newPage({viewport: {width, height: 900}, hasTouch: width < 500, locale: 'es-MX', timezoneId: 'America/Chihuahua'});
  page.setDefaultTimeout(12000);
  page.on('pageerror', () => survey.events.push({scenario: active, kind: 'pageerror', expected: false}));
  page.on('response', response => {
    const path = new URL(response.url()).pathname;
    const status = response.status();
    if (status >= 400) survey.events.push({scenario: active, kind: 'http', status,
      expected: path.startsWith('/api/care-requests/professional/') &&
        (['REQ01', 'REQ05'].includes(active) && status === 403 || active === 'REQ02' && status === 503),
    });
  });
  return page;
}
async function capture(page, file) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), 'Horizontal overflow');
  const path = 'screenshots/' + file + '.png';
  await page.screenshot({path: '/evidence/' + path, fullPage: true, animations: 'disabled',
    mask: [page.locator('input[type=password],input[type=email],textarea'), page.getByText(/^Mensaje ficticio (enviado|para el ensayo)/)],
    maskColor: '#64748b',
  });
  survey.screenshots.push({file: path, scenario: active, secretsMasked: true});
}
async function scenario(id, run) {
  active = id;
  try {
    await run();
    survey.results.push({id, status: 'PASS'});
    console.log(id + ' PASS');
  } catch (error) {
    survey.results.push({id, status: 'FAIL', failureCategory: error.name === 'TimeoutError' ? 'timeout' : 'assertion'});
    fs.writeFileSync('/control/browser-failure.txt', error.stack);
    throw error;
  } finally { fs.writeFileSync('/control/results.json', JSON.stringify(survey)); }
}
async function enter(page, email) {
  await button(page, 'Iniciar sesion').click();
  await page.locator('input[name=email]').fill(email);
  await page.locator('input[name=password]').fill(password);
  await button(page, 'Entrar').click();
}
async function decide(page, card, label) {
  await button(card, label).click();
  const dialog = page.getByRole('dialog', {name: label});
  await dialog.getByRole('checkbox').check();
  await button(dialog, label).click();
}

(async () => {
  browser = await chromium.launch({headless:true, args:['--no-sandbox','--host-resolver-rules=MAP frontend.localhost '+process.env.REVIEW_FRONTEND_IP]});
  fs.writeFileSync('/control/runtime.json', JSON.stringify({
    playwright: require('playwright/package.json').version, chromium: browser.version(), node: process.version,
    revision: process.env.REVIEW_REVISION, headless: true,
  }));
  patient = await pageFor(390);
  psychologist = await pageFor(1440);

  await scenario('REQ01', async () => {
    const visitor = await pageFor(1440);
    await visitor.goto(base + '/directorio');
    await link(visitor, 'Ver perfil de Bruno Salgado').click();
    await heading(visitor, 'Bruno Salgado').waitFor();
    assert.equal(await heading(visitor, 'Solicitar atención').count(), 0);
    await link(visitor, 'Volver al directorio').click();
    await link(visitor, 'Ver perfil de Elena Robles').click();
    professionalPath = new URL(visitor.url()).pathname;
    await heading(visitor, 'Solicitar atención').waitFor();
    await capture(visitor, 'solicitudes-escritorio-perfil');
    await link(visitor, 'Iniciar sesión o registrarme').click();
    await enter(visitor, 'sin-verificar@requests.invalid');
    await visitor.waitForURL(base + professionalPath);
    await button(visitor, 'Solicitar atención').click();
    await button(visitor, 'Enviar solicitud').click();
    await link(visitor, 'Ir a Mi cuenta y verificar mis datos').waitFor();
    await link(visitor, 'Ir a Mi cuenta y verificar mis datos').click();
    await link(visitor, 'Volver al perfil profesional').waitFor();
    await visitor.close();
    const invited = await pageFor(390);
    await invited.goto(base + professionalPath);
    await link(invited, 'Iniciar sesión o registrarme').click();
    await enter(invited, 'invitacion@requests.invalid');
    await invited.waitForURL(base + professionalPath);
    await button(invited, 'Solicitar atención').click();
    await button(invited, 'Enviar solicitud').click();
    await invited.getByText('Tienes una invitación de este profesional.', {exact:false}).waitFor();
    await link(invited, 'Ir a Mi atención').click();
    await heading(invited, 'Invitación de vinculación').waitFor();
    await heading(invited, 'Elena Robles').waitFor();
    await invited.close();
  });

  await scenario('REQ04', async () => {
    for (const [width, size] of [[1440, 'escritorio'], [390, 'movil']]) {
      const signedIn = await pageFor(width);
      await signedIn.goto(base);
      await enter(signedIn, 'verificada@requests.invalid');
      const search = link(signedIn, 'Buscar psicólogos');
      await search.waitFor();
      await capture(signedIn, 'buscar-psicologos-inicio-' + size);
      await search.focus();
      await signedIn.keyboard.press('Enter');
      await heading(signedIn, 'Directorio profesional').waitFor();
      await link(signedIn, 'Ver perfil de Elena Robles').click();
      await button(signedIn, 'Solicitar atención').waitFor();
      await link(signedIn, 'Acceder a PsicoPanel').click();
      await button(signedIn, 'Mi atención').click();
      await heading(signedIn, 'Mi atención').waitFor();
      await search.click();
      await heading(signedIn, 'Directorio profesional').waitFor();
      await signedIn.close();
    }
  });

  await scenario('REQ05', async () => {
    for (const [width, size] of [[1440, 'escritorio'], [390, 'movil']]) {
      const unverified = await pageFor(width);
      await unverified.goto(base + professionalPath);
      await link(unverified, 'Iniciar sesión o registrarme').click();
      await enter(unverified, 'sin-verificar@requests.invalid');
      await unverified.waitForURL(base + professionalPath);
      await button(unverified, 'Solicitar atención').click();
      const draft = unverified.getByLabel('Mensaje opcional');
      await draft.fill(sampleMessage);
      let submissions = 0;
      unverified.on('request', request => {
        if (request.method() === 'POST' && new URL(request.url()).pathname.startsWith('/api/care-requests/professional/')) {
          submissions++;
        }
      });
      await button(unverified, 'Enviar solicitud').click();
      const verify = button(unverified, 'Ir a Mi cuenta y verificar mis datos');
      await verify.waitFor();
      assert.equal(await draft.inputValue(), sampleMessage);
      await verify.click();
      const dialog = unverified.getByRole('dialog', {name: '¿Ir a verificar tus datos?'});
      await dialog.getByText(/se descartará el mensaje/).waitFor();
      await capture(unverified, 'verificar-borrador-' + size);
      await button(dialog, 'Seguir editando').click();
      await dialog.waitFor({state: 'hidden'});
      assert.equal(await draft.inputValue(), sampleMessage);
      assert.equal(await verify.evaluate(button => document.activeElement === button), true);
      await verify.click();
      await link(dialog, 'Continuar y descartar mensaje').click();
      const returnLink = link(unverified, 'Volver al perfil profesional');
      await returnLink.waitFor();
      assert.equal(await returnLink.getAttribute('href'), professionalPath);
      await returnLink.click();
      await button(unverified, 'Solicitar atención').click();
      assert.equal(await draft.inputValue(), '');
      assert.equal(submissions, 1);
      assert.ok(await unverified.evaluate(text =>
        !window.location.href.includes(text) && !JSON.stringify(history.state).includes(text) &&
        [localStorage, sessionStorage].every(storage => !Object.values(storage).some(value => value.includes(text))), sampleMessage));
      await unverified.close();
    }
  });

  await scenario('REQ02', async () => {
    await patient.goto(base + professionalPath);
    await link(patient, 'Iniciar sesión o registrarme').click();
    await enter(patient, 'verificada@requests.invalid');
    await patient.waitForURL(base + professionalPath);
    await patient.getByRole('button', {name:'Solicitar atención', exact:true}).focus();
    await patient.keyboard.press('Enter');
    const message = patient.getByLabel('Mensaje opcional');
    await message.fill(sampleMessage);
    const simulatedFailure = '**/api/care-requests/professional/*';
    await patient.route(simulatedFailure, route => route.fulfill({
      status: 503, json: {success:false,message:'No se pudo completar el envío. Reintenta.'},
    }), {times:1});
    await button(patient, 'Enviar solicitud').click();
    await patient.getByRole('alert').filter({hasText:'No se pudo completar el envío'}).waitFor();
    assert.equal(await message.inputValue(), sampleMessage);
    await button(patient, 'Enviar solicitud').click();
    await patient.getByText('Solicitud enviada.', {exact:false}).waitFor();
    await link(patient, 'Ir a Mi atención').click();
    await heading(patient, 'Mis solicitudes de atención').waitFor();
    await patient.getByText('Esperando respuesta del profesional', {exact:true}).waitFor();
    await capture(patient, 'solicitudes-movil-espera');

    await psychologist.goto(base);
    await enter(psychologist, 'elena@directory.invalid');
    await button(psychologist, 'Responder solicitudes').waitFor();
    assert.equal(await link(psychologist, 'Buscar psicólogos').count(), 0);
    await button(psychologist, 'Responder solicitudes').click();
    await heading(psychologist, 'Solicitudes recibidas').waitFor();
    const pending = selectedCard(psychologist, 'verificada Ficticia');
    await pending.getByText(sampleMessage, {exact:true}).waitFor();
    assert.equal(await pending.getByText(/@requests\.invalid|\+526/).count(), 0);
    await capture(psychologist, 'solicitudes-escritorio-bandeja');
    await button(pending, 'Rechazar solicitud').click();
    await psychologist.keyboard.press('Escape');
    assert.equal(await psychologist.getByRole('dialog').count(), 0);
    await decide(psychologist, pending, 'Aceptar solicitud');
    await pending.getByText('Esperando confirmación del paciente', {exact:true}).waitFor();
  });

  await scenario('REQ03', async () => {
    await patient.goto(base);
    await button(patient, 'Revisar mi solicitud').click();
    const pending = selectedCard(patient, 'Elena Robles');
    await pending.getByText('Solicitud aceptada: confirma tu vinculación', {exact:true}).waitFor();
    await pending.getByText(sampleMessage, {exact:true}).waitFor();
    await capture(patient, 'solicitudes-movil-confirmacion');
    // Keep the previous list on screen until the UI handles the successful mutation.
    const listRefresh = await patient.evaluateHandle(() => {
      const fetch = window.fetch;
      const gate = Promise.withResolvers();
      const listRefresh = {
        held: false,
        release() {
          window.fetch = fetch;
          gate.resolve();
        },
      };
      window.fetch = async (url, options) => {
        if (typeof url === 'string' && new URL(url, location.href).pathname === '/api/care-requests' && !options?.method) {
          listRefresh.held = true;
          await gate.promise;
        }
        return fetch(url, options);
      };
      return listRefresh;
    });
    try {
      await decide(patient, pending, 'Confirmar mi vinculación');
      await patient.getByText('Vinculación completada. La admisión está pendiente.', {exact:true}).waitFor();
      assert.equal(await listRefresh.evaluate(gate => gate.held), true, 'REQ03: the request list refresh must be held');
      assert.equal(await patient.getByText(sampleMessage, {exact:true}).count(), 0,
        'REQ03: confirmed request message must disappear before the held list refresh');
      await capture(patient, 'solicitudes-movil-vinculacion');
    } finally {
      await listRefresh.evaluate(gate => gate.release());
      await listRefresh.dispose();
    }
    await button(patient, 'Abrir ficha de atención').click();
    await heading(patient, 'Ficha de atención').waitFor();
    await heading(patient, 'Elena Robles').waitFor();

    await psychologist.goto(base + '/?atencion=solicitudes');
    await heading(psychologist, 'Solicitudes recibidas').waitFor();
    await button(psychologist, 'Abrir ficha de atención').click();
    await heading(psychologist, 'verificada Ficticia').waitFor();
    await button(psychologist, 'Enviar entrevista inicial').click();
    await heading(psychologist, 'Entrevista enviada al paciente').waitFor();
    await capture(psychologist, 'solicitudes-escritorio-admision');
  });
})().catch(() => {process.exitCode = 1;}).finally(async () => {await browser?.close();});
