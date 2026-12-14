import { Globe2 } from 'lucide-react';
import { appointmentZoneLabel } from './episodeWorkspaceDates';

export default function AgendaTimeSlots({ selection, empty = 'No hay horarios disponibles para esta fecha.' }) {
  const { date, time, selectTime, slots, times, reload } = selection;
  return <section className="space-y-2" aria-label="Disponibilidad de la consulta">
    {!date && <p className="care-muted">Elige una fecha para consultar horarios.</p>}
    {slots.loading && <p role="status">Consultando disponibilidad…</p>}
    {slots.error && <p role="alert">{slots.error} <button type="button" className="care-button" onClick={reload}>Actualizar horarios</button></p>}
    {date && !slots.loading && !slots.error && !times && <p role="status">
      Disponibilidad por confirmar. <button type="button" className="care-button" onClick={reload}>Actualizar horarios</button>
    </p>}
    {times && <>
      {times.length ? <fieldset>
        <legend className="care-muted mb-2">Horario disponible</legend>
        <div className="agenda-slot-grid">{times.map(value => <button key={value} type="button"
          className={'care-button' + (time === value ? ' care-button--primary' : '')} aria-pressed={time === value}
          onClick={() => selectTime(value)}>{value}</button>)}</div>
      </fieldset> : <p className="care-empty">{empty}</p>}
      <p className="care-muted text-sm flex items-center gap-2"><Globe2 size={16} aria-hidden="true" /> {appointmentZoneLabel(slots.data.timeZone)}</p>
    </>}
  </section>;
}
