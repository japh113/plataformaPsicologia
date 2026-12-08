import { useEffect, useId, useRef, useState } from 'react';
import { ArrowRight, CalendarClock, ClipboardList, FileText, History } from 'lucide-react';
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

function PanelHeading({ icon, children, id, headingRef }) {
  const Icon = icon;
  return <h3 className="care-panel-heading care-anchor" id={id} ref={headingRef} tabIndex={headingRef ? -1 : undefined}><span className="care-panel-icon"><Icon size={17} aria-hidden="true" /></span>{children}</h3>;
}

function Sessions({ appointments, assignmentId, disabled, onAgendaChange, onOpen, timeline }) {
  return <ul className={'care-appointment-list' + (timeline ? ' care-appointment-list--timeline' : '')}>
    {appointments.map(appointment => <li key={appointment.id}>
      <div className="min-w-0">
        <p className="care-appointment-date">{agendaDate(appointment.date)} · {appointment.time}</p>
        <p className="mt-1 text-sm care-muted">{appointment.kind === 'first' ? 'Primera cita' : 'Cita de seguimiento'}<span aria-hidden="true"> · </span>
          <span className={'care-badge' + (tones[appointment.status] ?? '')}>{firstAppointmentStatus(appointment)}</span></p>
        {appointment.documentation && <p className={'mt-2 care-badge' + (appointment.documentation === 'pending' ? ' care-badge--warn' : '')}>
          <FileText size={13} aria-hidden="true" /> {documentationLabel[appointment.documentation]}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {appointment.documentation && onOpen && <button type="button" className={secondary} disabled={disabled}
          onClick={() => onOpen(appointment)}>{appointment.documentation === 'pending' ? 'Documentar sesión' : 'Ver documentación'}</button>}
        <EpisodeAppointmentActions appointment={appointment} assignmentId={assignmentId} disabled={disabled} onChange={onAgendaChange} />
      </div>
    </li>)}
  </ul>;
}

export function EpisodeHistory({ path, assignmentId, professional, onOpen, onAgendaChange, revision, disabled, initialView = 'history' }) {
  const [view, setView] = useState(initialView);
  const [status, setStatus] = useState('');
  const [documentation, setDocumentation] = useState('');
  const [from, setFrom] = useState('');
  const [through, setThrough] = useState('');
  const [cursors, setCursors] = useState([]);
  const cursor = cursors.at(-1);
  const invalid = from && through && from > through;
  const params = new URLSearchParams({ view, ...(cursor ?? {}) });
  if (view === 'history') {
    for (const [key, value] of Object.entries({ status, from, through, documentation })) if (value) params.set(key, value);
  }
  const read = useCareRead(invalid ? null : path + '/history?' + params, null, revision);
  const filter = (set, value) => { set(value); setCursors([]); };
  return <div className="space-y-4">
    <label className="block text-sm font-semibold">Citas
      <select className="care-control mt-1" value={view} onChange={event => filter(setView, event.target.value)}>
        <option value="history">Todas</option><option value="upcoming">Próximas reservas</option><option value="recent">Actividad anterior</option>
      </select>
    </label>
    {view === 'history' && <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
      <label className="text-sm font-semibold">Desde
        <input className="care-control mt-1" type="date" value={from} onChange={event => filter(setFrom, event.target.value)} />
      </label>
      <label className="text-sm font-semibold">Hasta
        <input className="care-control mt-1" type="date" value={through} onChange={event => filter(setThrough, event.target.value)} />
      </label>
      <label className="text-sm font-semibold">Estado de cita
        <select className="care-control mt-1" value={status} onChange={event => filter(setStatus, event.target.value)}>
          <option value="">Cualquier estado</option><option value="pending">Pendiente</option>
          <option value="completed">Completada</option><option value="cancelled">Cancelada</option>
        </select>
      </label>
      {professional && <label className="text-sm font-semibold">Documentación
        <select className="care-control mt-1" value={documentation} onChange={event => filter(setDocumentation, event.target.value)}>
          <option value="">Cualquier estado</option>
          {Object.entries(documentationLabel).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>}
    </div>}
    {invalid && <p role="alert" className="care-feedback care-feedback--danger">La fecha inicial debe ser anterior o igual a la final.</p>}
    {read.loading && <p role="status" className="care-feedback care-loading">Consultando citas…</p>}
    {read.error && <div className="space-y-2">
      <p role="alert" className="care-feedback care-feedback--danger">{read.error}</p>
      <button type="button" className={secondary} onClick={() => void read.reload()}>Volver a consultar</button>
    </div>}
    {read.data && <>
      {read.data.appointments.length ? <Sessions appointments={read.data.appointments} assignmentId={assignmentId}
        disabled={disabled} onAgendaChange={onAgendaChange} onOpen={onOpen} /> : <p className="care-empty">No hay citas para esta consulta.</p>}
      {(cursors.length > 0 || read.data.nextCursor) && <nav className="flex flex-wrap items-center gap-3" aria-label="Páginas de citas">
        <button type="button" className={secondary} disabled={!cursors.length} onClick={() => setCursors(cursors.slice(0, -1))}>Anterior</button>
        <span className="text-sm text-slate-600">Página {cursors.length + 1}</span>
        <button type="button" className={secondary} disabled={!read.data.nextCursor}
          onClick={() => setCursors([...cursors, read.data.nextCursor])}>Siguiente</button>
      </nav>}
    </>}
  </div>;
}

export default function EpisodeWorkspace({ detail, path, professional, booking, activityId, disabled, onAgendaChange, onDocumentChange }) {
  const [appointment, setAppointment] = useState(null);
  const [revision, setRevision] = useState(0);
  const [historyView, setHistoryView] = useState(null);
  const historyTitle = useId();
  const historyHeading = useRef(null);
  const historyOpener = useRef(null);
  const historyButton = useRef(null);
  useEffect(() => {
    if (historyView) historyHeading.current?.focus();
    else if (historyOpener.current) {
      const trigger = historyOpener.current.isConnected ? historyOpener.current : historyButton.current;
      trigger?.focus();
      historyOpener.current = null;
    }
  }, [historyView]);
  const properties = { assignmentId: detail.id, disabled, onAgendaChange, onOpen: professional ? setAppointment : null };
  const documentChange = operation => {
    if (operation !== 'add-session-addendum') setRevision(value => value + 1);
    return onDocumentChange(operation, appointment.id);
  };
  const showHistory = (event, view) => {
    historyOpener.current = event.currentTarget;
    setHistoryView({ view });
  };

  const pendingDocumentation = professional ? detail.workspace.documentationPending : 0;
  return <div className="care-workspace">
    <section aria-label="Resumen del tratamiento" className="space-y-3">
      <h3 className="care-badge care-badge--success">Tratamiento activo</h3>
      <div className="care-workspace__summary" data-booking={Boolean(booking)}>
        <AppointmentWorkspaceSummary summary={detail.workspace} professional={professional} featured />
        {booking && <div className="care-card flex flex-col justify-center gap-3">
          {booking}
          {pendingDocumentation > 0 && <p className="flex items-start gap-2 text-sm care-muted">
            <ClipboardList size={17} className="shrink-0" aria-hidden="true" />
            {pendingDocumentation === 1 ? '1 sesión con documentación pendiente' : pendingDocumentation + ' sesiones con documentación pendiente'}
          </p>}
        </div>}
      </div>
      {!booking && pendingDocumentation > 0 && <p className="care-badge care-badge--warn">
        {pendingDocumentation === 1 ? '1 sesión con documentación pendiente' : pendingDocumentation + ' sesiones con documentación pendiente'}</p>}
    </section>
    <div id={activityId} tabIndex={activityId ? -1 : undefined} className="care-workspace__body care-anchor" data-professional={professional}>
      <section className="care-card space-y-3" aria-label="Próximas reservas">
        <PanelHeading icon={CalendarClock}>Próximas reservas</PanelHeading>
        {detail.upcoming?.appointments.length ? <Sessions {...properties} appointments={detail.upcoming.appointments} />
          : <p className="care-empty">{detail.upcoming ? 'No hay reservas futuras.' : 'Reservas por confirmar.'}</p>}
        {detail.upcoming?.nextCursor && <button type="button" className={secondary} onClick={event => showHistory(event, 'upcoming')}>Ver todas las reservas <ArrowRight size={15} aria-hidden="true" /></button>}
      </section>
      <section className="care-card space-y-3">
        <PanelHeading icon={History}>Actividad reciente</PanelHeading>
        {detail.recent?.appointments.length ? <Sessions {...properties} timeline appointments={detail.recent.appointments} />
          : <p className="care-empty">{detail.recent ? 'Aún no hay actividad.' : 'Actividad por confirmar.'}</p>}
        <button ref={historyButton} type="button" className={secondary} hidden={Boolean(historyView)}
          onClick={event => showHistory(event, 'history')}>
          Consultar historial de citas <ArrowRight size={15} aria-hidden="true" />
        </button>
      </section>
    </div>
    {historyView && <section className="care-card space-y-3" aria-labelledby={historyTitle}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PanelHeading icon={History} id={historyTitle} headingRef={historyHeading}>Historial de citas</PanelHeading>
        <button type="button" className={secondary} onClick={() => setHistoryView(null)}>Cerrar historial</button>
      </div>
      <EpisodeHistory key={historyView.view} path={path} professional={professional} initialView={historyView.view}
        revision={revision + ':' + detail.readGeneration} {...properties} />
    </section>}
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
