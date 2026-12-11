import { useId, useRef, useState } from 'react';
import { Globe2 } from 'lucide-react';
import { useCareRead } from './useCareRead';
import { useAgendaWrites } from './useAgendaWrites';
import { appointmentZoneLabel } from './episodeWorkspaceDates';

const path = '/admissions/consultations/agenda-zone';
const zones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : ['America/Los_Angeles', 'America/Chihuahua', 'UTC'];

export default function AgendaZoneSettings({ revision, onChange }) {
  const zone = useCareRead(path, null, revision);
  const writes = useAgendaWrites();
  const dialog = useRef(null);
  const trigger = useRef(null);
  const id = useId();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [conflicts, setConflicts] = useState(null);
  const present = zone.data?.timeZone;
  const blocked = writes?.attempts.some(attempt => attempt.key === 'agenda-zone');

  async function save(event) {
    event.preventDefault();
    setError('');
    setConflicts(null);
    try {
      const result = await writes.send('agenda-zone', path, { timeZone: value.trim(), expectedTimeZone: present });
      if (result) {
        dialog.current.close();
        void zone.reload();
        await onChange?.();
      }
    } catch (failure) {
      setError(failure.agendaUncertain ? 'El resultado está por confirmar. Verifica la misma operación desde Agenda.' : failure.message);
      setConflicts(failure.agendaConflicts || null);
      if (failure.agendaUncertain) dialog.current.close();
      if ([401, 403, 404, 409].includes(failure.status)) void zone.reload(true);
    }
  }

  return <div className="space-y-2">
    {zone.error ? <p role="alert">{zone.error} <button type="button" className="care-button" onClick={() => void zone.reload()}>Consultar zona</button></p> :
      <button ref={trigger} className="care-button" type="button" disabled={!present || blocked}
        onClick={() => { setValue(present); setError(''); setConflicts(null); dialog.current.showModal(); }}>
        <Globe2 size={17} aria-hidden="true" /> {present ? 'Zona de Agenda · ' + appointmentZoneLabel(present) : 'Consultando zona…'}
      </button>}
    <dialog ref={dialog} aria-labelledby={id} className="care-dialog w-[min(34rem,calc(100%-2rem))] rounded-2xl p-5 shadow-xl backdrop:bg-slate-950/55"
      onClose={() => trigger.current?.focus()}>
      <form className="space-y-4" onSubmit={save}>
        <h3 id={id} className="text-lg font-bold">Zona de Agenda</h3>
        <p>Los bloques y las excepciones conservarán sus fechas y horas civiles en la nueva zona. Las citas confirmadas conservan su instante y su zona original.</p>
        <p>Si algún turno confirmado pierde cobertura, la zona seguirá igual.</p>
        <label className="block font-medium" htmlFor={id + '-zone'}>Zona horaria
          <input id={id + '-zone'} list={id + '-zones'} value={value} onChange={event => setValue(event.target.value)}
            autoComplete="off" required className="mt-1 block w-full rounded-lg border border-slate-300 p-2" />
        </label>
        <datalist id={id + '-zones'}>{[...new Set(['UTC', ...zones])].map(item => <option key={item} value={item} />)}</datalist>
        {error && <p role="alert" className="care-feedback care-feedback--danger">{error}</p>}
        {conflicts && <div className="space-y-2">
          {conflicts.conflicts.length > 0 && <ul className="list-disc space-y-1 pl-5">{conflicts.conflicts.map(slot =>
            <li key={slot.id}>{slot.date} · {slot.time} · {appointmentZoneLabel(slot.timeZone)}</li>)}</ul>}
          {conflicts.incomplete && <p>Hay más reservas pendientes de resolver. Consulta las citas autorizadas desde Agenda.</p>}
        </div>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="care-button" onClick={() => dialog.current.close()}>Volver</button>
          <button type="submit" className="care-button care-button--primary"
            disabled={!writes || !present || blocked || !value.trim() || present === value.trim()}>Confirmar cambio de zona</button>
        </div>
      </form>
    </dialog>
  </div>;
}
