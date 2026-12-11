/* Run against a new, disposable CONSULTATION_WORKSPACE_DEMO fixture. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const { chromium } = require('playwright');
const api = 'http://127.0.0.1:' + process.env.DEMO_API_PORT;
const detail = /^\/api\/admissions\/consultations\/[a-f0-9-]+$/;
const isDetail = path => detail.test(path);
const isContext = path => path === '/api/admissions/care-context';
const isLink = path => path === '/api/bilateral-invitations/linked-patients';
const isDocumentation = path => path.endsWith('/documentation');
const isDraft = path => path.endsWith('/save-session-draft');
const isAddendum = path => path.endsWith('/add-session-addendum');
const synthetic = 'Texto ficticio de recuperación';
const otherSynthetic = 'Texto ficticio de otra revisión';
const button = (scope, name) => scope.getByRole('button', { name, exact: typeof name === 'string' });
const tab = (page, name) => page.getByRole('tab', { name, exact: true });
const note = page => page.getByRole('dialog', { name: 'Documentación de la sesión' });
const field = page => note(page).getByLabel('Evolución del paciente');
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve=yes; reject=no; });
  return { resolve, reject, promise };
};
async function waitFor(promise, label) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(label)), 20000);
    })]);
  } finally { clearTimeout(timer); }
}

async function main() {
  const browser = await chromium.launch({ headless:true, args:['--no-sandbox',
    '--host-resolver-rules=MAP frontend.localhost ' + process.env.REVIEW_FRONTEND_IP] });
  const tracked = [];
  const unexpected = [];
  const cases = [];
  let addendumPosts = 0;
  const baseline = 'aac42dd2671278335d0193bc90fb9613eee79a3f';

  async function configure(page) {
    tracked.push(page);
    page.setDefaultTimeout(18000);
    const taps = [];
    const deliberate = new Set();
    page.on('response', response => {
      if (response.status() >= 400 && !deliberate.has(response.request())) unexpected.push(response.status());
    });
    page.on('pageerror', error => unexpected.push(error.name));
    await page.route(api+'/**', async route => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (request.method()==='POST' && isAddendum(path)) addendumPosts++;
      const index = taps.findIndex(tap => tap.matches(path, request.method()));
      if (index !== -1) {
        const [tap] = taps.splice(index, 1);
        if (tap.status && !tap.forward) {
          deliberate.add(request);
          await route.fulfill({ status:tap.status, headers:{ 'access-control-allow-origin':'*', ...tap.headers },
            json:{ message:'Respuesta controlada de la prueba' } });
          tap.seen.resolve({ request });
          return;
        }
        const response = await route.fetch({ url:request.url().replace(api, 'http://api:5000') });
        tap.seen.resolve({ request, response });
        await tap.release.promise;
        if (tap.status) {
          deliberate.add(request);
          await route.fulfill({ response, status:tap.status, json:{ message:'Respuesta incierta controlada de la prueba' } }).catch(()=>{});
        } else await route.fulfill({ response }).catch(()=>{});
        return;
      }
      const response = await route.fetch({ url:request.url().replace(api, 'http://api:5000') });
      await route.fulfill({ response }).catch(()=>{});
    });
    return (matches, { status, forward, headers } = {}) => {
      const tap = { matches, status, forward, headers, seen:deferred(), release:deferred() };
      taps.push(tap);
      return tap;
    };
  }

  async function login(page, who) {
    await button(page, 'Entrar').waitFor();
    await page.getByLabel(/correo/i).first().fill(who+'@bilateral.invalid');
    await page.locator('input[name=password]').fill('Episode-Demo-Only-284!');
    await button(page,'Entrar').click();
  }

  async function actor(who, viewport) {
    const context = await browser.newContext({ viewport, locale:'es-MX', reducedMotion:'reduce' });
    const page = await context.newPage();
    const intercept = await configure(page);
    await page.goto('http://frontend.localhost:5173');
    await login(page, who);
    const nav = page.getByRole('navigation', { name:'Navegación ' + (viewport.width > 767 ? 'principal' : 'móvil') });
    await button(nav, who === 'bp4' ? 'Mis pacientes' : 'Mi atención').click();
    return { page, intercept };
  }

  async function expectSuspended(page) {
    const editor = note(page);
    await editor.getByText(/No pudimos verificar temporalmente el acceso/).waitFor();
    assert.equal(await editor.locator('textarea, input, time, .care-editor__narrative').count(), 0, 'contenido fuera del DOM');
    assert.equal(await button(editor, /^(Guardar borrador|Finalizar esta revisión|Incorporar adenda|Confirmar resultado)$/).count(), 0,
      'operaciones ausentes durante la suspensión');
  }

  async function loseAndRecover({ page, intercept }, pathTest, method, verify = async () => {}) {
    const recheck = intercept((path,m) => m === 'GET' && isDocumentation(path));
    const fault = intercept((path,m) => m === method && pathTest(path), {status:503});
    await waitFor(fault.seen.promise,'No apareció la revalidación automática esperada');
    await expectSuspended(page);
    await button(note(page),'Volver a verificar el acceso').click();
    const { response } = await waitFor(recheck.seen.promise,'Faltó la relectura de documentación de la cita');
    assert.equal(response.status(),200);
    assert.equal(await note(page).locator('textarea, .care-editor__narrative').count(),0,
      'la recuperación del contexto y del detalle no basta por sí sola');
    await verify();
    recheck.release.resolve();
  }

  async function closeDiscard(page) {
    await button(note(page),'Cerrar').click();
    await note(page).getByRole('heading',{name:'¿Cerrar la documentación?'}).waitFor();
    await button(note(page),'Cerrar de todos modos').click();
    await note(page).waitFor({state:'detached'});
  }

  async function loseAddendumReceipt({ page, intercept }) {
    const editor = note(page);
    const held = intercept((path,method) => method==='POST' && isAddendum(path), {status:503,forward:true});
    await editor.getByLabel('Motivo',{exact:true}).fill(synthetic);
    await editor.getByLabel('Corrección o ampliación').fill(otherSynthetic);
    await button(editor,'Incorporar adenda').click();
    const write = await waitFor(held.seen.promise,'La incorporación de la adenda no llegó al servidor');
    assert.equal(write.response.status(),200);
    const receipt = (await write.response.json()).data;
    const original = write.request.postDataJSON();
    assert.ok(original.operationId && original.appointmentId && Number.isInteger(original.expectedRevision));
    assert.ok(receipt.addendumId && receipt.appointmentId === original.appointmentId && receipt.revision === original.expectedRevision);
    held.release.resolve();
    await button(editor,'Confirmar resultado').waitFor();
    return { write, receipt };
  }

  async function readAddenda(page, write) {
    const url = new URL(write.request.url().replace(api,'http://api:5000').replace(/add-session-addendum$/,'documentation'));
    url.searchParams.set('appointmentId',write.request.postDataJSON().appointmentId);
    const response = await page.request.get(url.href,{headers:{authorization:await write.request.headerValue('authorization')}});
    assert.equal(response.status(),200);
    const { data } = await response.json();
    assert.equal(data.state,'finalized');
    return data.addenda;
  }

  async function blockConfirmation({ page, intercept }, write, status, headers) {
    const target = new URL(write.request.url()).pathname;
    const blocked = intercept((path,method) => method==='POST' && path===target,{status,headers});
    const editor = note(page);
    await button(editor,'Confirmar resultado').click();
    const attempt = await waitFor(blocked.seen.promise,'No se capturó el reintento limitado');
    assert.ok(attempt.request.postData() === write.request.postData(),'la confirmación conserva el payload exacto');
    await editor.getByText('Procesando…',{exact:true}).waitFor({state:'hidden'});
    await editor.getByRole('alert').waitFor();
    return {
      pending:await button(editor,'Confirmar resultado').count() === 1,
      incorporationBlocked:await button(editor,'Incorporar adenda').count() === 1
        ? await button(editor,'Incorporar adenda').isDisabled() : null,
    };
  }

  async function captureLimit(page, filename) {
    const editor = note(page);
    const alert = editor.getByRole('alert');
    await alert.scrollIntoViewIfNeeded();
    const [messageBox, buttonBox] = await Promise.all([alert.boundingBox(), button(editor,'Confirmar resultado').boundingBox()]);
    await page.screenshot({path:'/evidence/'+filename,clip:{
      x:messageBox.x, y:messageBox.y, width:messageBox.width, height:buttonBox.y+buttonBox.height-messageBox.y,
    }});
  }

  try {
    const pro = await actor('bp4',{width:1440,height:900});
    const { page, intercept } = pro;
    await button(page,'Abrir atención de bq5').click();
    await tab(page,'Notas').click();
    const pending = () => button(page,/^Documentar sesión del /).first();
    await pending().click();
    await field(page).fill(synthetic);
    await loseAndRecover(pro,isDetail,'GET');
    await field(page).waitFor();
    assert.ok(await field(page).inputValue() === synthetic,'conservación del borrador después del detalle');
    await loseAndRecover(pro,isContext,'POST');
    await field(page).waitFor();
    assert.ok(await field(page).inputValue() === synthetic,'conservación del borrador después del contexto');
    cases.push('detalle y contexto 503, ocultación y verificación exacta');
    await page.keyboard.press('Escape');
    await note(page).getByRole('heading',{name:'¿Cerrar la documentación?'}).waitFor();
    await button(note(page),'Seguir en la documentación').click();
    assert.ok(await field(page).inputValue() === synthetic,'continuar tras la confirmación de descarte');
    await closeDiscard(page);
    await pending().click();
    assert.equal((await field(page).inputValue()).length,0,'el cierre voluntario elimina el estado local');
    await button(note(page),'Cerrar').click();
    cases.push('confirmación y descarte voluntario');

    await button(page,/^Consultar sesión del /).first().click();
    await note(page).getByLabel('Motivo',{exact:true}).fill(synthetic);
    await note(page).getByLabel('Corrección o ampliación').fill(otherSynthetic);
    await loseAndRecover(pro,isLink,'GET');
    await note(page).getByLabel('Motivo',{exact:true}).waitFor();
    assert.ok(await note(page).getByLabel('Motivo',{exact:true}).inputValue() === synthetic,'motivo retenido');
    assert.ok(await note(page).getByLabel('Corrección o ampliación').inputValue() === otherSynthetic,'adenda retenida');
    await closeDiscard(page);
    cases.push('campos de adenda tras caída de vínculos');

    await button(page,/^Consultar sesión del /).first().click();
    await note(page).getByRole('heading',{name:'Nota finalizada',exact:true}).waitFor();
    const countBeforeWrite = await note(page).locator('.care-editor__addendum').count();
    const addendum = await loseAddendumReceipt(pro);
    const addendaAfterWrite = await readAddenda(page,addendum.write);
    assert.equal(addendaAfterWrite.length,countBeforeWrite+1);
    assert.equal(addendaAfterWrite.filter(item=>item.id===addendum.receipt.addendumId).length,1);
    await loseAndRecover(pro,isContext,'POST');
    const limited = await blockConfirmation(pro,addendum.write,429,{
      'Retry-After':'2','Access-Control-Expose-Headers':'Retry-After',
    });
    const rateLimitReport = {
      headReauditado:'9ecccb0a21d480d4ca7d2a104af4af1f5126c728',
      escrituraInicial:200, reciboNoEntregado:true, primerReintento:429,
      primerReintentoSinConsultarServidor:true,
      unRegistroConElAddendumIdOriginal:addendaAfterWrite.filter(item=>item.id===addendum.receipt.addendumId).length===1,
      intentoPendiente:limited.pending, nuevaIncorporacionBloqueada:limited.incorporationBlocked,
      eventosInesperados:unexpected.length,
    };
    assert.deepEqual(unexpected,[]);
    fs.writeFileSync('/evidence/reconciliacion-429.json',JSON.stringify(rateLimitReport,null,2)+'\n');
    assert.ok(limited.pending && limited.incorporationBlocked,'un 429 debe conservar la confirmación e impedir una nueva incorporación');
    assert.match(await note(page).getByRole('alert').innerText(),/2 segundos/);
    await captureLimit(page,'limite-escritorio.png');
    await page.setViewportSize({width:390,height:900});
    await captureLimit(page,'limite-movil.png');
    await page.setViewportSize({width:1440,height:900});
    const limitedAgain = await blockConfirmation(pro,addendum.write,429);
    assert.ok(limitedAgain.pending && limitedAgain.incorporationBlocked,'un segundo 429 mantiene bloqueada la nueva incorporación');
    assert.match(await note(page).getByRole('alert').innerText(),/más tarde/);

    const addendumPath = new URL(addendum.write.request.url()).pathname;
    const reconciled = intercept((path,method)=>method==='POST'&&path===addendumPath);
    await button(note(page),'Confirmar resultado').click();
    const addendumRetry = await waitFor(reconciled.seen.promise,'No se consultó el recibo original de la adenda');
    assert.equal(addendumRetry.response.status(),200);
    assert.ok(addendumRetry.request.postData()===addendum.write.request.postData(),'replay exacto de la adenda');
    assert.ok(JSON.stringify((await addendumRetry.response.json()).data)===JSON.stringify(addendum.receipt),
      'mismo recibo completo incluido addendumId');
    reconciled.release.resolve();
    await note(page).getByText('Adenda incorporada.',{exact:true}).waitFor();
    const addendaAfterReplay = await readAddenda(page,addendum.write);
    assert.ok(addendaAfterReplay.length===addendaAfterWrite.length &&
      addendaAfterReplay.every((item,index)=>item.id===addendaAfterWrite[index].id),'el replay no añade otro registro');
    assert.equal(addendumPosts,4,'solo hubo cuatro POST iniciados expresamente');
    await button(note(page),'Cerrar').click();
    await note(page).waitFor({state:'detached'});
    cases.push('adenda registrada con PostgreSQL, dos respuestas 429 y un único recibo');

    async function replay(write, receipt) {
      const reconciled = intercept((p,m)=>m==='POST'&&isDraft(p));
      await button(note(page),'Confirmar resultado').click();
      const retry = await waitFor(reconciled.seen.promise,'El reintento no llegó al servidor');
      assert.equal(retry.response.status(),200);
      const retriedReceipt = (await retry.response.json()).data;
      assert.ok(retry.request.postData() === write.request.postData(),'payload e identidad originales byte por byte');
      assert.equal(retriedReceipt.revision,receipt.revision,'revisión única tras replay');
      assert.equal(retriedReceipt.savedAt,receipt.savedAt,'mismo recibo de escritura');
      reconciled.release.resolve();
      await note(page).getByText('Borrador guardado.',{exact:true}).waitFor();
    }

    await pending().click();
    await field(page).fill(synthetic);
    const held = intercept((p,m)=>m==='POST'&&isDraft(p));
    await button(note(page),'Guardar borrador').click();
    const inFlight = await waitFor(held.seen.promise,'La escritura inicial no llegó al servidor');
    const receipt = (await inFlight.response.json()).data;
    assert.equal(inFlight.response.status(),200);
    const payload = inFlight.request.postDataJSON();
    assert.ok(payload.operationId && payload.appointmentId && payload.expectedRevision === 0);
    await loseAndRecover(pro,isDetail,'GET',async () => {
      held.release.resolve();
      assert.equal(await button(note(page),'Confirmar resultado').count(),0);
    });
    await field(page).waitFor();
    assert.ok(await field(page).inputValue() === synthetic,'borrador retenido con POST abortado en el navegador');
    await replay(inFlight, receipt);
    cases.push('escritura en curso y reconciliación con el mismo recibo');

    await field(page).fill(otherSynthetic);
    const uncertain = intercept((p,m)=>m==='POST'&&isDraft(p),{status:503,forward:true});
    await button(note(page),'Guardar borrador').click();
    const lost = await waitFor(uncertain.seen.promise,'La segunda escritura no llegó al servidor');
    assert.equal(lost.response.status(),200);
    const secondReceipt = (await lost.response.json()).data;
    uncertain.release.resolve();
    await button(note(page),'Confirmar resultado').waitFor();
    await loseAndRecover(pro,isContext,'POST');
    await replay(lost,secondReceipt);
    cases.push('resultado incierto previo a la caída del contexto');

    await button(note(page),'Revisar y finalizar').click();
    await note(page).getByRole('heading',{name:'Revisa el contenido que se incorporará'}).waitFor();
    await loseAndRecover(pro,isDetail,'GET');
    await note(page).getByRole('heading',{name:'Revisa el contenido que se incorporará'}).waitFor();
    await button(note(page),'Volver al borrador').click();

    await field(page).fill(synthetic);
    const concurrent = await page.evaluate(async ({ url, payload }) => {
      const response = await fetch(url, {
        method:'POST', headers:{ Authorization:'Bearer '+localStorage.getItem('psicopanel_auth_token'), 'Content-Type':'application/json' },
        body:JSON.stringify(payload),
      });
      return response.status;
    }, { url:lost.request.url(), payload:{ ...lost.request.postDataJSON(), operationId:randomUUID(), expectedRevision:secondReceipt.revision } });
    assert.equal(concurrent,200);
    await loseAndRecover(pro,isDetail,'GET');
    await note(page).getByRole('heading',{name:'La sesión se actualizó en otro lugar'}).waitFor();
    assert.ok(await field(page).inputValue() === synthetic,'el conflicto conserva la edición local');
    assert.ok(await button(note(page),'Guardar borrador').isDisabled());
    await button(note(page),'Consultar versión vigente').click();
    await button(note(page),'Usar versión vigente').click();
    assert.ok(await field(page).inputValue() === otherSynthetic,'la revisión vigente exige una decisión expresa');
    await button(note(page),'Cerrar').click();
    await note(page).waitFor({state:'detached'});
    cases.push('confirmación exacta y conflictos de revisión');

    await button(page,/^Consultar sesión del /).first().click();
    const scopedAddendum = await loseAddendumReceipt(pro);
    assert.ok((await blockConfirmation(pro,scopedAddendum.write,429)).pending);
    const invalidReplay = await blockConfirmation(pro,scopedAddendum.write,400);
    assert.ok(invalidReplay.pending && invalidReplay.incorporationBlocked,'un rechazo previo al recibo no libera la operación original');
    await page.getByRole('button',{name:'Volver a Mis pacientes',exact:true,includeHidden:true}).evaluate(el=>el.click());
    await note(page).waitFor({state:'detached'});
    await button(page,'Abrir atención de bq6').click();
    await button(page,'Volver a Mis pacientes').click();
    await button(page,'Abrir atención de bq5').click();
    await tab(page,'Notas').click();
    await button(page,/^Consultar sesión del /).first().click();
    await note(page).getByRole('heading',{name:'Nota finalizada',exact:true}).waitFor();
    assert.equal(await button(note(page),'Confirmar resultado').count(),0,'el intento limitado no regresa después de A → B → A');
    assert.equal(await note(page).getByLabel('Motivo',{exact:true}).inputValue(),'');
    await button(note(page),'Cerrar').click();
    await note(page).waitFor({state:'detached'});

    // Session A -> B -> A while the first scope has a reply waiting.
    const firstRead = intercept((p,m)=>m==='GET'&&isDocumentation(p));
    await button(page,/^Continuar sesión del /).first().click();
    await waitFor(firstRead.seen.promise,'No se capturó la lectura de la cita anterior');
    await page.getByRole('button',{name:'Volver a Mis pacientes',exact:true,includeHidden:true}).evaluate(el=>el.click());
    await note(page).waitFor({state:'detached'});
    await button(page,'Abrir atención de bq6').click();
    await tab(page,'Notas').click();
    const olderMonth = page.locator('.care-note-group summary').first();
    await olderMonth.waitFor();
    if (!await olderMonth.evaluate(el=>el.parentElement.open)) await olderMonth.click();
    await button(page,/^Documentar sesión del /).first().click();
    await field(page).fill(synthetic);
    firstRead.release.resolve();
    assert.ok(await field(page).inputValue() === synthetic,'lectura de otro episodio no sustituye este borrador');
    await closeDiscard(page);
    await button(page,'Volver a Mis pacientes').click();
    await button(page,'Abrir atención de bq5').click();
    await tab(page,'Notas').click();
    const drafts = button(page,/^Continuar sesión del /);
    await drafts.first().click();
    await field(page).waitFor();
    assert.ok((await field(page).inputValue()) !== synthetic,'volver a A carece del borrador de B');
    await button(note(page),'Cerrar').click();
    await note(page).waitFor({state:'detached'});
    await pending().click();
    assert.equal((await field(page).inputValue()).length,0,'otra cita inicia con su propio estado');
    await field(page).fill(synthetic);

    const sessionRead = intercept((p,m)=>m==='GET'&&isDocumentation(p));
    const sessionFault = intercept((p,m)=>m==='GET'&&isDetail(p),{status:503});
    await waitFor(sessionFault.seen.promise,'Faltó el fallo temporal antes del cambio de sesión');
    await expectSuspended(page);
    await button(note(page),'Volver a verificar el acceso').click();
    await waitFor(sessionRead.seen.promise,'Faltó la lectura pendiente del ámbito original');
    const companion = await page.context().newPage();
    await configure(companion);
    await companion.goto('http://frontend.localhost:5173');
    await button(companion,/^Cerrar sesi[oó]n$/i).first().click();
    await note(page).waitFor({state:'detached'});
    sessionRead.release.resolve();
    await page.bringToFront();
    await login(page,'bp4');
    await button(page.getByRole('navigation',{name:'Navegación principal'}),'Mis pacientes').click();
    await button(page,'Abrir atención de bq5').click();
    await tab(page,'Notas').click();
    await pending().click();
    assert.equal((await field(page).inputValue()).length,0,'la nueva sesión no recibe el contenido local anterior');
    await field(page).fill(synthetic);
    cases.push('cambio de episodio, cita y sesión, sin restauración tardía');

    const failedDraft = intercept((path,method)=>method==='POST'&&isDraft(path),{status:503});
    await button(note(page),'Guardar borrador').click();
    const draftAttempt = await waitFor(failedDraft.seen.promise,'Faltó la escritura sin recibo antes de revocar');
    await button(note(page),'Confirmar resultado').waitFor();
    assert.ok((await blockConfirmation(pro,draftAttempt,429)).pending);
    const patient = await actor('bq5',{width:390,height:900});
    await button(patient.page,'Ver atención').click();
    await tab(patient.page,'Documentos').click();
    await patient.page.locator('summary').filter({hasText:/^Gestionar atención/}).click();
    await button(patient.page,'Retirar consentimiento de tratamiento').click();
    const revoked = patient.page.waitForResponse(response => response.request().method()==='POST'
      && new URL(response.url()).pathname.endsWith('/withdraw'));
    await button(patient.page.getByRole('dialog',{name:'Retirar consentimiento de tratamiento'}),'Confirmar').click();
    assert.equal((await revoked).status(),200);
    await page.bringToFront();
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await note(page).waitFor({state:'detached'});
    assert.equal(await tab(page,'Notas').count(),0);
    assert.equal(await page.locator('.care-editor textarea,.care-editor .care-editor__narrative').count(),0);
    cases.push('revocación real retira el editor y su contenido');

    assert.deepEqual(unexpected,[]);
    Object.assign(rateLimitReport,{ segundoReintento:429, mismoReciboCompleto:true, mismoAddendumId:true,
      mismoPayloadEnCadaReintento:true, unaSolaAdendaNueva:true, escriturasAutomaticas:0, rechazo400DuranteReplayConservaIntento:true,
      cambioDeEpisodioDescartaIntento:true, revocacionDescartaIntento:true, eventosInesperados:unexpected.length });
    fs.writeFileSync('/evidence/reconciliacion-429.json',JSON.stringify(rateLimitReport,null,2)+'\n');
    const report = { headAuditado:baseline, casos:cases, eventosInesperados:unexpected.length };
    fs.writeFileSync('/evidence/recuperacion.json',JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify(report));
  } finally {
    await Promise.all(tracked.map(page=>page.unrouteAll({behavior:'ignoreErrors'})));
    await browser.close();
  }
}
main().catch(error=>{ console.error(error.message.replace(/Bearer [^\s]+/g,'Bearer [omitido]')); process.exitCode=1; });
