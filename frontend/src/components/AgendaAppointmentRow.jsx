import { CalendarClock, History, MoreHorizontal, Repeat2 } from 'lucide-react';
import { EpisodeAppointmentActions } from './EpisodeAppointmentActions';
import { agendaShortDate, appointmentZoneLabel, appointmentLocalTime } from './episodeWorkspaceDates';
import { agendaStatus } from '../utils/agendaIndicators';
import { hasEpisodeAppointmentActions } from '../mappers/appointments';

export default function AgendaAppointmentRow({ appointment, professional, onOpen, onChange, disabled }) {
  const slot = appointment.episodeAppointment;
  const name = (professional ? appointment.patientName : appointment.professionalName) || 'Nombre no disponible';
  const initials = (professional ? appointment.patientName : appointment.professionalName)
    ?.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toLocaleUpperCase('es-MX') || '·';
  const status = agendaStatus(appointment);
  const state = { resolucion: 'Por resolver', transcurrida: 'Pendiente de asistencia', programada: 'Programada' }[status] || appointment.statusLabel;
  const local = !professional && slot && appointmentLocalTime(slot);
  const attendanceProtected = professional && slot?.canCorrect === false &&
    ['completed', 'no_show'].includes(slot.status) && Date.parse(slot.startsAt) + 3_600_000 <= new Date().getTime();
  return <article id={'agenda-cita-' + appointment.id} className="agenda-appointment-row" tabIndex={-1}>
    <div className="agenda-appointment-person">
      <span className="agenda-avatar" aria-hidden="true">{initials}</span>
      <div><h4>{name}</h4><p className="care-muted text-sm">{appointment.title || 'Primera cita'}</p></div>
    </div>
    <div className="agenda-appointment-time">
      <p><CalendarClock size={15} aria-hidden="true" /> {agendaShortDate(appointment.fecha)} · {appointment.hora24}</p>
      <p className="care-muted text-xs">60 min{slot?.timeZone && ' · ' + appointmentZoneLabel(slot.timeZone)}</p>
      {local && <p className="care-muted text-xs">{local}</p>}
    </div>
    <div className="agenda-appointment-state">
      <span className="agenda-status" data-status={status}>{state}</span>
      {slot?.recurring && <p className="care-muted text-xs flex items-center gap-1"><Repeat2 size={14} aria-hidden="true" /> En serie</p>}
      {slot?.hasAgendaHistory && <p className="care-muted text-xs flex items-center gap-1"><History size={14} aria-hidden="true" /> Tiene cambios</p>}
      {attendanceProtected && <p className="care-muted text-xs">Asistencia protegida por el historial de la atención.</p>}
    </div>
    <div className="agenda-appointment-actions">
      {appointment.agreementId && onOpen
        ? <button type="button" className="care-button care-button--quiet" onClick={onOpen}>Ver ficha</button>
        : !appointment.historicalOnly && <span className="care-muted text-xs">Ficha por confirmar</span>}
      {slot && hasEpisodeAppointmentActions(slot) && <details className="agenda-appointment-menu" onKeyDown={event => {
        if (event.key !== 'Escape' || event.target.closest('dialog[open]')) return;
        event.currentTarget.open = false;
        event.currentTarget.querySelector('summary')?.focus();
      }}>
        <summary className="care-button" aria-label={'Acciones de cita de ' + name}><MoreHorizontal size={17} aria-hidden="true" /></summary>
        <div className="agenda-appointment-menu__panel">
          <EpisodeAppointmentActions appointment={slot} assignmentId={appointment.assignmentId}
            onChange={onChange} disabled={disabled} />
        </div>
      </details>}
    </div>
  </article>;
}
