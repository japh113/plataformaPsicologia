import { useId, useRef, useState } from 'react';
import { CalendarX, Globe2, Search } from 'lucide-react';
import { useCareRead } from './useCareRead';
import { useAgendaWrites } from './useAgendaWrites';
import { agendaShortDate, appointmentZoneLabel } from './episodeWorkspaceDates';

const path = '/admissions/consultations/agenda-zone';
const places = {
  'America/Los_Angeles': 'Los Ángeles, Estados Unidos',
  'America/Phoenix': 'Phoenix, Estados Unidos',
  'America/Mexico_City': 'Ciudad de México, México',
  'America/Chihuahua': 'Chihuahua, México',
  'America/Mazatlan': 'Mazatlán, México',
  'America/Tijuana': 'Tijuana, México',
  'America/Cancun': 'Cancún, México',
  'America/Monterrey': 'Monterrey, México',
  'America/New_York': 'Nueva York, Estados Unidos',
  'Europe/Madrid': 'Madrid, España',
  UTC: 'Tiempo universal coordinado',
};
const catalog = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
const place = zone => places[zone] || zone?.split('/').at(-1).replaceAll('_', ' ') || 'Zona por confirmar';
const searchable = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export default function AgendaZoneSettings({ revision, onChange, onReviewConflict }) {
  const zone = useCareRead(path, null, revision);
  const writes = useAgendaWrites();
  const dialog = useRef(null);
  const trigger = useRef(null);
  const focusConflict = useRef(false);
  const id = useId();
  const [value, setValue] = useState('');
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [conflicts, setConflicts] = useState(null);
  const present = zone.data?.timeZone;
  const blocked = writes?.attempts.some(attempt => attempt.key === 'agenda-zone');
  const search = query.trim();
  const options = [...new Set([present, ...Object.keys(places), ...catalog].filter(Boolean))]
    .filter(option => searchable(place(option) + ' ' + option).includes(searchable(search)));
  // The server also accepts valid IANA entries that the browser catalogue
  // omits, such as exact aliases or names added more recently.
  if (/^(?:UTC|[A-Za-z_+-]+(?:\/[A-Za-z0-9_+-]+)+)$/.test(search) && !options.includes(search)) options.unshift(search);

  async function save(event) {
    event.preventDefault();
    if (!writes || conflicts || !present || blocked || !value || present === value) return;
    setError('');
    try {
      const result = await writes.send('agenda-zone', path, { timeZone: value, expectedTimeZone: present });
      if (result) {
        dialog.current.close();
        void zone.reload();
        await onChange?.();
      }
    } catch (failure) {
      setError(failure.agendaConflicts ? '' : failure.message);
      setConflicts(failure.agendaConflicts || null);
      if (failure.agendaUncertain) dialog.current.close();
      if ([401, 403, 404, 409].includes(failure.status)) void zone.reload(true);
    }
  }

  function review(slot) {
    focusConflict.current = Boolean(slot);
    dialog.current.close();
    if (slot) onReviewConflict?.(slot);
  }

  return <div>
    {zone.error ? <p role="alert">{zone.error} <button type="button" className="care-button" onClick={() => void zone.reload()}>Consultar zona</button></p> :
      <button ref={trigger} className="care-button" type="button" disabled={!present || blocked}
        onClick={() => { setValue(''); setQuery(''); setError(''); setConflicts(null); dialog.current.showModal(); }}>
        <Globe2 size={17} aria-hidden="true" /> {present ? 'Zona de Agenda · ' + appointmentZoneLabel(present) : 'Consultando zona…'}
      </button>}
    <dialog ref={dialog} aria-labelledby={id} className="care-dialog agenda-zone-dialog rounded-2xl p-5 shadow-xl"
      onClose={() => {
        if (!focusConflict.current) trigger.current?.focus();
        focusConflict.current = false;
      }}>
      {conflicts ? <section className="space-y-4">
        <h3 id={id} className="flex items-center gap-2 text-lg font-bold"><CalendarX size={20} aria-hidden="true" /> No se pudo cambiar la zona horaria</h3>
        <p role="alert" className="care-feedback care-feedback--danger">
          La zona vigente sigue siendo {place(conflicts.currentTimeZone || present)}. Las citas conservan su horario.
        </p>
        {Boolean(conflicts.conflicts.length) && <ul className="agenda-zone-list divide-y divide-slate-200">
          {conflicts.conflicts.map(slot => <li key={slot.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
            <div><p className="font-semibold">{agendaShortDate(slot.date)} · {slot.time} · {appointmentZoneLabel(slot.timeZone)}</p>
              <p className="care-muted text-sm">{slot.reason === 'daily-limit' ? 'La zona propuesta superaría el límite de citas por día.'
                : 'Fuera de disponibilidad en la zona propuesta.'}</p></div>
            <button type="button" className="care-button care-button--quiet" onClick={() => review(slot)}>Consultar cita</button>
          </li>)}
        </ul>}
        {conflicts.incomplete && <p className="care-muted text-sm">La lista muestra los conflictos que pudimos confirmar y que puedes consultar.</p>}
        <p className="care-muted text-sm">Revisa la disponibilidad o reprograma una cita autorizada antes de intentar el cambio de nuevo.</p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="care-button" onClick={() => { setValue(''); setConflicts(null); }}>Elegir otra zona</button>
          <button type="button" className="care-button care-button--primary" onClick={() => review(conflicts.conflicts[0])}>Revisar conflictos</button>
        </div>
      </section> : <form className="space-y-3" onSubmit={save}>
        <h3 id={id} className="flex items-center gap-2 text-lg font-bold"><Globe2 size={20} aria-hidden="true" /> Zona horaria de Agenda</h3>
        {present && <div className="agenda-zone-current"><p className="care-muted text-sm">Zona vigente</p><strong>{place(present)}</strong><p className="care-muted text-sm">{present}</p></div>}
        <label className="block space-y-1 text-sm font-semibold">
          <span>Buscar zona horaria</span>
          <span className="agenda-zone-search"><Search size={16} aria-hidden="true" />
            <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Ciudad, país o identificador IANA" autoComplete="off" />
          </span>
        </label>
        <fieldset className="agenda-zone-list">
          <legend className="sr-only">Nueva zona</legend>
          {options.map(option => <label key={option} className="agenda-zone-option">
            <input type="radio" name={id} checked={option === value} onChange={() => setValue(option)} />
            <span><strong>{place(option)}</strong><span className="care-muted block">{option}</span></span>
          </label>)}
          {!options.length && <p className="care-empty m-2">Sin coincidencias.</p>}
        </fieldset>
        {value && <p className="text-sm"><strong>Nueva zona</strong> · {place(value)} ({value})</p>}
        <p className="care-muted text-sm">Los bloques y las excepciones mantendrán sus fechas y horas civiles. Las citas confirmadas mantienen su instante y su zona original.</p>
        {error && <p role="alert" className="care-feedback care-feedback--danger">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="care-button" onClick={() => dialog.current.close()}>Volver</button>
          <button type="submit" className="care-button care-button--primary" disabled={!writes || !present || blocked || !value || present === value}>Confirmar cambio de zona</button>
        </div>
      </form>}
    </dialog>
  </div>;
}
