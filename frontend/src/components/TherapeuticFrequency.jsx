import { useId, useRef, useState } from 'react';
import { Pencil, Repeat2 } from 'lucide-react';
import { useAgendaWrites } from './useAgendaWrites';

const labels = {
  unset: 'Sin definir', weekly: 'Una consulta semanal', multiple: 'Varias consultas por semana',
  fortnightly: 'Una consulta cada dos semanas', interval: 'Una consulta cada N semanas',
  monthly: 'Una consulta mensual', as_needed: 'Según necesidad',
};

function optionFor({ unit, amount }) {
  if (unit === 'per_week') return amount === 1 ? 'weekly' : 'multiple';
  if (unit === 'every_weeks') return amount === 2 ? 'fortnightly' : 'interval';
  return unit ?? 'unset';
}

function frequencyLabel(frequency) {
  const option = optionFor(frequency);
  if (option === 'multiple') return frequency.amount + ' consultas por semana';
  if (option === 'interval') return 'Una consulta cada ' + frequency.amount + ' semanas';
  return labels[option];
}

function frequencyPayload(option, amount) {
  if (option === 'weekly') return { unit: 'per_week', amount: 1 };
  if (option === 'multiple') return { unit: 'per_week', amount };
  if (option === 'fortnightly') return { unit: 'every_weeks', amount: 2 };
  if (option === 'interval') return { unit: 'every_weeks', amount };
  return { unit: option === 'unset' ? null : option, amount: null };
}

export default function TherapeuticFrequency({ assignmentId, frequency, onChange }) {
  const dialog = useRef(null);
  const trigger = useRef(null);
  const title = useId();
  const [edit, setEdit] = useState(null);
  const [error, setError] = useState('');
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const writes = useAgendaWrites();
  const key = 'frequency/' + assignmentId;
  const busy = !writes || writes.attempts.some(attempt => attempt.key === key);
  const editable = Number.isInteger(frequency.revision);
  const changed = edit && edit.revision !== frequency.revision;
  const withAmount = edit && ['multiple', 'interval'].includes(edit.option);

  return <div className="care-hero__fact care-hero__frequency">
    <Repeat2 size={25} aria-hidden="true" />
    <dl>
      <dt>Frecuencia terapéutica</dt>
      <dd>{frequencyLabel(frequency)}</dd>
    </dl>
    {editable && <>
      <button ref={trigger} type="button" className="care-button care-button--quiet" aria-label="Editar frecuencia terapéutica"
        disabled={busy} onClick={() => {
          setError('');
          setNeedsRefresh(false);
          setEdit({ option: optionFor(frequency), amount: frequency.amount ?? 2, revision: frequency.revision });
          dialog.current.showModal();
        }}><Pencil size={16} aria-hidden="true" /></button>
      <dialog ref={dialog} aria-labelledby={title} className="care-dialog agenda-operation-dialog"
        onClose={() => { setEdit(null); trigger.current?.focus(); }}>
        {edit && <form className="space-y-4" onSubmit={async event => {
          event.preventDefault();
          if (changed || busy || needsRefresh) return;
          setError('');
          try {
            if (await writes.send(key, '/admissions/consultations/' + assignmentId + '/set-frequency', {
              ...frequencyPayload(edit.option, Number(edit.amount)), expectedRevision: edit.revision,
            })) {
              dialog.current?.close();
              await onChange?.();
            }
          } catch (failure) {
            if (failure.agendaUncertain) dialog.current?.close();
            else setError(failure.message);
            if (failure.status === 409) setNeedsRefresh(true);
            if ([401, 403, 404].includes(failure.status)) {
              dialog.current?.close();
              await onChange?.();
            }
          }
        }}>
          <header className="agenda-dialog-header"><Repeat2 size={24} aria-hidden="true" /><div>
            <h3 id={title}>Frecuencia terapéutica</h3>
            <p className="care-muted">Registra la frecuencia prevista para esta atención. Las reservas se gestionan en Agenda.</p>
          </div></header>
          <div className="agenda-field">
            <label htmlFor={title + '-value'}>Frecuencia</label>
            <select id={title + '-value'} value={edit.option} onChange={event => {
              const option = event.target.value;
              setEdit({ ...edit, option, amount: option === 'interval' ? 3 : 2 });
            }}>
              {Object.entries(labels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </div>
          {withAmount && <label className="agenda-field">{edit.option === 'multiple' ? 'Consultas por semana' : 'Semanas entre consultas'}
            <input type="number" min={edit.option === 'multiple' ? 2 : 3}
              max={edit.option === 'multiple' ? 7 : 2147483647} value={edit.amount} required
              onChange={event => setEdit({ ...edit, amount: event.target.value })} />
          </label>}
          {changed && <p role="alert" className="care-feedback care-feedback--danger">La frecuencia cambió. Abre de nuevo el editor.</p>}
          {error && <p role="alert" className="care-feedback care-feedback--danger">{error}</p>}
          <div className="agenda-dialog-actions">
            <button type="button" className="care-button" onClick={() => dialog.current.close()}>Volver</button>
            {needsRefresh ? <button type="button" className="care-button care-button--primary" onClick={async () => {
              dialog.current?.close();
              await onChange?.();
            }}>Consultar frecuencia vigente</button>
              : <button type="submit" className="care-button care-button--primary" disabled={busy || changed}>Guardar frecuencia</button>}
          </div>
        </form>}
      </dialog>
    </>}
  </div>;
}
