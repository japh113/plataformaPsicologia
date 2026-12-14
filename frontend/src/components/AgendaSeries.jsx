import { useEffect, useId, useRef, useState } from 'react';
import { Repeat2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { InlineDatePicker } from './TemporalPicker';
import { agendaDate, agendaToday, appointmentZoneLabel } from './episodeWorkspaceDates';
import { useAgendaWrites } from './useAgendaWrites';

const conflictCopy = {
  invalidTime: 'Esta hora no existe o se repite en la zona de Agenda.',
  past: 'El turno ya ha comenzado.',
  horizon: 'Fuera de los próximos 12 meses.',
  unavailable: 'Turno no disponible.',
};

export function AgendaHour({ value, onChange, disabled }) {
  return <label className="agenda-field">
    <span>Hora de inicio</span>
    <select value={value} disabled={disabled} onChange={event => onChange(event.target.value)} required>
      <option value="">Seleccionar hora</option>
      {Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, '0') + ':00').map(time =>
        <option key={time} value={time}>{time}</option>)}
    </select>
  </label>;
}

export function SeriesForm({ assignmentId, appointment, initialDate, timeZone, disabled, onSaved, onBack }) {
  const [action, setAction] = useState(appointment ? 'edit' : 'create');
  const [scope, setScope] = useState('one');
  const today = agendaToday(new Date(), timeZone);
  const [date, setDate] = useState(initialDate || today);
  const [time, setTime] = useState(appointment?.time || '');
  const [through, setThrough] = useState('');
  const [weeks, setWeeks] = useState('1');
  const [review, setReview] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const request = useRef(null);
  const reviewHeading = useRef(null);
  const writes = useAgendaWrites();
  const key = 'series/' + assignmentId;
  const pending = !writes || writes.attempts.some(attempt => attempt.key === key);
  const busy = disabled || pending || loading;
  const timeFields = action === 'cancel' ? {} : { date, time, timeZone };
  const proposal = appointment ? { action, appointmentId: appointment.id, scope, ...timeFields }
    : { action, ...timeFields, everyWeeks: Number(weeks), through };
  const source = JSON.stringify([proposal, appointment?.scheduleRevision]);
  const plan = review?.source === source ? review.plan : null;
  const ready = action === 'cancel' || (date && time && (appointment || (Number(weeks) >= 1 && through >= date)));

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => { if (plan) reviewHeading.current?.focus(); }, [plan]);

  function change(update) {
    request.current?.abort();
    setReview(null);
    setError('');
    update();
  }

  async function preview(event) {
    event.preventDefault();
    if (!ready || busy) return;
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setLoading(true);
    setError('');
    setReview(null);
    try {
      const result = await apiRequest('/admissions/consultations/' + assignmentId + '/series-preview', {
        method: 'POST', body: JSON.stringify(proposal), signal: controller.signal,
      });
      if (!controller.signal.aborted) setReview({ source, plan: result.data });
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  async function confirm() {
    if (!plan?.proposalToken || busy) return;
    setError('');
    try {
      if (await writes.send(key, '/admissions/consultations/' + assignmentId + '/series-confirm', {
        ...proposal, proposalToken: plan.proposalToken,
      })) await onSaved?.();
    } catch (failure) {
      if (failure.agendaUncertain) {
        onBack?.();
        return;
      }
      setReview(failure.agendaSeries ? { source, plan: failure.agendaSeries } : null);
      setError(failure.message);
    }
  }

  const actionLabel = action === 'create' ? 'reservar' : action === 'edit' ? 'reprogramar' : 'cancelar';
  return <form className="space-y-4" onSubmit={preview}>
    <fieldset disabled={busy} className="space-y-3">
      {appointment && <div className="agenda-fields">
        <label className="agenda-field">Acción
          <select value={action} onChange={event => change(() => setAction(event.target.value))}>
            <option value="edit">Reprogramar</option><option value="cancel">Cancelar</option>
          </select>
        </label>
        <label className="agenda-field">Citas que deseas cambiar
          <select value={scope} onChange={event => change(() => setScope(event.target.value))}>
            <option value="one">Solo esta cita</option>
            <option value="future">Esta y las siguientes pendientes</option>
          </select>
        </label>
      </div>}
      {!appointment && <div className="agenda-consultation-kind"><strong>Serie de seguimientos</strong><span>60 minutos por cita</span></div>}
      {action !== 'cancel' && <>
        <div className="agenda-fields">
          <InlineDatePicker label={appointment ? 'Nueva fecha' : 'Primera fecha'} value={date}
            onChange={value => change(() => setDate(value))} />
          <AgendaHour value={time} onChange={value => change(() => setTime(value))} />
        </div>
        {!appointment && <div className="agenda-fields">
          <label className="agenda-field">Repetir cada cuántas semanas
            <input type="number" min="1" max="52" step="1" value={weeks} required
              onChange={event => change(() => setWeeks(event.target.value))} />
          </label>
          <InlineDatePicker label="Hasta el día" value={through} onChange={value => change(() => setThrough(value))} />
        </div>}
        <p className="care-muted text-sm">{appointmentZoneLabel(timeZone)}
          {appointment && scope === 'future' && ' · Se conserva la separación entre fechas.'}</p>
      </>}
    </fieldset>
    {error && <p role="alert" className="care-feedback care-feedback--danger">{error}</p>}
    {plan && <section className="agenda-series-review" aria-label="Vista previa de la serie">
      <h4 ref={reviewHeading} tabIndex={-1}>{plan.count} {plan.count === 1 ? 'cita' : 'citas'} para {actionLabel}</h4>
      <p className="care-muted text-sm">{action === 'cancel'
        ? 'Las citas canceladas conservan su lugar en el historial.'
        : 'La disponibilidad se volverá a verificar al confirmar.'}</p>
      {plan.unchanged && <p role="status" className="care-muted text-sm">Elige un horario diferente para cambiar la serie.</p>}
      <ol className="agenda-series-occurrences">
        {plan.occurrences.map(item => <li key={item.appointmentId || item.date}>
          {item.previousDate && action === 'edit' && <span className="care-muted text-sm">
            Antes {agendaDate(item.previousDate)} · {item.previousTime} · {appointmentZoneLabel(item.previousTimeZone)}
          </span>}
          <strong>{agendaDate(item.date)} · {item.time}</strong>
          <span className="care-muted text-sm">{appointmentZoneLabel(item.timeZone)}</span>
          {item.unchanged && <span className="care-muted text-sm">Conserva su horario</span>}
          {item.conflict && <span className="agenda-status" data-status="cancelada">{conflictCopy[item.conflict]}</span>}
        </li>)}
      </ol>
    </section>}
    <div className="agenda-dialog-actions">
      {onBack && <button type="button" className="care-button" onClick={onBack}>Volver</button>}
      <button type="submit" className={'care-button' + (!plan?.proposalToken ? ' care-button--primary' : '')}
        disabled={!ready || busy}>{loading ? 'Verificando…' : 'Revisar citas'}</button>
      {plan?.proposalToken && <button type="button"
        className={'care-button ' + (action === 'cancel' ? 'care-button--danger' : 'care-button--primary')}
        disabled={busy} onClick={() => void confirm()}>
        {pending ? 'Verificando…' : 'Confirmar y ' + actionLabel}
      </button>}
    </div>
  </form>;
}

export function SeriesAppointmentAction({ appointment, assignmentId, disabled, onChange }) {
  const dialog = useRef(null);
  const trigger = useRef(null);
  const title = useId();
  const [open, setOpen] = useState(false);
  return <>
    <button ref={trigger} type="button" className="care-button" disabled={disabled}
      onClick={() => { setOpen(true); dialog.current.showModal(); }}>
      <Repeat2 size={17} aria-hidden="true" /> Gestionar serie
    </button>
    <dialog ref={dialog} className="care-dialog agenda-operation-dialog space-y-4" aria-labelledby={title}
      onClose={() => { setOpen(false); trigger.current?.focus(); }}>
      <header className="agenda-dialog-header"><Repeat2 size={24} aria-hidden="true" /><div>
        <h3 id={title}>Gestionar serie</h3>
        <p className="care-muted">{agendaDate(appointment.date)} · {appointment.time} · {appointmentZoneLabel(appointment.timeZone)}</p>
      </div></header>
      {open && <SeriesForm assignmentId={assignmentId} appointment={appointment} disabled={disabled}
        initialDate={appointment.date} timeZone={appointment.bookingTimeZone}
        onBack={() => dialog.current?.close()}
        onSaved={async () => { dialog.current?.close(); await onChange?.(); }} />}
    </dialog>
  </>;
}
