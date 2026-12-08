import { useId, useState } from 'react';
import { ArrowRight, CalendarClock, ClipboardList, FileText, History } from 'lucide-react';
import CareSectionNav, { CareView } from './CareSectionNav';
import { firstAppointmentStatus } from '../mappers/appointments';
import { EpisodeAppointmentActions } from './EpisodeAppointmentActions';
import { CareDisclosure } from './CareDisclosure';
import AppointmentWorkspaceSummary from './AppointmentWorkspaceSummary';
import SessionDocumentation from './SessionDocumentation';
import { useCareRead } from './useCareRead';
import { agendaDate } from './episodeWorkspaceDates';

const documentationLabel = {
  pending: 'Por documentar',
  draft: 'Borrador privado',
  finalized: 'Nota finalizada',
  original: 'Original privado',
};
const secondary = 'care-button';
const tones = { completed: ' care-badge--success', cancelled: ' care-badge--danger' };

function PanelHeading({ icon, children }) {
  const Icon = icon;
  return <h3 className="care-panel-heading"><span className="care-panel-icon"><Icon size={22} strokeWidth={1.8} aria-hidden="true" /></span>{children}</h3>;
}

function Sessions({ appointments, assignmentId, disabled, onAgendaChange, onOpen, timeline, notes = false }) {
  return <ul className={'care-appointment-list' + (timeline ? ' care-appointment-list--timeline' : '')}>
    {appointments.map(appointment => <li key={appointment.id}>
      <div className="min-w-0">
        <p className="care-appointment-date">{agendaDate(appointment.date)} · {appointment.time}</p>
        <p className="mt-1 text-sm care-muted">{appointment.kind === 'first' ? 'Primera cita' : 'Cita de seguimiento'}<span aria-hidden="true"> · </span>
          <span className={'care-badge' + (tones[appointment.status] ?? '')}>{firstAppointmentStatus(appointment)}</span></p>
        {notes && appointment.documentation && <p className={'mt-2 care-badge' + (appointment.documentation === 'pending' ? ' care-badge--warn' : '')}>
          <FileText size={13} aria-hidden="true" /> {documentationLabel[appointment.documentation]}</p>}
      </div>
      <div className="care-row-actions">
        {appointment.documentation && onOpen && <button type="button" className={secondary} disabled={disabled}
          onClick={() => onOpen(appointment)}>{appointment.documentation === 'pending' ? 'Documentar sesión' : 'Ver documentación'}</button>}
        {!notes && <EpisodeAppointmentActions appointment={appointment} assignmentId={assignmentId} disabled={disabled} onChange={onAgendaChange} />}
      </div>
    </li>)}
  </ul>;
}

