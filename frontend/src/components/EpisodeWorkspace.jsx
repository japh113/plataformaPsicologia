import { useState } from 'react';
import { firstAppointmentStatus } from '../mappers/appointments';
import { EpisodeAppointmentActions } from './EpisodeAppointmentActions';
import { primaryButton as primary, secondaryButton as secondary } from './CareInterview';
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
const card = 'space-y-3 rounded-xl border border-slate-200 bg-white p-4';

function Sessions({ appointments, assignmentId, disabled, onAgendaChange, onOpen }) {
  return <ul className="divide-y divide-slate-200">
    {appointments.map(appointment => <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3" key={appointment.id}>
      <div className="min-w-0">
        <p className="font-semibold">{agendaDate(appointment.date)} · {appointment.time}</p>
        <p className="text-sm text-slate-600">{appointment.kind === 'first' ? 'Primera cita' : 'Cita de seguimiento'} · {firstAppointmentStatus(appointment)}</p>
        {appointment.documentation && <p className="mt-1 text-sm font-medium text-indigo-800">{documentationLabel[appointment.documentation]}</p>}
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
      <select className={secondary + ' mt-1 block'} value={view} onChange={event => filter(setView, event.target.value)}>
        <option value="history">Todas</option><option value="upcoming">Próximas reservas</option><option value="recent">Actividad anterior</option>
      </select>
    </label>
    {view === 'history' && <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
      <label className="text-sm font-semibold">Desde
        <input className={secondary + ' mt-1 block w-full'} type="date" value={from} onChange={event => filter(setFrom, event.target.value)} />
      </label>
      <label className="text-sm font-semibold">Hasta
        <input className={secondary + ' mt-1 block w-full'} type="date" value={through} onChange={event => filter(setThrough, event.target.value)} />
      </label>
      <label className="text-sm font-semibold">Estado de cita
        <select className={secondary + ' mt-1 block w-full'} value={status} onChange={event => filter(setStatus, event.target.value)}>
          <option value="">Cualquier estado</option><option value="pending">Pendiente</option>
          <option value="completed">Completada</option><option value="cancelled">Cancelada</option>
        </select>
      </label>
      {professional && <label className="text-sm font-semibold">Documentación
        <select className={secondary + ' mt-1 block w-full'} value={documentation} onChange={event => filter(setDocumentation, event.target.value)}>
          <option value="">Cualquier estado</option>
          {Object.entries(documentationLabel).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>}
    </div>}
    {invalid && <p role="alert">La fecha inicial debe ser anterior o igual a la final.</p>}
    {read.loading && <p role="status">Consultando citas…</p>}
    {read.error && <div className="space-y-2">
      <p role="alert">{read.error}</p>
      <button type="button" className={secondary} onClick={() => void read.reload()}>Volver a consultar</button>
    </div>}
    {read.data && <>
      {read.data.appointments.length ? <Sessions appointments={read.data.appointments} assignmentId={assignmentId}
        disabled={disabled} onAgendaChange={onAgendaChange} onOpen={onOpen} /> : <p>No hay citas para esta consulta.</p>}
      {(cursors.length > 0 || read.data.nextCursor) && <nav className="flex flex-wrap items-center gap-3" aria-label="Páginas de citas">
        <button type="button" className={secondary} disabled={!cursors.length} onClick={() => setCursors(cursors.slice(0, -1))}>Anterior</button>
        <span className="text-sm text-slate-600">Página {cursors.length + 1}</span>
        <button type="button" className={secondary} disabled={!read.data.nextCursor}
          onClick={() => setCursors([...cursors, read.data.nextCursor])}>Siguiente</button>
      </nav>}
    </>}
  </div>;
}

export default function EpisodeWorkspace({ detail, path, professional, booking, disabled, onAgendaChange, onDocumentChange }) {
  const [appointment, setAppointment] = useState(null);
  const [revision, setRevision] = useState(0);
  const [historyView, setHistoryView] = useState(null);
  const properties = { assignmentId: detail.id, disabled, onAgendaChange, onOpen: professional ? setAppointment : null };
  const documentChange = operation => {
    if (operation !== 'add-session-addendum') setRevision(value => value + 1);
    return onDocumentChange(operation, appointment.id);
  };
  const showHistory = view => setHistoryView({ view });

  return <div className="space-y-4">
    <section className={card} aria-label="Resumen del tratamiento">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h3 className="text-lg font-bold text-slate-950">Tratamiento activo</h3>
        {booking}
      </div>
      <AppointmentWorkspaceSummary summary={detail.workspace} professional={professional} />
      {professional && detail.workspace.documentationPending > 0 && <p className="text-sm font-medium text-indigo-800">
        {detail.workspace.documentationPending === 1 ? '1 sesión con documentación pendiente'
          : detail.workspace.documentationPending + ' sesiones con documentación pendiente'}
      </p>}
    </section>
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <section className={card} aria-label="Próximas reservas">
        <h3 className="font-bold">Próximas reservas</h3>
        {detail.upcoming?.appointments.length ? <Sessions {...properties} appointments={detail.upcoming.appointments} />
          : <p className="text-sm text-slate-600">No hay reservas futuras.</p>}
        {detail.upcoming?.nextCursor && <button type="button" className={secondary} onClick={() => showHistory('upcoming')}>Ver todas las reservas</button>}
      </section>
      <section className={card}>
        <h3 className="font-bold">Actividad reciente</h3>
        {detail.recent?.appointments.length ? <Sessions {...properties} appointments={detail.recent.appointments} />
          : <p className="text-sm text-slate-600">Aún no hay actividad.</p>}
      </section>
    </div>
    {historyView ? <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">Historial de citas</h3>
        <button type="button" className={secondary} onClick={() => setHistoryView(null)}>Cerrar historial</button>
      </div>
      <EpisodeHistory key={historyView.view} path={path} professional={professional} initialView={historyView.view}
        revision={revision + ':' + detail.readGeneration} {...properties} />
    </section> : <button type="button" className={primary} onClick={() => showHistory('history')}>Consultar historial de citas</button>}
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
