import { useState } from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { firstAppointmentStatus } from '../mappers/appointments';
import { EpisodeAppointmentActions } from './EpisodeAppointmentActions';
import { adjacentMonth, agendaDate, agendaMonth, agendaMonthLabel, agendaShortMonth, monthRange } from './episodeWorkspaceDates';
import { useCareRead } from './useCareRead';

const documentationStates = [
  ['pending', 'Por documentar', 'Documentar', 'warn'],
  ['draft', 'Borrador privado', 'Continuar', 'plum'],
  ['finalized', 'Nota finalizada', 'Consultar', 'success'],
  ['original', 'Original privado', 'Consultar', 'plum'],
];
const documentationByState = Object.fromEntries(documentationStates.map(([id, label, action, tone]) => [id, { label, action, tone }]));
const appointmentFilters = [
  ['', 'Todas'], ['pending', 'Pendientes'], ['completed', 'Completadas'], ['cancelled', 'Canceladas'],
];
const appointmentTones = { pending: ' care-badge--warn', completed: ' care-badge--success', cancelled: ' care-badge--danger' };
const kindLabel = appointment => appointment.kind === 'first' ? 'Primera cita' : 'Cita de seguimiento';
const pageCount = (count, notes) => count + (notes ? (count === 1 ? ' sesión' : ' sesiones') : (count === 1 ? ' cita' : ' citas')) + ' en esta página';

function NoteGroups({ appointments, disabled, onOpen }) {
  const groups = new Map();
  for (const appointment of appointments) {
    const month = appointment.date.slice(0, 7);
    if (!groups.has(month)) groups.set(month, []);
    groups.get(month).push(appointment);
  }

  return <div className="care-note-groups">
    {[...groups].map(([month, records]) => <details key={month} className="care-note-group" open>
      <summary>
        <span>{agendaMonthLabel(month)}</span>
        <span className="care-muted">{pageCount(records.length, true)}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <ul>{records.map(appointment => {
        const state = documentationByState[appointment.documentation];
        return <li key={appointment.id} className="care-history-note">
          <time className="care-history-date" dateTime={appointment.date}>
            <span className="sr-only">{agendaDate(appointment.date)}</span>
            <strong aria-hidden="true">{appointment.date.slice(-2)}</strong>
            <span aria-hidden="true">{agendaShortMonth(appointment.date)}</span>
          </time>
          <div>
            <p><strong>{kindLabel(appointment)}</strong><span className="care-muted"> · {appointment.time}</span></p>
            {state && <span className={'care-badge care-badge--' + state.tone}>{state.label}</span>}
          </div>
          {state && <button type="button" className="care-text-action" disabled={disabled}
            aria-label={state.action + ' sesión del ' + agendaDate(appointment.date) + ' a las ' + appointment.time}
            onClick={() => onOpen(appointment)}>{state.action}<ChevronRight size={16} aria-hidden="true" /></button>}
        </li>;
      })}</ul>
    </details>)}
  </div>;
}

function AppointmentRows({ appointments, assignmentId, disabled, onAgendaChange }) {
  // Keep the same reading order on narrow screens and with assistive technology.
  return <div>
    <div className="care-history-column-labels" aria-hidden="true"><span>Fecha</span><span>Tipo de cita</span><span>Estado</span></div>
    <ul className="care-history-appointments" aria-label="Citas del período consultado">
      {appointments.map(appointment => <li key={appointment.id}>
        <time dateTime={appointment.date}>
          <strong>{appointment.date.slice(-2)} {agendaShortMonth(appointment.date)}</strong>
          <span className="care-muted"> {appointment.date.slice(0, 4)}</span>
          <span className="care-muted care-history-time">{appointment.time}</span>
        </time>
        <span>{kindLabel(appointment)}</span>
        <span className="care-history-status"><span className={'care-badge' + (appointmentTones[appointment.status] ?? '')}>
          {firstAppointmentStatus(appointment)}
        </span></span>
        {(appointment.canCancel || appointment.canComplete) && <div className="care-history-actions">
          <EpisodeAppointmentActions appointment={appointment} assignmentId={assignmentId} disabled={disabled} onChange={onAgendaChange} />
        </div>}
      </li>)}
    </ul>
  </div>;
}

