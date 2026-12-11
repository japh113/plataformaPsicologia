import { useState } from 'react';
import { TemporalDatePicker, TemporalSelect } from './TemporalPicker';
import { useCareRead } from './useCareRead';
import { agendaToday, appointmentZoneLabel } from './episodeWorkspaceDates';

export default function EpisodeBookingForm({ assignmentId, timeZone, initialDate, onBook, busy, followUp }) {
  const [date, setDate] = useState(() => initialDate || agendaToday(new Date(), timeZone));
  const [time, setTime] = useState('');
  const slots = useCareRead(date
    ? '/admissions/consultations/' + assignmentId + '/slots?' + new URLSearchParams({ date }) : null);
  const selected = slots.data?.times.includes(time);
  return <form className="space-y-3" onSubmit={event => {
    event.preventDefault();
    if (selected && !busy) void onBook({ date, time, timeZone: slots.data.timeZone });
  }}>
    <TemporalDatePicker label={followUp ? 'Fecha de la cita de seguimiento' : 'Fecha de la primera cita'}
      value={date} onChange={value => { setDate(value); setTime(''); }} />
    {slots.loading && <p role="status">Consultando horarios…</p>}
    {slots.error && <div className="space-y-2"><p role="alert">{slots.error}</p>
      <button type="button" className="care-button" onClick={() => void slots.reload()}>Actualizar horarios</button></div>}
    {slots.data && <p className="care-muted">Horarios de 60 minutos · {appointmentZoneLabel(slots.data.timeZone)}</p>}
    {slots.data?.times.length === 0 && <p className="care-empty">No hay turnos disponibles en esta fecha.</p>}
    {Boolean(slots.data?.times.length) && <TemporalSelect label="Hora de inicio"
      value={selected ? time : ''} options={['', ...slots.data.times].map(value => [value, value || 'Elige una hora'])} onChange={setTime} />}
    <button type="submit" className="care-button care-button--primary" disabled={!selected || busy}>
      {busy ? 'Verificando…' : followUp ? 'Reservar cita de seguimiento' : 'Reservar primera cita'}
    </button>
  </form>;
}
