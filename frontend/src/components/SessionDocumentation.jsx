import { useEffect, useId, useRef, useState } from 'react';
import { apiRequest } from '../api/client';
import { primaryButton as primary, secondaryButton as secondary } from './CareInterview';

const fields = [
  ['evolution', 'Evolución del paciente'],
  ['interventions', 'Intervenciones realizadas'],
  ['observations', 'Observaciones clínicas'],
  ['plan', 'Plan de continuidad'],
];
const emptyFields = Object.fromEntries(fields.map(([key]) => [key, '']));
const localStamp = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Los_Angeles' });
const textarea = 'mt-1 block min-h-24 w-full rounded-lg border border-slate-300 p-2 font-normal';

function Narrative({ content }) {
  return <dl className="grid gap-4">
    {fields.filter(([key]) => content[key]?.trim()).map(([key, label]) => <div key={key}>
      <dt className="font-semibold">{label}</dt>
      <dd className="whitespace-pre-wrap break-words">{content[key]}</dd>
    </div>)}
  </dl>;
}

export default function SessionDocumentation({ path, appointment, onClose, onChange }) {
  const title = useId();
  const dialog = useRef(null);
  const pending = useRef(null);
  const [note, setNote] = useState(null);
  const [draft, setDraft] = useState(emptyFields);
  const [addition, setAddition] = useState({ reason: '', content: '' });
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [compared, setCompared] = useState(false);
  const [uncertain, setUncertain] = useState(null);
  const [denied, setDenied] = useState(false);
  const readPath = path + '/documentation?' + new URLSearchParams({ appointmentId: appointment.id });

  const begin = () => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    return controller.signal;
  };

  const report = (failure, signal) => {
    if (signal.aborted) return;
    if ([401, 403, 404].includes(failure.status)) {
      setDenied(true);
      setNote(null);
      setDraft(emptyFields);
      setAddition({ reason: '', content: '' });
      setUncertain(null);
      setConfirm(false);
    }
    setError(failure.message);
  };

  const load = async (retain = false) => {
    const signal = begin();
    setBusy(true);
    setError('');
    try {
      const { data } = await apiRequest(readPath, { signal });
      if (signal.aborted) return;
      setNote(data);
      if (!retain) setDraft(data.fields ?? emptyFields);
      if (retain) setCompared(true);
    } catch (failure) {
      report(failure, signal);
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  };
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    queueMicrotask(() => {
      if (signal.aborted) return;
      apiRequest(readPath, { signal }).then(({ data }) => {
        if (signal.aborted) return;
        setNote(data);
        setDraft(data.fields ?? emptyFields);
      }).catch(failure => report(failure, signal)).finally(() => { if (!signal.aborted) setBusy(false); });
    });
    return () => { pending.current?.abort(); element.close(); };
  }, [readPath]);

  const write = async (operation, data, retry = null) => {
    if (busy || denied) return;
    const payload = retry ?? { ...data, appointmentId: appointment.id, expectedRevision: note.revision,
      operationId: crypto.randomUUID(), confirmed: true };
    const signal = begin();
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const { data: receipt } = await apiRequest(path + '/' + operation, {
        signal, method: 'POST', body: JSON.stringify(payload),
      });
      if (signal.aborted) return;
      setUncertain(null);
      setConfirm(false);
      setConflict(false);
      if (operation === 'save-session-draft') {
        setNote(previous => ({ ...previous, fields: payload.fields, state: 'draft', revision: receipt.revision, savedAt: receipt.savedAt }));
        setMessage('Borrador guardado.');
      } else {
        if (operation === 'add-session-addendum') setAddition({ reason: '', content: '' });
        setMessage(operation === 'finalize-session-note' ? 'Nota finalizada.' : 'Adenda incorporada.');
        setNote(null);
        await load();
      }
      void onChange(operation);
    } catch (failure) {
      if (signal.aborted) return;
      if (failure.status === 409) {
        setUncertain(null);
        setConfirm(false);
        setConflict(true);
        setCompared(false);
      } else if (!failure.status || failure.status >= 500) {
        setUncertain({ operation, payload });
      } else {
        setUncertain(null);
      }
      report(failure, signal);
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  };
  const editable = ['pending', 'draft'].includes(note?.state);
  const changed = fields.some(([key]) => draft[key] !== (note?.fields?.[key] ?? ''));
  const locked = busy || Boolean(uncertain) || conflict;

  return <dialog ref={dialog} onCancel={event => { event.preventDefault(); onClose(); }}
    aria-labelledby={title} className="max-h-[92dvh] w-[min(44rem,calc(100%-1rem))] overflow-auto rounded-2xl p-0 text-slate-900 shadow-xl backdrop:bg-slate-900/60">
    <header className="sticky top-0 flex flex-wrap items-center justify-between gap-3 border-b bg-white px-5 py-4">
      <div><h3 id={title} className="text-lg font-bold">Documentación de la sesión</h3>
        <p className="text-sm text-slate-600">{appointment.date} · {appointment.time} · Hora de Los Ángeles</p></div>
      <button type="button" className={secondary} onClick={onClose}>Cerrar</button>
    </header>
    <div className="space-y-4 px-5 py-4">
      {message && <p role="status" className="text-teal-800">{message}</p>}
      {error && <p role="alert" className="text-rose-800">{error}</p>}
      {busy && <p role="status">{note ? 'Procesando…' : 'Consultando documentación…'}</p>}
      {!busy && !note && !denied && <button type="button" className={secondary} onClick={() => void load()}>Consultar de nuevo</button>}
      {uncertain && <>
        <p>El resultado está por confirmar. Puedes consultar el resultado con la misma operación.</p>
        <button className={primary} disabled={busy} onClick={() => void write(uncertain.operation, null, uncertain.payload)}>Confirmar resultado</button>
      </>}
      {conflict && <section className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
        <h4 className="font-bold">La sesión se actualizó en otro lugar</h4>
        {!compared && <button className={secondary} disabled={busy} onClick={() => void load(true)}>Consultar versión vigente</button>}
        {compared && note?.fields && <><p>Versión guardada · revisión {note.revision}</p><Narrative content={note.fields} /></>}
        {compared && changed && <><p>Tus cambios en esta ventana</p><Narrative content={draft} /></>}
        {compared && <>
          <button className={secondary} type="button" onClick={() => {
            setDraft(note?.fields ?? emptyFields); setConflict(false); setError('');
          }}>Usar versión vigente</button>
          {editable && changed && <button className={secondary} type="button" onClick={() => {
            setConflict(false); setError('');
          }}>Revisar mis cambios</button>}
        </>}
      </section>}
      {note?.state === 'original' && <section className="space-y-3">
        <h4 className="font-bold">Original privado anterior</h4>
        <p className="text-sm text-slate-600">Registro de la primera consulta · <time dateTime={note.recordedAt}>{localStamp.format(new Date(note.recordedAt))}</time></p>
        <p className="whitespace-pre-wrap break-words">{note.content}</p>
      </section>}
      {editable && !confirm && <>
        <fieldset disabled={locked} className="space-y-3">
          <legend className="mb-2 font-semibold">{note.state === 'draft' ? 'Borrador privado' : 'Nueva nota privada'}</legend>
          {fields.map(([key, label]) => <label className="block text-sm font-semibold" key={key}>{label}
            <textarea className={textarea} maxLength={4000} value={draft[key]}
              onChange={event => setDraft(previous => ({ ...previous, [key]: event.target.value }))} />
          </label>)}
        </fieldset>
        {changed && <p role="status" className="text-sm text-slate-600">Cambios sin guardar.</p>}
        <div className="flex flex-wrap gap-2">
          <button className={primary} disabled={locked || (note.state === 'draft' && !changed)}
            onClick={() => void write('save-session-draft', { fields: draft })}>Guardar borrador</button>
          {note.state === 'draft' && <button className={secondary} disabled={locked || changed || !Object.values(draft).some(value => value.trim())}
            onClick={() => setConfirm(true)}>Revisar y finalizar</button>}
        </div>
      </>}
      {editable && confirm && <section className="space-y-4">
        <h4 className="font-bold">Revisa el contenido que se incorporará</h4>
        <Narrative content={draft} />
        <p>Al finalizar, esta revisión quedará incorporada. Las correcciones posteriores se registrarán mediante adendas.</p>
        <div className="flex flex-wrap gap-2">
          <button className={primary} disabled={locked} onClick={() => void write('finalize-session-note', { fields: draft })}>Finalizar esta revisión</button>
          <button className={secondary} disabled={busy || Boolean(uncertain)} onClick={() => setConfirm(false)}>Volver al borrador</button>
        </div>
      </section>}
      {note?.state === 'finalized' && <>
        <section className="space-y-3">
          <h4 className="font-bold">Nota finalizada</h4>
          <p className="text-sm text-slate-600">Incorporada el <time dateTime={note.finalizedAt}>{localStamp.format(new Date(note.finalizedAt))}</time> · Hora de Los Ángeles</p>
          <Narrative content={note.fields} />
        </section>
        {note.addenda.length > 0 && <section className="space-y-3">
          <h4 className="font-bold">Adendas</h4>
          {note.addenda.map(addendum => <article className="space-y-1 rounded-lg border border-slate-200 p-3" key={addendum.id}>
            <h5 className="break-words font-semibold">{addendum.reason}</h5>
            <time className="text-sm text-slate-600" dateTime={addendum.recordedAt}>{localStamp.format(new Date(addendum.recordedAt))}</time>
            <p className="whitespace-pre-wrap break-words">{addendum.content}</p>
          </article>)}
        </section>}
        <form onSubmit={event => { event.preventDefault(); void write('add-session-addendum', addition); }}>
          <fieldset disabled={locked} className="space-y-3">
            <legend className="font-semibold">Añadir una adenda privada</legend>
            <label className="block text-sm font-semibold">Motivo
              <input className="mt-1 block w-full rounded-lg border border-slate-300 p-2 font-normal" required maxLength={400} value={addition.reason}
                onChange={event => setAddition(previous => ({ ...previous, reason: event.target.value }))} />
            </label>
            <label className="block text-sm font-semibold">Corrección o ampliación
              <textarea className={textarea} required maxLength={4000} value={addition.content}
                onChange={event => setAddition(previous => ({ ...previous, content: event.target.value }))} />
            </label>
            <button className={primary} disabled={!addition.reason.trim() || !addition.content.trim()}>Incorporar adenda</button>
          </fieldset>
        </form>
      </>}
    </div>
  </dialog>;
}
