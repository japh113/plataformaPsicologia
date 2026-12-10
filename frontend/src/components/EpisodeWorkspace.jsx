import { useId, useState } from 'react';
import { ArrowRight, CalendarClock, ClipboardList, FileText, History } from 'lucide-react';
import CareSectionNav, { CareView } from './CareSectionNav';
import { firstAppointmentStatus } from '../mappers/appointments';
import { EpisodeAppointmentActions } from './EpisodeAppointmentActions';
import { CareDisclosure } from './CareDisclosure';
import AppointmentWorkspaceSummary from './AppointmentWorkspaceSummary';
import SessionDocumentation from './SessionDocumentation';
import EpisodeHistory from './EpisodeHistory';
import { agendaDate } from './episodeWorkspaceDates';

const documentationLabel = {
  pending: 'Por documentar',
  draft: 'Borrador privado',
  finalized: 'Nota finalizada',
  original: 'Original privado',
};
const tones = { completed: ' care-badge--success', cancelled: ' care-badge--danger' };

function PanelHeading({ icon, children }) {
  const Icon = icon;
  return <h3 className="care-panel-heading"><span className="care-panel-icon"><Icon size={22} strokeWidth={1.8} aria-hidden="true" /></span>{children}</h3>;
}

function Sessions({ appointments, assignmentId, disabled, onAgendaChange, timeline }) {
  return <ul className={'care-appointment-list' + (timeline ? ' care-appointment-list--timeline' : '')}>
    {appointments.map(appointment => <li key={appointment.id}>
      <div className="min-w-0">
        <p className="care-appointment-date">{agendaDate(appointment.date)} · {appointment.time}</p>
        <p className="mt-1 text-sm care-muted">{appointment.kind === 'first' ? 'Primera cita' : 'Cita de seguimiento'}<span aria-hidden="true"> · </span>
          <span className={'care-badge' + (tones[appointment.status] ?? '')}>{firstAppointmentStatus(appointment)}</span></p>
      </div>
      <div className="care-row-actions">
        <EpisodeAppointmentActions appointment={appointment} assignmentId={assignmentId} disabled={disabled} onChange={onAgendaChange} />
      </div>
    </li>)}
  </ul>;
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
      {selected === 'summary' && <div className="care-workspace care-workspace--overview" data-professional={professional}>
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
        <div className="care-workspace care-workspace__activity">
          <Upcoming detail={detail} properties={properties} onMore={() => onSelect('appointments')} />
          {professional && <RecentNotes appointments={recent} onMore={() => onSelect('notes')}
            onOpen={setAppointment} disabled={disabled} />}
        </div>
        <section className="care-card care-workspace__timeline space-y-2">
          <div className="care-panel-header">
            <PanelHeading icon={History}>Cronología de sesiones</PanelHeading>
            <button type="button" className="care-text-action" onClick={() => onSelect('appointments')}>Ver historial <ArrowRight size={15} aria-hidden="true" /></button>
          </div>
          {recent.length ? <Sessions {...properties} timeline appointments={recent} />
            : <p className="care-empty">{detail.recent ? 'Aún no hay actividad.' : 'Actividad por confirmar.'}</p>}
        </section>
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
