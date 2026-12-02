import {useEffect, useRef, useState} from 'react';
import {getCurrentUser} from '../api/auth';
import {getAuthToken, storageEndedSession} from '../api/client';
import {careProcessId, submitCareRequest} from '../api/careRequests';
import {control, primary, secondary} from './professional/fields';

const resultLabels = {
  requested: 'Solicitud enviada. El profesional tiene 7 días para responder.',
  existing_request: 'Ya tienes una solicitud en curso. Puedes revisarla o cancelarla en Mi atención.',
  existing_invitation: 'Tienes una invitación de este profesional. Revísala en Mi atención.',
  existing_agreement: 'Ya tienes una vinculación con este profesional. Consulta tu ficha en Mi atención.',
};
const verificationAction = 'rounded font-semibold underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700';

export default function DirectoryCareRequest({profile}) {
  const [viewer, setViewer] = useState(() => getAuthToken() ? undefined : null);
  const [message, setMessage] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const pending = useRef(null);
  const operation = useRef(null);
  const textField = useRef(null);
  const discardDialog = useRef(null);
  const verifyButton = useRef(null);

  useEffect(() => {
    let active = true;
    function end() {
      active = false;
      pending.current?.abort();
      operation.current = null;
      setViewer(null);
      setMessage('');
      setResult(null);
      setError(null);
      setBusy(false);
      setExpanded(false);
    }
    function onStorage(event) {
      if (storageEndedSession(event)) end();
    }
    if (getAuthToken()) getCurrentUser().then(user => {
      if (active) setViewer(user);
    }).catch(() => { if (active) end(); });
    window.addEventListener('psicopanel-session-ended', end);
    window.addEventListener('storage', onStorage);
    return () => {
      active = false;
      pending.current?.abort();
      window.removeEventListener('psicopanel-session-ended', end);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  useEffect(() => { if (expanded) textField.current?.focus(); }, [expanded]);

  const count = [...message].length;
  async function send(event) {
    event.preventDefault();
    if (pending.current || count > 300) return;
    const request = new AbortController();
    pending.current = request;
    operation.current ??= window.crypto.randomUUID();
    setBusy(true);
    setError(null);
    try {
      const response = await submitCareRequest(profile.publicId, {message, operationId: operation.current}, request.signal);
      if (!request.signal.aborted) {
        setResult(response);
        setMessage('');
        setExpanded(false);
      }
    } catch (failure) {
      if (!request.signal.aborted) {
        if (failure.status < 500) operation.current = null;
        setError(failure);
      }
    } finally {
      pending.current = null;
      if (!request.signal.aborted) setBusy(false);
    }
  }

  if (viewer === undefined) return <p role="status" className="text-sm text-slate-700">Comprobando el acceso…</p>;
  if (viewer && viewer.role !== 'patient') return null;
  const directoryLink = '/?profesional=' + profile.publicId;
  const verificationLink = directoryLink + '&atencion=cuenta';
  const direct = result?.id && careProcessId('#' + result.id) &&
    {existing_invitation:'invitacion', existing_agreement:'acuerdo'}[result.status];
  const careLink = direct ? '/?atencion=' + direct + '#' + result.id : '/?atencion=solicitudes';
  return <section className="space-y-4 border-b border-indigo-100 bg-white p-5 sm:px-8 sm:py-6" aria-labelledby="request-action-title">
    <h2 id="request-action-title" className="text-xl font-bold text-slate-950">Solicitar atención</h2>
    {result ? <>
      <p role="status" className="rounded-xl bg-indigo-50 p-3 text-sm font-semibold text-indigo-950">{resultLabels[result.status]}</p>
      <a className={primary} href={careLink}>Ir a Mi atención</a>
    </> : <>
      <p className="max-w-xl text-sm leading-6 text-slate-700">Podrás confirmar tu vinculación si el profesional acepta. Después podrás continuar con la entrevista inicial. La solicitud por sí sola no reserva una cita ni inicia tratamiento.</p>
      {!viewer ? <a className={primary} href={directoryLink}>Iniciar sesión o registrarme</a> : expanded ? <form className="space-y-4" onSubmit={send}>
        <div>
          <label htmlFor="request-message" className="block text-sm font-semibold text-slate-900">Mensaje opcional</label>
          <p id="request-message-help" className="mt-1 text-sm text-slate-700">Solo tú y el profesional podrán leerlo mientras la solicitud esté vigente. Puedes dejarlo vacío.</p>
          <textarea id="request-message" ref={textField} rows={3} className={control + ' max-w-2xl resize-y'}
            value={message} disabled={busy} aria-describedby="request-message-help request-message-length"
            aria-invalid={count > 300} onChange={event => {setMessage(event.target.value); operation.current = null;}}/>
          <p id="request-message-length" className={'mt-1 text-sm ' + (count > 300 ? 'text-rose-900' : 'text-slate-600')}>{count} de 300 caracteres</p>
        </div>
        {error && <div className="space-y-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-950">
          <p role="alert">{error.message}</p>
          {error.status === 403 && (message.trim()
            ? <button type="button" ref={verifyButton} className={verificationAction}
              onClick={() => discardDialog.current.showModal()}>Ir a Mi cuenta y verificar mis datos</button>
            : <a href={verificationLink} className={verificationAction}>Ir a Mi cuenta y verificar mis datos</a>)}
        </div>}
        <div className="flex flex-wrap gap-2">
          <button className={primary} disabled={busy || count > 300}>{busy ? 'Enviando…' : 'Enviar solicitud'}</button>
          <button className={secondary} type="button" disabled={busy} onClick={() => setExpanded(false)}>Volver</button>
        </div>
        <dialog ref={discardDialog} aria-labelledby="verify-discard-title" aria-describedby="verify-discard-help"
          className="w-[min(28rem,calc(100%-2rem))] rounded-2xl p-5 text-slate-950 shadow-xl backdrop:bg-slate-950/55 sm:p-6"
          onClose={() => verifyButton.current?.focus()}>
          <h3 id="verify-discard-title" className="text-lg font-bold">¿Ir a verificar tus datos?</h3>
          <p id="verify-discard-help" className="mt-2 text-sm text-slate-700">
            Si vas a Mi cuenta, se descartará el mensaje que escribiste. Puedes quedarte para conservarlo en este formulario.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" className={primary} autoFocus onClick={() => discardDialog.current.close()}>Seguir editando</button>
            <a className={secondary} href={verificationLink} onClick={() => {
              setMessage('');
              operation.current = null;
            }}>Continuar y descartar mensaje</a>
          </div>
        </dialog>
      </form> : <button className={primary} type="button" onClick={() => setExpanded(true)}>Solicitar atención</button>}
    </>}
  </section>;
}