export default function EpisodeHistory({ path, assignmentId, notes = false, onOpen, onAgendaChange, revision, disabled, active = true }) {
  const [period, setPeriod] = useState(notes ? 'all' : 'month');
  const [month, setMonth] = useState(() => agendaMonth());
  const [requestedRevision, setRequestedRevision] = useState(revision);
  // Revalidate visited tabs on return while preserving their filters and cursor.
  if (active && requestedRevision !== revision) setRequestedRevision(revision);
  const [status, setStatus] = useState('');
  const [documentation, setDocumentation] = useState('');
  const [from, setFrom] = useState('');
  const [through, setThrough] = useState('');
  const [cursors, setCursors] = useState([]);
  const cursor = cursors.at(-1);
  const view = period === 'upcoming' || period === 'recent' ? period : 'history';
  const range = period === 'month' ? monthRange(month) : period === 'range' ? { from, through } : {};
  const reversed = period === 'range' && from && through && from > through;
  const params = new URLSearchParams({ view, ...cursor });
  if (notes) params.set('status', 'completed');
  else if (view === 'history' && status) params.set('status', status);
  if (notes && documentation) params.set('documentation', documentation);
  if (range?.from) params.set('from', range.from);
  if (range?.through) params.set('through', range.through);
  const read = useCareRead(!range || reversed ? null : path + '/history?' + params, null, requestedRevision);
  const change = (set, value) => { set(value); setCursors([]); };
  if (!active) return null;

  const previousMonth = range && period === 'month' ? adjacentMonth(month, -1) : null;
  const nextMonth = range && period === 'month' ? adjacentMonth(month, 1) : null;
  const appointments = read.data?.appointments;
  return <div className="care-history">
    <div className="care-history__controls">
      <label className="care-history__field">Período
        <select className="care-control" value={period} onChange={event => change(setPeriod, event.target.value)}>
          <option value="all">{notes ? 'Todos los períodos' : 'Historial completo'}</option>
          <option value="month">Mes específico</option>
          <option value="range">Rango de fechas</option>
          {!notes && <><option value="upcoming">Próximas reservas</option><option value="recent">Actividad anterior</option></>}
        </select>
      </label>
      {notes && <label className="care-history__field">Estado documental
        <select className="care-control" value={documentation} onChange={event => change(setDocumentation, event.target.value)}>
          <option value="">Todos los estados</option>
          {documentationStates.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>}
      {period === 'month' && <label className="care-history__field">Mes y año
        <input className="care-control" type="month" min="0001-01" max="9999-12" value={month}
          onChange={event => change(setMonth, event.target.value)} />
      </label>}
      {period === 'range' && <>
        <label className="care-history__field">Desde
          <input className="care-control" type="date" value={from} onChange={event => change(setFrom, event.target.value)} />
        </label>
        <label className="care-history__field">Hasta
          <input className="care-control" type="date" value={through} onChange={event => change(setThrough, event.target.value)} />
        </label>
      </>}
    </div>

    {!notes && period === 'month' && range && <nav className="care-history__month" aria-label="Navegación mensual">
      <button className="care-button" type="button" aria-label="Mes anterior" disabled={!previousMonth}
        onClick={() => change(setMonth, previousMonth)}><ChevronLeft size={18} aria-hidden="true" /></button>
      <div aria-live="polite"><CalendarDays size={17} aria-hidden="true" />{agendaMonthLabel(month)}</div>
      <button className="care-button" type="button" aria-label="Mes siguiente" disabled={!nextMonth}
        onClick={() => change(setMonth, nextMonth)}><ChevronRight size={18} aria-hidden="true" /></button>
    </nav>}
    {!notes && view === 'history' && <div className="care-filter-chips" role="group" aria-label="Estado de cita">
      {appointmentFilters.map(([id, label]) => <button key={id} type="button" className="care-filter-chip"
        aria-pressed={status === id} onClick={() => { if (id !== status) change(setStatus, id); }}>{label}</button>)}
    </div>}

    {!range && <p className="care-feedback">Elige un mes y un año para consultar el período.</p>}
    {reversed && <p role="alert" className="care-feedback care-feedback--danger">La fecha inicial debe ser anterior o igual a la final.</p>}
    {read.loading && <div role="status" className="care-read-status">
      <p className="care-feedback care-loading">{notes ? 'Consultando sesiones…' : 'Consultando citas…'}</p>
      <div className="care-skeleton" aria-hidden="true"><span /><span /><span /></div>
    </div>}
    {read.error && <div className="space-y-2">
      <p role="alert" className="care-feedback care-feedback--danger">{read.error}</p>
      <button type="button" className="care-button" onClick={() => void read.reload()}>Volver a consultar</button>
    </div>}
    {appointments && <>
      <p role="status" className="care-muted text-sm">{pageCount(appointments.length, notes)}</p>
      {appointments.length > 0 ? (notes
        ? <NoteGroups key={params.toString()} appointments={appointments} disabled={disabled} onOpen={onOpen} />
        : <AppointmentRows appointments={appointments} assignmentId={assignmentId} disabled={disabled} onAgendaChange={onAgendaChange} />)
        : <p className="care-empty">{notes ? 'No hay sesiones con estos filtros.' : 'No hay citas para esta consulta.'}</p>}
    </>}
    {(cursors.length > 0 || read.data?.nextCursor) && <nav className="care-history__pages" aria-label={notes ? 'Páginas de notas' : 'Páginas de citas'}>
      <button type="button" className="care-button" disabled={!cursors.length}
        onClick={() => setCursors(cursors.slice(0, -1))}><ChevronLeft size={16} aria-hidden="true" />Anterior</button>
      <span className="text-sm care-muted" aria-live="polite">Página {cursors.length + 1}</span>
      <button type="button" className="care-button" disabled={!read.data?.nextCursor}
        onClick={() => setCursors([...cursors, read.data.nextCursor])}>Siguiente<ChevronRight size={16} aria-hidden="true" /></button>
    </nav>}
  </div>;
}
