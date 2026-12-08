import { useEffect, useId, useRef, useState } from 'react';
import { apiRequest } from '../api/client';
import { Check, ClipboardPenLine, FileCheck2, Paperclip } from 'lucide-react';
import { agendaDate } from './episodeWorkspaceDates';

const fields = [
  ['evolution', 'Evolución del paciente'],
  ['interventions', 'Intervenciones realizadas'],
  ['observations', 'Observaciones clínicas'],
  ['plan', 'Plan de continuidad'],
];
const emptyFields = Object.fromEntries(fields.map(([key]) => [key, '']));
const localStamp = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Los_Angeles' });
const primary = 'care-button care-button--primary';
const secondary = 'care-button';
const editorLabel = {
  pending: 'Nueva nota privada',
  draft: 'Borrador privado',
  finalized: 'Original incorporado',
  original: 'Registro anterior',
};

function Narrative({ content }) {
  return <dl className="care-editor__narrative">
    {fields.filter(([key]) => content[key]?.trim()).map(([key, label]) => <div key={key}>
      <dt className="font-semibold">{label}</dt>
      <dd>{content[key]}</dd>
    </div>)}
  </dl>;
}

export default function SessionDocumentation({ path, appointment, onClose, onChange }) {
  const title = useId();
  const dialog = useRef(null);
  const pending = useRef(null);
  const dismissing = useRef(false);
  const [note, setNote] = useState(null);
  const [draft, setDraft] = useState(emptyFields);
  const [addition, setAddition] = useState({ reason: '', content: '' });
  const [confirm, setConfirm] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const keepEditing = useRef(null);
  const closeButton = useRef(null);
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
    dismissing.current = false;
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
    return () => { dismissing.current = false; pending.current?.abort(); element.close(); };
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
  const close = () => {
    const element = dialog.current;
    if (!element.open) return;
    pending.current?.abort();
    dismissing.current = true;
    element.close();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onClose();
      return;
    }
    // Remove the closed dialog after the supported CSS exit, without delaying
    // cancellation, focus restoration, or removal on loss of authorization.
    const exit = element.getAnimations().filter(animation => animation.effect.target === element);
    void Promise.allSettled(exit.map(animation => animation.finished)).then(() => {
      if (dismissing.current) onClose();
    });
  };

  useEffect(() => {
    if (confirmDiscard) keepEditing.current?.focus();
  }, [confirmDiscard]);

  const requestClose = () => {
    if (confirmDiscard) {
      setConfirmDiscard(false);
      closeButton.current?.focus();
    } else if (changed || addition.reason || addition.content || uncertain) {
      setConfirmDiscard(true);
    } else {
      close();
    }
  };
  return <dialog ref={dialog} onCancel={event => { event.preventDefault(); requestClose(); }}
    aria-labelledby={title} className="care-dialog care-editor">
    <header className="care-editor__header">
      <div className="flex min-w-0 items-start gap-3">
        <span className="care-panel-icon"><ClipboardPenLine size={17} aria-hidden="true" /></span>
        <div className="min-w-0 space-y-1.5">
          <h3 id={title}>Documentación de la sesión</h3>
          <p className="text-sm care-muted">{agendaDate(appointment.date)} · {appointment.time} · Hora de Los Ángeles</p>
          {note && <span className={'care-badge' + (note.state === 'finalized' ? ' care-badge--success' : '')}>{editorLabel[note.state]}</span>}
        </div>
      </div>
      <button ref={closeButton} type="button" className={secondary + ' care-button--quiet'} onClick={requestClose}>Cerrar</button>
    </header>
    <div className="care-editor__body">
      {confirmDiscard && <section className="care-feedback care-feedback--warn space-y-3"
        aria-labelledby={title + '-discard'}>
        <h4 id={title + '-discard'} className="font-bold">¿Cerrar la documentación?</h4>
        <p>{uncertain ? 'Queda una operación pendiente de confirmar.' : 'Se perderán las modificaciones que no se hayan guardado.'}</p>
        <div className="flex flex-wrap gap-2">
          <button ref={keepEditing} type="button" className={secondary} onClick={requestClose}>Seguir en la documentación</button>
          <button type="button" className={secondary + ' care-button--danger'} onClick={close}>Cerrar de todos modos</button>
        </div>
      </section>}
      {message && <p role="status" className="care-feedback care-feedback--success flex items-center gap-2"><Check size={17} aria-hidden="true" /> {message}</p>}
      {error && <p role="alert" className="care-feedback care-feedback--danger">{error}</p>}
      {busy && <p role="status" className="care-feedback care-loading">{note ? 'Procesando…' : 'Consultando documentación…'}</p>}
      {!busy && !note && !denied && <button type="button" className={secondary} onClick={() => void load()}>Consultar de nuevo</button>}
      {uncertain && <>
        <p>El resultado está por confirmar. Puedes consultar el resultado con la misma operación.</p>
        <button className={primary} disabled={busy} onClick={() => void write(uncertain.operation, null, uncertain.payload)}>Confirmar resultado</button>
      </>}
      {conflict && <section className="space-y-3 care-feedback care-feedback--warn">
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
      {note?.state === 'original' && <section className="care-card care-editor__narrative">
        <h4 className="care-panel-heading"><FileCheck2 size={19} aria-hidden="true" /> Original privado anterior</h4>
        <p className="text-sm text-slate-600">Registro de la primera consulta · <time dateTime={note.recordedAt}>{localStamp.format(new Date(note.recordedAt))}</time></p>
        <p className="whitespace-pre-wrap break-words">{note.content}</p>
      </section>}
      {editable && !confirm && <>
        <fieldset disabled={locked} className="care-editor__form">
          <legend className="sr-only">{note.state === 'draft' ? 'Borrador privado' : 'Nueva nota privada'}</legend>
          {fields.map(([key, label]) => <label className="care-editor__field" key={key}>{label}
            <textarea className="care-control" maxLength={4000} value={draft[key]}
              onChange={event => setDraft(previous => ({ ...previous, [key]: event.target.value }))} />
          </label>)}
        </fieldset>
        {changed && <p role="status" className="care-feedback care-feedback--warn">Cambios sin guardar.</p>}
        <div className="care-editor__actions">
          <button className={primary} disabled={locked || (note.state === 'draft' && !changed)}
            onClick={() => void write('save-session-draft', { fields: draft })}>Guardar borrador</button>
          {note.state === 'draft' && <button className={secondary} disabled={locked || changed || !Object.values(draft).some(value => value.trim())}
            onClick={() => setConfirm(true)}>Revisar y finalizar</button>}
        </div>
      </>}
      {editable && confirm && <section className="care-card space-y-4">
        <h4 className="font-bold">Revisa el contenido que se incorporará</h4>
        <Narrative content={draft} />
        <p>Al finalizar, esta revisión quedará incorporada. Las correcciones posteriores se registrarán mediante adendas.</p>
        <div className="care-editor__actions">
          <button className={primary} disabled={locked} onClick={() => void write('finalize-session-note', { fields: draft })}>Finalizar esta revisión</button>
          <button className={secondary} disabled={busy || Boolean(uncertain)} onClick={() => setConfirm(false)}>Volver al borrador</button>
        </div>
      </section>}
      {note?.state === 'finalized' && <>
        <section className="care-card space-y-3">
          <h4 className="care-panel-heading"><FileCheck2 size={19} aria-hidden="true" /> Nota finalizada</h4>
          <p className="text-sm text-slate-600">Incorporada el <time dateTime={note.finalizedAt}>{localStamp.format(new Date(note.finalizedAt))}</time> · Hora de Los Ángeles</p>
          <Narrative content={note.fields} />
        </section>
        {note.addenda.length > 0 && <section className="space-y-3">
          <h4 className="care-panel-heading"><Paperclip size={18} aria-hidden="true" /> Adendas</h4>
          {note.addenda.map(addendum => <article className="care-card care-editor__addendum space-y-1" key={addendum.id}>
            <h5 className="break-words font-semibold">{addendum.reason}</h5>
            <time className="text-sm text-slate-600" dateTime={addendum.recordedAt}>{localStamp.format(new Date(addendum.recordedAt))}</time>
            <p className="whitespace-pre-wrap break-words">{addendum.content}</p>
          </article>)}
        </section>}
        <form className="care-card" onSubmit={event => { event.preventDefault(); void write('add-session-addendum', addition); }}>
          <fieldset disabled={locked} className="space-y-3">
            <legend className="font-semibold">Añadir una adenda privada</legend>
            <label className="care-editor__field">Motivo
              <input className="care-control font-normal" required maxLength={400} value={addition.reason}
                onChange={event => setAddition(previous => ({ ...previous, reason: event.target.value }))} />
            </label>
            <label className="care-editor__field">Corrección o ampliación
              <textarea className="care-control" required maxLength={4000} value={addition.content}
                onChange={event => setAddition(previous => ({ ...previous, content: event.target.value }))} />
            </label>
            <button className={primary} disabled={!addition.reason.trim() || !addition.content.trim()}>Incorporar adenda</button>
          </fieldset>
        </form>
      </>}
    </div>
  </dialog>;
}
