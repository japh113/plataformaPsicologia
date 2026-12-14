import { useId, useRef, useState } from 'react';
import { CalendarClock, History } from 'lucide-react';
import { firstAppointmentStatus, hasEpisodeAppointmentActions } from '../mappers/appointments';
import { SensitiveAction } from './CareDisclosure';
import { InlineDatePicker } from './TemporalPicker';
import { SeriesAppointmentAction } from './AgendaSeries';
import AgendaTimeSlots from './AgendaTimeSlots';
import { useAgendaSlotSelection } from './useAgendaSlotSelection';
import { agendaToday, appointmentZoneLabel } from './episodeWorkspaceDates';
import { useCareRead } from './useCareRead';
import { useAgendaWrites } from './useAgendaWrites';

function Reschedule({ appointment, path, submit, disabled, error }) {
  const start = new Date(appointment.startsAt);
  const appointmentDay = Number.isFinite(start.getTime())
    ? agendaToday(start, appointment.bookingTimeZone) : appointment.date;
  const dialog = useRef(null);
  const trigger = useRef(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const fields = useAgendaSlotSelection(open ? path : null, '', appointment.id);
  return <>
    <button ref={trigger} type="button" className="care-button" disabled={disabled}
      onClick={() => { fields.changeDate(appointmentDay); setOpen(true); dialog.current.showModal(); }}>
      <CalendarClock size={16} aria-hidden="true" /> Reprogramar
    </button>
    <dialog ref={dialog} aria-labelledby={id} className="care-dialog agenda-operation-dialog"
      onClose={() => { setOpen(false); fields.changeDate(''); trigger.current?.focus(); }}>
      <form className="space-y-4" onSubmit={async event => {
        event.preventDefault();
        if (!fields.selection || disabled) return;
        if (await submit('reschedule', fields.selection)) dialog.current?.close();
        else fields.reload();
      }}>
        <h3 id={id} className="text-lg font-bold">Reprogramar cita</h3>
        <div className="agenda-consultation-kind"><strong>{appointment.kind === 'follow_up' ? 'Consulta de seguimiento' : 'Primera consulta'}</strong><span>60 minutos</span></div>
        <p>El turno del {appointment.date} a las {appointment.time} ({appointmentZoneLabel(appointment.timeZone)}) se liberará al confirmar el nuevo horario.</p>
        {open && <><InlineDatePicker label="Nueva fecha" value={fields.date} onChange={fields.changeDate} />
          <AgendaTimeSlots selection={fields} empty="No hay otro turno disponible para esta fecha. Elige otro día." /></>}
        {error && <p role="alert" className="care-feedback care-feedback--danger">{error}</p>}
        <div className="agenda-dialog-actions">
          <button type="button" className="care-button" onClick={() => dialog.current.close()}>Volver</button>
          <button type="submit" className="care-button care-button--primary" disabled={disabled || !fields.selection}>Confirmar reprogramación</button>
        </div>
      </form>
    </dialog>
  </>;
}

function AgendaHistory({ path, appointment }) {
  const dialog = useRef(null);
  const trigger = useRef(null);
  const title = useId();
  const [opened, setOpened] = useState(false);
  const read = useCareRead(opened ? path + '/agenda-history?' + new URLSearchParams({ appointmentId: appointment.id }) : null,
    null, appointment.scheduleRevision);
  return <>
    <button ref={trigger} type="button" className="care-button" onClick={() => { setOpened(true); dialog.current.showModal(); }}>
      <History size={16} aria-hidden="true" /> Ver cambios
    </button>
    <dialog ref={dialog} aria-labelledby={title} onClose={() => { setOpened(false); trigger.current?.focus(); }}
      className="care-dialog w-[min(34rem,calc(100%-2rem))] space-y-4 rounded-2xl p-5 shadow-xl backdrop:bg-slate-950/55">
      <h3 id={title} className="text-lg font-bold">Cambios de la cita</h3>
      {read.loading && <p role="status">Consultando cambios…</p>}
      {read.error && <p role="alert">{read.error}</p>}
      <ol className="space-y-3">{read.data?.events.map(event => <li key={event.revision} className="rounded-xl border border-slate-200 p-3">
        <p className="font-semibold">{event.event === 'rescheduled' ? 'Cita reprogramada' : event.event === 'no_show' ? 'Inasistencia registrada' : 'Asistencia corregida'}</p>
        <p className="text-sm">{event.event === 'rescheduled'
          ? event.previousDate + ' · ' + event.previousTime + ' (' + appointmentZoneLabel(event.previousTimeZone) + ') → ' +
            event.date + ' · ' + event.time + ' (' + appointmentZoneLabel(event.timeZone) + ')'
          : firstAppointmentStatus({ status: event.previousStatus }) + ' → ' + firstAppointmentStatus(event)}</p>
        <time dateTime={event.changedAt} className="care-muted text-sm">
          {new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: event.timeZone }).format(new Date(event.changedAt))} · {appointmentZoneLabel(event.timeZone)}
          {event.byYou && ' · Registrado por ti'}
        </time>
      </li>)}</ol>
      <button type="button" className="care-button" onClick={() => dialog.current.close()}>Cerrar</button>
    </dialog>
  </>;
}

