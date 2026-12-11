import { useEffect, useId, useRef, useState } from 'react';
import { CalendarClock, CalendarX, ChevronRight, Globe2, Settings } from 'lucide-react';
import AgendaZoneSettings from './AgendaZoneSettings';
import { useCareRead } from './useCareRead';
import { useAgendaWrites } from './useAgendaWrites';
import { appointmentZoneLabel } from './episodeWorkspaceDates';

export default function AgendaConfiguration({ layout, onLayout, revision, onChange, onReviewConflict,
  onAvailability, onExceptions, availabilityUnknown, initiallyOpen, trigger }) {
  const title = useId();
  const dialog = useRef(null);
  useEffect(() => { if (initiallyOpen) dialog.current?.showModal(); }, [initiallyOpen]);
  const [showZone, setShowZone] = useState(false);
  const zone = useCareRead('/admissions/consultations/agenda-zone', null, revision);
  const writes = useAgendaWrites();
  const present = zone.data?.timeZone;
  const blocked = writes?.attempts.some(attempt => attempt.key === 'agenda-zone');
  const handoff = (action) => { dialog.current.close(); action(); };
  return <>
      <button ref={trigger} type="button" className="care-button" onClick={() => dialog.current.showModal()}>
        <Settings size={17} aria-hidden="true" /> Configurar agenda
      </button>
      <dialog ref={dialog} aria-labelledby={title} className="care-dialog agenda-operation-dialog space-y-4"
        onClose={() => { if (!document.querySelector('dialog[open]')) trigger.current?.focus(); }}>
        <div className="agenda-dialog-header"><Settings size={24} aria-hidden="true" /><h3 id={title}>Configurar agenda</h3></div>
        <section aria-label="Horarios y disponibilidad" className="agenda-configuration-list">
          <button type="button" className="agenda-configuration-link" disabled={!present || blocked} onClick={() => handoff(() => setShowZone(true))}>
            <Globe2 size={19} aria-hidden="true" /><span><strong>Zona horaria</strong><small>{present ? appointmentZoneLabel(present) : 'Zona por confirmar'}</small></span><ChevronRight size={17} aria-hidden="true" />
          </button>
          {zone.error && <p role="alert">{zone.error} <button type="button" className="care-button" onClick={() => void zone.reload()}>Consultar zona</button></p>}
          <button type="button" className="agenda-configuration-link" disabled={availabilityUnknown} onClick={() => handoff(onAvailability)}>
            <CalendarClock size={19} aria-hidden="true" /><span><strong>Disponibilidad semanal</strong><small>Configura tus horarios habituales</small></span><ChevronRight size={17} aria-hidden="true" />
          </button>
          <button type="button" className="agenda-configuration-link" disabled={availabilityUnknown} onClick={() => handoff(onExceptions)}>
            <CalendarX size={19} aria-hidden="true" /><span><strong>Excepciones y bloqueos</strong><small>Administra fechas especiales</small></span><ChevronRight size={17} aria-hidden="true" />
          </button>
          {availabilityUnknown && <p role="status" className="care-muted">Disponibilidad por confirmar. Puedes consultarla desde Agenda cuando termine de cargar.</p>}
        </section>
        <fieldset className="agenda-layout-options">
          <legend className="font-semibold">Diseño del calendario</legend>
          <label><input type="radio" name={title} checked={layout === 'wide'} onChange={() => onLayout('wide')} />
            <span><strong>Vista amplia</strong><small>Calendario completo y citas debajo</small></span></label>
          <label><input type="radio" name={title} checked={layout === 'workspace'} onChange={() => onLayout('workspace')} />
            <span><strong>Vista con panel lateral</strong><small>Calendario y citas en paralelo cuando hay espacio</small></span></label>
        </fieldset>
        <div className="agenda-dialog-actions"><button type="button" className="care-button" onClick={() => dialog.current.close()}>Cerrar</button></div>
      </dialog>
    {showZone && <AgendaZoneSettings zone={zone} onChange={onChange} onReviewConflict={onReviewConflict} onClose={reviewed => {
      setShowZone(false);
      if (!reviewed) trigger.current?.focus();
    }} />}
  </>;
}
