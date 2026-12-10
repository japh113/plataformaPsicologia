import { useEffect, useEffectEvent, useRef, useState } from 'react';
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
const noteFilters = [
  ['', 'Todas'], ['pending', 'Por documentar'], ['draft', 'Borradores'], ['finalized', 'Finalizadas'], ['original', 'Originales privados'],
];
const appointmentFilters = [
  ['', 'Todas'], ['pending', 'Pendientes'], ['completed', 'Completadas'], ['cancelled', 'Canceladas'],
];
const appointmentTones = { pending: ' care-badge--warn', completed: ' care-badge--success', cancelled: ' care-badge--danger' };
const kindLabel = appointment => appointment.kind === 'first' ? 'Primera cita' : 'Cita de seguimiento';
const pageCount = (count, notes) => count + (notes ? (count === 1 ? ' sesión' : ' sesiones') : (count === 1 ? ' cita' : ' citas')) + ' en esta página';

function NoteGroups({ appointments, disabled, onOpen, isOpen, onToggle }) {
  const groups = new Map();
  for (const appointment of appointments) {
    const month = appointment.date.slice(0, 7);
    if (!groups.has(month)) groups.set(month, []);
    groups.get(month).push(appointment);
  }

  return <div className="care-note-groups">
    {[...groups].map(([month, records]) => <details key={month} className="care-note-group" open={isOpen(month)}>
      <summary onClick={event => { event.preventDefault(); onToggle(month); }}>
        <span className="care-note-group__month"><CalendarDays size={15} aria-hidden="true" />{agendaMonthLabel(month)}</span>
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
  return <div className="care-appointments-history">
    <table className="care-appointments-table" role="table" aria-label="Citas del período consultado">
      <colgroup><col /><col /><col /><col /></colgroup>
      <thead role="rowgroup">
        <tr role="row">
          <th role="columnheader" scope="col">Fecha y hora</th>
          <th role="columnheader" scope="col">Tipo de cita</th>
          <th role="columnheader" scope="col">Estado</th>
          <th role="columnheader" scope="col">Acciones</th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {appointments.map(appointment => {
          const actionable = appointment.canCancel || appointment.canComplete;
          return <tr role="row" key={appointment.id}>
            <td role="cell">
              <time dateTime={appointment.date}>
                <strong>{appointment.date.slice(-2)} {agendaShortMonth(appointment.date)} {appointment.date.slice(0, 4)}</strong>
                <span className="care-muted care-history-time">{appointment.time}</span>
              </time>
            </td>
            <td role="cell">{kindLabel(appointment)}</td>
            <td role="cell" className="care-appointments-table__status">
              <span className={'care-badge' + (appointmentTones[appointment.status] ?? '')}>{firstAppointmentStatus(appointment)}</span>
            </td>
            <td role="cell" className="care-appointments-table__actions" data-actionable={Boolean(actionable)}>
              {actionable ? <EpisodeAppointmentActions appointment={appointment} assignmentId={assignmentId}
                disabled={disabled} onChange={onAgendaChange} />
                : <><span aria-hidden="true">—</span><span className="sr-only">Sin acciones disponibles</span></>}
            </td>
          </tr>;
        })}
      </tbody>
    </table>
  </div>;
}

export default function EpisodeHistory({ path, assignmentId, notes = false, onOpen, onAgendaChange, revision, disabled, active = true }) {
  const [period, setPeriod] = useState(notes ? 'all' : 'month');
  const [month, setMonth] = useState(() => agendaMonth());
  const [expanded, setExpanded] = useState({});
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
  const historyPath = !range || reversed ? null : path + '/history?' + params;
  const read = useCareRead(historyPath, null, assignmentId);
  const lastRead = useRef(null);
  const revalidate = useEffectEvent(() => {
    const previous = lastRead.current;
    lastRead.current = { historyPath, revision };
    // A changed query already starts an isolated read. A revision of the same
    // query revalidates the current page in place, without remounting its rows.
    if (previous?.historyPath === historyPath && previous.revision !== revision) void read.reload(true);
  });
  useEffect(() => {
    if (active) revalidate();
  }, [active, historyPath, revision]);

  const change = (set, value) => { set(value); setCursors([]); };
  const changePeriod = (set, value) => {
    change(set, value);
    if (notes) setExpanded({});
  };
  if (!active) return null;

  const todayMonth = agendaMonth();
  const isOpen = key => expanded[key] ?? (period === 'month' ? key === month
    : period === 'range' && (from || through) ? true : key === todayMonth);
  const previousMonth = range && period === 'month' ? adjacentMonth(month, -1) : null;
  const nextMonth = range && period === 'month' ? adjacentMonth(month, 1) : null;
  const appointments = read.data?.appointments;
  return <div className="care-history">
    <div className="care-history__controls">
      <label className={'care-history__field' + (notes ? ' care-note-period' : '')}>
        <span className={notes ? 'sr-only' : undefined}>Período</span>
        <span className={notes ? 'care-note-period__control' : undefined}>
          {notes && <CalendarDays size={18} aria-hidden="true" />}
          <select className="care-control" value={period} onChange={event => changePeriod(setPeriod, event.target.value)}>
            <option value="all">{notes ? 'Todos los períodos' : 'Historial completo'}</option>
            <option value="month">Mes específico</option>
            <option value="range">Rango de fechas</option>
            {!notes && <><option value="upcoming">Próximas reservas</option><option value="recent">Actividad anterior</option></>}
          </select>
          {notes && <ChevronDown size={16} aria-hidden="true" />}
        </span>
      </label>
      {period === 'month' && <label className="care-history__field">Mes y año
        <input className="care-control" type="month" min="0001-01" max="9999-12" value={month}
          onChange={event => changePeriod(setMonth, event.target.value)} />
      </label>}
      {period === 'range' && <>
        <label className="care-history__field">Desde
          <input className="care-control" type="date" value={from} onChange={event => changePeriod(setFrom, event.target.value)} />
        </label>
        <label className="care-history__field">Hasta
          <input className="care-control" type="date" value={through} onChange={event => changePeriod(setThrough, event.target.value)} />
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
    {(notes || view === 'history') && <div className="care-filter-chips" role="group"
      aria-label={notes ? 'Estado documental' : 'Estado de cita'}>
      {(notes ? noteFilters : appointmentFilters).map(([id, label]) => {
        const current = notes ? documentation : status;
        return <button key={id} type="button" className="care-filter-chip"
          aria-pressed={current === id} onClick={() => { if (id !== current) change(notes ? setDocumentation : setStatus, id); }}>{label}</button>;
      })}
    </div>}

    {!range && <p className="care-feedback">Elige un mes y un año para consultar el período.</p>}
    {reversed && <p role="alert" className="care-feedback care-feedback--danger">La fecha inicial debe ser anterior o igual a la final.</p>}
    {!read.data && read.loading && <div role="status" className="care-read-status">
      <p className="care-feedback care-loading">{notes ? 'Consultando sesiones…' : 'Consultando citas…'}</p>
      <div className="care-skeleton" aria-hidden="true"><span /><span /><span /></div>
    </div>}
    {read.error && <div className="space-y-2">
      <p role="alert" className="care-feedback care-feedback--danger">{read.error}</p>
      <button type="button" className="care-button" onClick={() => void read.reload()}>Volver a consultar</button>
    </div>}
    {appointments && <>
      <p role="status" className="care-muted text-sm">{pageCount(appointments.length, notes)}</p>
      {notes && period === 'all' && !cursor && appointments.length > 0
        && !appointments.some(appointment => appointment.date.startsWith(todayMonth)) &&
        <p className="care-muted text-sm">No hay sesiones de este mes con los filtros aplicados.</p>}
      {appointments.length > 0 ? (notes
        ? <NoteGroups appointments={appointments} disabled={disabled} onOpen={onOpen} isOpen={isOpen}
          onToggle={key => setExpanded(previous => ({ ...previous, [key]: !isOpen(key) }))} />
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
