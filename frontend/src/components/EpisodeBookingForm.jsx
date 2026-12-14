import { useState } from 'react';
import { SeriesForm } from './AgendaSeries';
import AgendaTimeSlots from './AgendaTimeSlots';
import { InlineDatePicker } from './TemporalPicker';
import { agendaToday } from './episodeWorkspaceDates';
import { useAgendaSlotSelection } from './useAgendaSlotSelection';

export default function EpisodeBookingForm({ assignmentId, timeZone, initialDate, onBook, busy, followUp, onClose, seriesEnabled, onSeriesSaved }) {
  const [repeating, setRepeating] = useState(false);
  const canRepeat = followUp && seriesEnabled;
  const fields = useAgendaSlotSelection(repeating ? null : '/admissions/consultations/' + assignmentId,
    initialDate || agendaToday(new Date(), timeZone));
  return <div className="space-y-4">
    {canRepeat && <label className="agenda-repeat">
      <input type="checkbox" checked={repeating} disabled={busy} onChange={event => setRepeating(event.target.checked)} />
      Repetir consulta
    </label>}
    {repeating && canRepeat ? <SeriesForm assignmentId={assignmentId} timeZone={timeZone}
      initialDate={fields.date} disabled={busy} onSaved={onSeriesSaved} onBack={() => setRepeating(false)} /> : <form className="space-y-3" onSubmit={event => {
    event.preventDefault();
    if (fields.selection && !busy) void onBook(fields.selection);
  }}>
    <div className="agenda-consultation-kind"><strong>{followUp ? 'Consulta de seguimiento' : 'Primera consulta'}</strong><span>60 minutos</span></div>
    <InlineDatePicker label="Fecha de la consulta" value={fields.date} onChange={fields.changeDate} />
    <AgendaTimeSlots selection={fields} />
    <div className="agenda-dialog-actions">
      {onClose && <button type="button" className="care-button" onClick={onClose}>Cancelar</button>}
      <button type="submit" className="care-button care-button--primary" disabled={!fields.selection || busy}>
        {busy ? 'Verificando…' : 'Confirmar cita'}
      </button>
    </div>
  </form>}
  </div>;
}
