import { useEffect, useId, useRef, useState } from 'react';
import { ListOrdered, X } from 'lucide-react';
import { AgendaHour } from './AgendaSeries';
import { SensitiveAction } from './CareDisclosure';
import { InlineDatePicker, PatientPicker } from './TemporalPicker';
import { agendaDate, appointmentZoneLabel } from './episodeWorkspaceDates';
import { useAgendaWrites } from './useAgendaWrites';
import { useAgendaWaitlist } from './useAgendaWaitlist';

const stateLabels = {
  eligible: 'Turno disponible',
  unavailable: 'Turno no disponible',
  uncovered: 'Sin cobertura en Agenda',
  preconditions: 'La atención ya no admite este tipo de cita',
  zone_changed: 'La zona del turno cambió',
  elapsed: 'Turno transcurrido',
  invalidated: 'La autorización anterior terminó',
};

const kindLabel = kind => kind === 'first' ? 'Primera consulta' : 'Seguimiento';

function WaitlistEntry({ entry, lastPriority, busy, submit }) {
  const active = entry.status === 'active';
  const change = (operation, extra) => submit(entry.assignmentId, operation, {
    entryId: entry.id, expectedRevision: entry.revision, ...extra,
  });
  return <li className="agenda-waitlist-entry">
    <div>
      <strong>{entry.patientName}</strong>
      <p className="care-muted text-sm">{kindLabel(entry.kind)}{entry.priority && ' · Prioridad ' + entry.priority}</p>
      <p className="agenda-status" data-status={entry.state === 'eligible' ? 'programada' : 'resolucion'}>{stateLabels[entry.state]}</p>
    </div>
    {active && <div className="agenda-waitlist-actions">
      {entry.state === 'eligible' && <SensitiveAction label="Reservar turno"
        description={entry.patientName + ' · ' + kindLabel(entry.kind) + ' · ' + agendaDate(entry.date) + ' a las ' +
          entry.time + ' (' + appointmentZoneLabel(entry.timeZone) + '). Al reservar, la entrada quedará atendida.'}
        primary disabled={busy} onConfirm={() => void change('waitlist-assign')} />}
      {entry.state !== 'elapsed' && <>
        {entry.priority > 1 && <button type="button" className="care-button care-button--quiet" disabled={busy}
          onClick={() => void change('waitlist-priority', { position: 'first' })}>Pasar al inicio</button>}
        {entry.priority < lastPriority && <button type="button" className="care-button care-button--quiet" disabled={busy}
          onClick={() => void change('waitlist-priority', { position: 'last' })}>Pasar al final</button>}
      </>}
      <SensitiveAction label="Retirar" description={'Retirar a ' + entry.patientName + ' de la espera para las ' + entry.time + '.'}
        disabled={busy} onConfirm={() => void change('waitlist-withdraw')} />
    </div>}
  </li>;
}

