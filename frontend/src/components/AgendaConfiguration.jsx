import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, CalendarClock, CalendarX, ChevronRight, Globe2, Settings, X } from 'lucide-react';
import AgendaZoneSettings from './AgendaZoneSettings';
import { AgendaLayoutOptions } from './AgendaLayoutOptions';
import { useCareRead } from './useCareRead';
import { useAgendaWrites } from './useAgendaWrites';
import { appointmentZoneLabel } from './episodeWorkspaceDates';

const pages = {
  menu: 'Configurar agenda', zone: 'Zona horaria de Agenda',
  weekly: 'Disponibilidad semanal', exceptions: 'Excepciones y bloqueos',
};

export default function AgendaConfiguration({ layout, onLayout, revision, onChange, onReviewConflict, panel, onPanel,
  weekly, exceptions, availabilityUnknown, busy, dismissConfirmation, trigger }) {
  const title = useId();
  const dialog = useRef(null);
  const heading = useRef(null);
  const lastPanel = useRef(null);
  const conflictExit = useRef(false);
  const [zoneSaving, setZoneSaving] = useState(false);
  const saving = busy || zoneSaving;
  const zone = useCareRead('/admissions/consultations/agenda-zone', null, revision);
  const writes = useAgendaWrites();
  const present = zone.data?.timeZone;
  const blocked = writes?.attempts.some(attempt => attempt.key === 'agenda-zone');
  const back = () => onPanel('menu');
  useLayoutEffect(() => {
    if (!panel) return;
    const element = dialog.current;
    if (!element.open) element.showModal();
    element.scrollTop = 0;
    const previous = lastPanel.current;
    const target = panel === 'menu' && previous !== 'menu' && previous
      ? element.querySelector('[data-settings-link="' + previous + '"]:not(:disabled)') : null;
    (target || heading.current)?.focus();
    lastPanel.current = panel;
  }, [panel]);

  return <>
    <button ref={trigger} type="button" className="care-button" onClick={back}>
      <Settings size={17} aria-hidden="true" /> Configurar agenda
    </button>
    <dialog ref={dialog} aria-labelledby={title} className="care-dialog agenda-operation-dialog space-y-4"
      onCancel={event => {
        event.preventDefault();
        if (saving) return;
        if (panel === 'exceptions' && dismissConfirmation) dismissConfirmation();
        else if (panel !== 'menu') back();
        else dialog.current.close();
      }}
      onClose={() => {
        lastPanel.current = null;
        onPanel(null);
        if (!conflictExit.current) trigger.current?.focus();
        conflictExit.current = false;
      }}>
      <header className="agenda-dialog-header">
        {panel === 'menu' && <Settings size={24} aria-hidden="true" />}
        <div>
          {panel !== 'menu' && <button type="button" className="care-button care-button--quiet" disabled={saving} onClick={back}>
            <ArrowLeft size={16} aria-hidden="true" /> Configurar agenda
          </button>}
          <h3 id={title} ref={heading} tabIndex={-1}>{pages[panel]}</h3>
        </div>
        <button type="button" className="care-button care-button--quiet" aria-label="Cerrar" disabled={saving}
          onClick={() => dialog.current.close()}><X size={18} aria-hidden="true" /></button>
      </header>
      {panel === 'menu' && <>
        <section aria-label="Horarios y disponibilidad" className="agenda-configuration-list">
          <button type="button" className="agenda-configuration-link" data-settings-link="zone" disabled={!present || blocked} onClick={() => onPanel('zone')}>
            <Globe2 size={19} aria-hidden="true" /><span><strong>Zona horaria</strong><small>{present ? appointmentZoneLabel(present) : 'Zona por confirmar'}</small></span><ChevronRight size={17} aria-hidden="true" />
          </button>
          {zone.error && <p role="alert">{zone.error} <button type="button" className="care-button" onClick={() => void zone.reload()}>Consultar zona</button></p>}
          <button type="button" className="agenda-configuration-link" data-settings-link="weekly" disabled={availabilityUnknown} onClick={() => onPanel('weekly')}>
            <CalendarClock size={19} aria-hidden="true" /><span><strong>Disponibilidad semanal</strong><small>Configura tus horarios habituales</small></span><ChevronRight size={17} aria-hidden="true" />
          </button>
          <button type="button" className="agenda-configuration-link" data-settings-link="exceptions" disabled={availabilityUnknown} onClick={() => onPanel('exceptions')}>
            <CalendarX size={19} aria-hidden="true" /><span><strong>Excepciones y bloqueos</strong><small>Administra fechas especiales</small></span><ChevronRight size={17} aria-hidden="true" />
          </button>
          {availabilityUnknown && <p role="status" className="care-muted">Disponibilidad por confirmar. Puedes consultarla desde Agenda cuando termine de cargar.</p>}
        </section>
        <AgendaLayoutOptions layout={layout} onLayout={onLayout} previews />
      </>}
      <div hidden={panel !== 'zone'}>
        <AgendaZoneSettings active={panel === 'zone'} zone={zone} onChange={onChange} onBack={back} onSaving={setZoneSaving} onReviewConflict={slot => {
          conflictExit.current = true;
          dialog.current.close();
          if (slot) {
            // The appointment row receives focus after closing configuration.
            onReviewConflict?.(slot);
          }
        }} />
      </div>
      {['weekly', 'exceptions'].includes(panel) && <>
        <p className="agenda-settings-zone"><Globe2 size={16} aria-hidden="true" />{appointmentZoneLabel(present)}</p>
        {panel === 'weekly' ? weekly : exceptions}
      </>}
    </dialog>
  </>;
}