function EpisodeHistory({ path, assignmentId, notes = false, onOpen, onAgendaChange, revision, disabled, active = true }) {
  const [view, setView] = useState('history');
  // Retain filters and the last authorized page when returning to an already visited view.
  // A new revision is read only when that view is visible.
  const [requestedRevision, setRequestedRevision] = useState(revision);
  if (active && requestedRevision !== revision) setRequestedRevision(revision);
  const [status, setStatus] = useState('');
  const [documentation, setDocumentation] = useState('');
  const [from, setFrom] = useState('');
  const [through, setThrough] = useState('');
  const [cursors, setCursors] = useState([]);
  const cursor = cursors.at(-1);
  const invalid = from && through && from > through;
  const params = new URLSearchParams({ view, ...(cursor ?? {}), ...(notes && { status: 'completed' }) });
  if (view === 'history') {
    for (const [key, value] of Object.entries({ status, from, through, documentation })) if (value) params.set(key, value);
  }
  const read = useCareRead(invalid ? null : path + '/history?' + params, null, requestedRevision);
  const filter = (set, value) => { set(value); setCursors([]); };
  if (!active) return null;
  return <div className="space-y-4">
    {!notes && <label className="block text-sm font-semibold">Periodo de citas
      <select className="care-control mt-1" value={view} onChange={event => filter(setView, event.target.value)}>
        <option value="history">Todas</option><option value="upcoming">Próximas reservas</option><option value="recent">Actividad anterior</option>
      </select>
    </label>}
    {view === 'history' && <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
      <label className="text-sm font-semibold">Desde
        <input className="care-control mt-1" type="date" value={from} onChange={event => filter(setFrom, event.target.value)} />
      </label>
      <label className="text-sm font-semibold">Hasta
        <input className="care-control mt-1" type="date" value={through} onChange={event => filter(setThrough, event.target.value)} />
      </label>
      {!notes && <label className="text-sm font-semibold">Estado de cita
        <select className="care-control mt-1" value={status} onChange={event => filter(setStatus, event.target.value)}>
          <option value="">Cualquier estado</option><option value="pending">Pendiente</option>
          <option value="completed">Completada</option><option value="cancelled">Cancelada</option>
        </select>
      </label>}
      {notes && <label className="text-sm font-semibold">Documentación
        <select className="care-control mt-1" value={documentation} onChange={event => filter(setDocumentation, event.target.value)}>
          <option value="">Cualquier estado</option>
          {Object.entries(documentationLabel).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>}
    </div>}
    {invalid && <p role="alert" className="care-feedback care-feedback--danger">La fecha inicial debe ser anterior o igual a la final.</p>}
    {read.loading && <div role="status" className="care-read-status">
      <p className="care-feedback care-loading">{notes ? 'Consultando sesiones…' : 'Consultando citas…'}</p>
      <div className="care-skeleton" aria-hidden="true"><span /><span /><span /></div>
    </div>}
    {read.error && <div className="space-y-2">
      <p role="alert" className="care-feedback care-feedback--danger">{read.error}</p>
      <button type="button" className={secondary} onClick={() => void read.reload()}>Volver a consultar</button>
    </div>}
    {read.data && <>
      {read.data.appointments.length ? <Sessions appointments={read.data.appointments} assignmentId={assignmentId}
        disabled={disabled} onAgendaChange={onAgendaChange} onOpen={onOpen} notes={notes} />
        : <p className="care-empty">{notes ? 'No hay sesiones con estos filtros.' : 'No hay citas para esta consulta.'}</p>}
      {(cursors.length > 0 || read.data.nextCursor) && <nav className="flex flex-wrap items-center gap-3" aria-label={notes ? "Páginas de notas" : "Páginas de citas"}>
        <button type="button" className={secondary} disabled={!cursors.length} onClick={() => setCursors(cursors.slice(0, -1))}>Anterior</button>
        <span className="text-sm text-slate-600">Página {cursors.length + 1}</span>
        <button type="button" className={secondary} disabled={!read.data.nextCursor}
          onClick={() => setCursors([...cursors, read.data.nextCursor])}>Siguiente</button>
      </nav>}
    </>}
  </div>;
}

function Upcoming({ detail, properties, onMore, booking }) {
  const appointments = detail.upcoming?.appointments;
  return <section className="care-card space-y-3" aria-label="Próximas reservas">
    <div className="care-panel-header">
      <PanelHeading icon={CalendarClock}>Próximas reservas</PanelHeading>
      {booking || (onMore && detail.upcoming?.nextCursor && <button type="button" className="care-text-action" onClick={onMore}>
        Ver todas <ArrowRight size={15} aria-hidden="true" />
      </button>)}
    </div>
    {appointments?.length ? <Sessions {...properties} appointments={appointments} />
      : <p className="care-empty">{detail.upcoming ? 'No hay reservas futuras.' : 'Reservas por confirmar.'}</p>}
  </section>;
}

function RecentNotes({ appointments, onMore, onOpen, disabled }) {
  const recent = appointments.filter(slot => slot.documentation && slot.documentation !== 'pending').slice(0, 3);
  return <section className="care-card space-y-2" aria-label="Notas recientes">
    <div className="care-panel-header">
      <PanelHeading icon={FileText}>Notas recientes</PanelHeading>
      <button type="button" className="care-text-action" onClick={onMore}>Ver notas <ArrowRight size={15} aria-hidden="true" /></button>
    </div>
    {recent.length ? <ul className="care-note-list">
      {recent.map(slot => <li key={slot.id}>
        <button type="button" className="care-note-row" disabled={disabled} onClick={() => onOpen(slot)}>
          <span className="care-panel-icon" aria-hidden="true"><FileText size={16} /></span>
          <span><strong>{documentationLabel[slot.documentation]}</strong>
            <span className="care-muted">{agendaDate(slot.date)} · {slot.time}</span></span>
          <ArrowRight size={16} aria-hidden="true" />
        </button>
      </li>)}
    </ul> : <p className="care-empty">Sin notas registradas en la actividad reciente.</p>}
  </section>;
}

export default function EpisodeWorkspace({ detail, path, professional, booking, navigation, disabled, onAgendaChange, onDocumentChange }) {
  const [appointment, setAppointment] = useState(null);
  const [revision, setRevision] = useState(0);
  const [localView, setLocalView] = useState('summary');
  const localGroup = useId();
  const { group, selected, onSelect } = navigation ?? { group: localGroup, selected: localView, onSelect: setLocalView };
  const [visited, setVisited] = useState({});
  if ((selected === 'notes' || selected === 'appointments') && !visited[selected]) {
    setVisited({ ...visited, [selected]: true });
  }

  const properties = { assignmentId: detail.id, disabled, onAgendaChange };
  const notes = { ...properties, onOpen: setAppointment };
  const documentChange = operation => {
    if (operation !== 'add-session-addendum') setRevision(value => value + 1);
    return onDocumentChange(operation, appointment.id);
  };
  const pendingDocumentation = professional ? detail.workspace.documentationPending : 0;
  const recent = detail.recent?.appointments ?? [];
  return <div className="care-workspace">
    {!navigation && <CareSectionNav group={group} professional={professional} selected={selected}
      onSelect={onSelect} includeDocuments={false} />}
    <CareView group={group} name="summary" selected={selected}>
      {selected === 'summary' && <div className="care-workspace">
        <section aria-label="Resumen del tratamiento" className="care-workspace__summary" data-booking={Boolean(booking)}>
          <AppointmentWorkspaceSummary summary={detail.workspace} professional={professional} featured />
          {(booking || pendingDocumentation > 0) && <div className="care-card care-workspace__primary">
            {booking}
            {pendingDocumentation > 0 && <button type="button" className="care-text-action care-pending"
              onClick={() => onSelect('notes')}>
              <ClipboardList size={17} className="shrink-0" aria-hidden="true" />
              {pendingDocumentation === 1 ? '1 sesión con documentación pendiente' : pendingDocumentation + ' sesiones con documentación pendiente'}
            </button>}
          </div>}
        </section>
        <div className="care-workspace__body" data-professional={professional}>
          <div className="care-workspace">
            <Upcoming detail={detail} properties={properties} onMore={() => onSelect('appointments')} />
            {professional && <RecentNotes appointments={recent} onMore={() => onSelect('notes')}
              onOpen={setAppointment} disabled={disabled} />}
          </div>
          <section className="care-card space-y-2">
            <div className="care-panel-header">
              <PanelHeading icon={History}>Cronología de sesiones</PanelHeading>
              <button type="button" className="care-text-action" onClick={() => onSelect('appointments')}>Ver historial <ArrowRight size={15} aria-hidden="true" /></button>
            </div>
            {recent.length ? <Sessions {...properties} timeline appointments={recent} />
              : <p className="care-empty">{detail.recent ? 'Aún no hay actividad.' : 'Actividad por confirmar.'}</p>}
          </section>
        </div>
      </div>}
    </CareView>
    {professional && <CareView group={group} name="notes" selected={selected}>
      <section className="care-card space-y-4">
        {selected === 'notes' && <PanelHeading icon={FileText}>Documentación por sesión</PanelHeading>}
        {visited.notes && <EpisodeHistory path={path} notes {...notes} active={selected === 'notes'}
          revision={revision + ':' + detail.readGeneration} />}
      </section>
    </CareView>}
    <CareView group={group} name="appointments" selected={selected}>
      <div className="care-workspace">
        {selected === 'appointments' && <Upcoming detail={detail} properties={properties} booking={booking} />}
        <section className="care-card space-y-4">
          {selected === 'appointments' && <PanelHeading icon={History}>Historial de citas</PanelHeading>}
          {visited.appointments && <EpisodeHistory path={path} {...properties} active={selected === 'appointments'}
            revision={detail.readGeneration} />}
        </section>
      </div>
    </CareView>
    {appointment && <SessionDocumentation key={appointment.id} path={path} appointment={appointment}
      onClose={() => setAppointment(null)} onChange={documentChange} />}
  </div>;
}

export function RetainedEpisodeHistory({ assignmentId, onChange }) {
  const [revision, setRevision] = useState(0);
  return <CareDisclosure label="Consultar historial de citas">
    <EpisodeHistory path={'/admissions/consultations/' + assignmentId} assignmentId={assignmentId} revision={revision}
      onAgendaChange={() => { setRevision(value => value + 1); return onChange('cancel'); }} />
  </CareDisclosure>;
}