function cancellationSchedule(appointment) {
  const zone = appointment.timeZone ? ' (' + appointmentZoneLabel(appointment.timeZone) + ')' : '';
  return appointment.date + ' a las ' + appointment.time + zone;
}

function CancelAppointment({ appointment, submit, disabled }) {
  const [snapshot, setSnapshot] = useState(null);
  const schedule = cancellationSchedule(appointment);
  const changed = snapshot && (snapshot.revision !== appointment.scheduleRevision || snapshot.schedule !== schedule);
  const description = changed
    ? <span role="status">La cita cambió al {schedule}. Vuelve y abre una nueva confirmación para cancelar ese horario.</span>
    : `La cita del ${snapshot?.schedule ?? schedule} quedará en tu historial como cancelada y el horario se liberará.`;
  return <SensitiveAction label="Cancelar cita" description={description}
    disabled={disabled} confirmationDisabled={changed || !snapshot}
    onOpen={() => setSnapshot({ revision: appointment.scheduleRevision, schedule })}
    onClose={() => setSnapshot(null)}
    onConfirm={() => { if (snapshot && !changed) void submit('cancel', { expectedRevision: snapshot.revision }); }} />;
}

export function EpisodeAppointmentActions({ appointment, assignmentId, onChange, disabled }) {
  const writes = useAgendaWrites();
  const [error, setError] = useState('');
  const key = assignmentId + '/' + appointment.id;
  const pending = writes?.attempts.some(attempt => attempt.key === key);
  const path = '/admissions/consultations/' + assignmentId;
  const unready = disabled || pending || !writes;
  async function submit(operation, input = {}) {
    if (unready) return false;
    setError('');
    try {
      const payload = { ...input, appointmentId: appointment.id };
      if (['reschedule', 'no-show', 'correct-attendance'].includes(operation)) payload.expectedRevision = appointment.scheduleRevision;
      const result = await writes.send(key, path + '/' + operation, payload);
      if (!result) return false;
    } catch (failure) {
      if (!failure.agendaCancellation) {
        setError(failure.agendaUncertain ? 'El resultado está por confirmar. Verifica la misma operación desde Agenda.' : failure.message);
      }
      if ([401, 403, 404, 409].includes(failure.status)) void onChange?.();
      return failure.agendaUncertain;
    }
    try {
      await onChange?.();
    } catch {
      setError('La cita se actualizó. Vuelve a consultar la agenda.');
    }
    return true;
  }

  const manageSeries = appointment.recurring && appointment.canReschedule;
  if (!hasEpisodeAppointmentActions(appointment) && !error) return null;
  return <div className="space-y-2">
    <div className="flex flex-wrap gap-2">
      {appointment.canComplete && <button type="button" className="care-button"
        disabled={unready} onClick={() => void submit('complete')}>{appointment.bookingTimeZone ? 'Marcar como completada' : 'Completar cita'}</button>}
      {manageSeries && <SeriesAppointmentAction appointment={appointment} assignmentId={assignmentId} disabled={unready} onChange={onChange} />}
      {appointment.canReschedule && !manageSeries && <Reschedule appointment={appointment} path={path} submit={submit} disabled={unready} error={error} />}
      {appointment.canMarkNoShow && <SensitiveAction label="Registrar inasistencia"
        description="La cita quedará en el historial como inasistencia y no contará como sesión realizada."
        disabled={unready} onConfirm={() => void submit('no-show')} />}
      {appointment.canCorrect && <SensitiveAction label={appointment.status === 'no_show' ? 'Corregir a completada' : 'Corregir a no asistida'}
        description={'La cita quedará como ' + (appointment.status === 'no_show' ? 'completada' : 'inasistencia') + '. Se conservará el cambio en su historial.'}
        disabled={unready} onConfirm={() => void submit('correct-attendance', { status: appointment.status === 'no_show' ? 'completed' : 'no_show' })} />}
      {appointment.canCancel && !manageSeries && <CancelAppointment appointment={appointment} submit={submit} disabled={unready} />}
      {appointment.hasAgendaHistory && <AgendaHistory path={path} appointment={appointment} />}
    </div>
    {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
  </div>;
}
