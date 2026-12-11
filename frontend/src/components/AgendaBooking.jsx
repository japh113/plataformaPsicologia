import { useId, useRef, useState } from 'react';
import { CalendarPlus } from 'lucide-react';
import EpisodeBookingForm from './EpisodeBookingForm';
import { TemporalSelect } from './TemporalPicker';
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
    <button ref={trigger} type="button" className="care-button care-button--primary" onClick={() => dialog.current.showModal()}>
      <CalendarPlus size={17} aria-hidden="true" /> Reservar por atención
    </button>
    <dialog ref={dialog} aria-labelledby={id} onClose={() => { setAssignment(''); setError(''); trigger.current?.focus(); }}
      className="care-dialog w-[min(35rem,calc(100%-2rem))] space-y-4 rounded-2xl p-5 shadow-xl backdrop:bg-slate-950/55">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={id} className="text-lg font-bold">Reservar por atención</h3>
        <button type="button" className="care-button" onClick={() => dialog.current.close()}>Cerrar</button>
      </div>
      {incomplete && <p role="status" className="care-muted">Hay atenciones por confirmar. Solo se muestran las disponibles en esta consulta.</p>}
      {options.length ? <TemporalSelect label="Atención" value={assignment}
        options={[[ '', 'Elige una atención' ], ...options.map(row => [row.id, row.patientName])]}
        onChange={value => { setAssignment(value); setError(''); }} />
        : <p className="care-empty">No hay atenciones con reserva disponible.</p>}
      {read.loading && <p role="status">Verificando la atención…</p>}
      {read.error && <p role="alert">{read.error}</p>}
      {read.data && (read.data.canBook
        ? <EpisodeBookingForm key={assignment} assignmentId={assignment} timeZone={read.data.agendaTimeZone}
          initialDate={selectedDate} followUp={read.data.appointment?.status === 'completed'} busy={busy} onBook={book} />
        : <p className="care-empty">Esta atención ya no permite reservar. Actualiza Agenda.</p>)}
      {error && <p role="alert" className="care-feedback care-feedback--danger">{error}</p>}
    </dialog>
  </>;
}