export default function AgendaWaitlist({ selectedDate, timeZone, options, scope, openInitially, onChange }) {
  const dialog = useRef(null);
  const trigger = useRef(null);
  const initialOpen = useRef(false);
  const title = useId();
  const [open, setOpen] = useState(false);
  const [requestedDay, setRequestedDay] = useState('');
  const date = requestedDay || selectedDate;
  const read = useAgendaWaitlist(date, scope, open);
  const [adding, setAdding] = useState(false);
  const [assignmentId, setAssignmentId] = useState('');
  const [time, setTime] = useState('');
  const [position, setPosition] = useState('first');
  const [message, setMessage] = useState(null);
  const writes = useAgendaWrites();
  const entries = read.data?.entries ?? [];
  const groups = Map.groupBy(entries, entry => entry.startsAt);
  const activeCount = new Set(entries.filter(entry => entry.priority !== null).map(entry => entry.startsAt)).size;
  const selected = options.find(row => row.id === assignmentId);
  const kind = selected?.appointment?.status === 'completed' ? 'follow_up' : 'first';
  const pending = !writes || writes.attempts.some(attempt => attempt.key.startsWith('waitlist/'));
  const busy = pending || read.loading;

  useEffect(() => {
    if (!openInitially || initialOpen.current || !dialog.current) return;
    initialOpen.current = true;
    dialog.current.showModal();
    queueMicrotask(() => setOpen(true));
  }, [openInitially]);

  async function submit(id, operation, payload) {
    if (busy) return;
    setMessage(null);
    try {
      if (!await writes.send('waitlist/' + (payload.entryId ?? id),
        '/admissions/consultations/' + id + '/' + operation, payload)) return;
      setMessage({ text: {
        'waitlist-add': 'Atención añadida a la espera.',
        'waitlist-assign': 'Turno reservado.',
        'waitlist-priority': 'Prioridad actualizada.',
        'waitlist-withdraw': 'Entrada retirada.',
      }[operation] });
      if (operation === 'waitlist-add') {
        setAdding(false);
        setAssignmentId('');
      }
      if (operation === 'waitlist-assign') await onChange?.();
      else await read.reload();
    } catch (failure) {
      if (failure.agendaUncertain) {
        dialog.current?.close();
        return;
      }
      setMessage({ error: true, text: failure.message });
      if ([401, 403, 404, 409].includes(failure.status)) await read.reload();
    }
  }

  return <>
    <button ref={trigger} type="button" className="care-button"
      onClick={() => { dialog.current.showModal(); setOpen(true); }}>
      <ListOrdered size={17} aria-hidden="true" /> Lista de espera
      {Boolean(activeCount) && <span className="agenda-waitlist-count" aria-label={activeCount + ' turnos con espera'}>{activeCount}</span>}
    </button>
    <dialog ref={dialog} aria-labelledby={title} className="care-dialog agenda-operation-dialog space-y-4"
      onClose={event => {
        if (event.target !== event.currentTarget) return;
        setOpen(false);
        setRequestedDay('');
        setAdding(false);
        setMessage(null);
        trigger.current?.focus();
      }}>
      <header className="agenda-dialog-header">
        <ListOrdered size={24} aria-hidden="true" />
        <div><h3 id={title}>Lista de espera</h3><p className="care-muted">Prioriza las atenciones y decide a quién reservar cada turno.</p></div>
        <button type="button" className="care-button care-button--quiet" aria-label="Cerrar"
          onClick={() => dialog.current.close()}><X size={19} aria-hidden="true" /></button>
      </header>
      {open && <>
        <div className="agenda-waitlist-toolbar">
          <InlineDatePicker label="Día de Agenda" value={date} onChange={value => { setRequestedDay(value); setMessage(null); }} />
          {!adding && <button type="button" className="care-button care-button--primary" disabled={!options.length || pending}
            onClick={() => { setAdding(true); setMessage(null); }}>Añadir a la espera</button>}
        </div>
        {adding && <form className="agenda-series-review space-y-3" onSubmit={event => {
          event.preventDefault();
          if (selected && time && date && timeZone) void submit(assignmentId, 'waitlist-add', { date, time, timeZone, position, kind });
        }}>
          <PatientPicker value={assignmentId} options={options.map(row => [row.id, row.patientName])}
            onChange={setAssignmentId} />
          {selected && <p className="care-muted text-sm">{kindLabel(kind)} · {appointmentZoneLabel(timeZone)}</p>}
          <div className="agenda-fields">
            <AgendaHour value={time} onChange={setTime} disabled={busy} />
            <label className="agenda-field">Prioridad
              <select value={position} onChange={event => setPosition(event.target.value)} disabled={busy}>
                <option value="first">Al inicio de la lista</option><option value="last">Al final de la lista</option>
              </select>
            </label>
          </div>
          <div className="agenda-dialog-actions">
            <button type="button" className="care-button" onClick={() => setAdding(false)}>Volver</button>
            <button type="submit" className="care-button care-button--primary" disabled={!selected || !date || !time || busy}>
              Confirmar inscripción
            </button>
          </div>
        </form>}
        {message && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'care-feedback care-feedback--danger' : 'care-muted'}>{message.text}</p>}
        {read.loading && <p role="status" className="care-muted">Consultando turnos…</p>}
        {read.error && <p role="alert" className="care-feedback care-feedback--danger">{read.error}{' '}
          <button type="button" className="care-button" onClick={() => void read.reload()}>Volver a consultar</button></p>}
        {read.incomplete && <p role="status" className="care-muted">Parte de la lista está por confirmar.</p>}
        {read.data && !groups.size && <p className="care-empty">No hay atenciones en espera para este día.</p>}
        {[...groups.entries()].map(([instant, items]) => <section className="agenda-series-review" key={instant}>
          <h4>{items[0].time} <span className="care-muted text-sm">· {appointmentZoneLabel(items[0].timeZone)}</span></h4>
          <ol className="agenda-waitlist-list">
            {items.map(entry => <WaitlistEntry key={entry.id} entry={entry} lastPriority={items.filter(item => item.priority !== null).length}
              submit={submit} busy={busy} />)}
          </ol>
        </section>)}
      </>}
    </dialog>
  </>;
}
