import { useId, useRef, useState } from 'react';
import { CalendarPlus, X } from 'lucide-react';
import EpisodeBookingForm from './EpisodeBookingForm';
import { PatientPicker } from './TemporalPicker';
import { useAgendaWrites } from './useAgendaWrites';
import { useCareRead } from './useCareRead';

export default function AgendaBooking({ options, incomplete, selectedDate, onChange }) {
  const dialog = useRef(null);
  const trigger = useRef(null);
  const id = useId();
  const [assignment, setAssignment] = useState('');
  const [error, setError] = useState('');
  const writes = useAgendaWrites();
  const path = assignment ? '/admissions/consultations/' + assignment : null;
  const read = useCareRead(path);
  const key = 'book/' + assignment;
  const busy = writes?.attempts.some(attempt => attempt.key === key);
  async function book(payload) {
    setError('');
    try {
      if (await writes.send(key, path + '/book', payload)) {
        dialog.current.close();
        await onChange?.();
      }
    } catch (failure) {
      if (failure.agendaUncertain) {
        dialog.current.close();
        return;
      }
      setError(failure.message);
      if ([401, 403, 404, 409].includes(failure.status)) void read.reload();
    }
  }
  return <>
    <button ref={trigger} type="button" className="care-button care-button--primary" disabled={!writes} onClick={() => dialog.current.showModal()}>
      <CalendarPlus size={17} aria-hidden="true" /> Agendar cita
    </button>
    <dialog ref={dialog} aria-labelledby={id} onClose={() => { setAssignment(''); setError(''); trigger.current?.focus(); }}
      className="care-dialog agenda-operation-dialog space-y-4">
      <header className="agenda-dialog-header">
        <CalendarPlus size={24} aria-hidden="true" />
        <div><h3 id={id}>Agendar cita</h3><p className="care-muted">Selecciona un paciente y un horario disponible.</p></div>
        <button type="button" className="care-button care-button--quiet" aria-label="Cerrar" onClick={() => dialog.current.close()}><X size={19} aria-hidden="true" /></button>
      </header>
      {incomplete && <p role="status" className="care-muted">Hay pacientes con disponibilidad por confirmar.</p>}
      {options.length ? <PatientPicker value={assignment} options={options.map(row => [row.id, row.patientName])}
        onChange={value => { setAssignment(value); setError(''); }} />
        : !incomplete && <p className="care-empty">No hay pacientes con reserva disponible.</p>}
      {read.loading && <p role="status">Verificando la atención…</p>}
      {read.error && <p role="alert">{read.error} <button type="button" className="care-button" onClick={() => void read.reload()}>Verificar de nuevo</button></p>}
      {read.data && (read.data.canBook
        ? <EpisodeBookingForm key={assignment} assignmentId={assignment} timeZone={read.data.agendaTimeZone}
          seriesEnabled={read.data.agendaBlockTwo} onSeriesSaved={async () => { dialog.current?.close(); await onChange?.(); }}
          initialDate={selectedDate} followUp={read.data.appointment?.status === 'completed'} busy={busy} onBook={book} onClose={() => dialog.current.close()} />
        : <p className="care-empty">Esta atención ya no permite reservar. Actualiza Agenda.</p>)}
      {error && <p role="alert" className="care-feedback care-feedback--danger">{error}</p>}
    </dialog>
  </>;
}
