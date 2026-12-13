import { createElement } from 'react';
import { CalendarClock, CalendarDays, CalendarX, Clock3, Plus, Trash2 } from 'lucide-react';
import { TemporalDatePicker, TemporalSelect } from './TemporalPicker';
import InlineNotice from './shared/InlineNotice';
import { formatBlockedRangeLabel, formatExceptionDate, weekdayLabels } from '../screens/appointmentsScreen.helpers';

const intentions = [
  ['day', 'Bloquear un día', 'No atender durante una fecha específica.', CalendarX],
  ['range', 'Bloquear varios días', 'Vacaciones, congresos o períodos de ausencia.', CalendarDays],
  ['special', 'Establecer un horario especial', 'Reemplaza el horario semanal solo en esa fecha.', CalendarClock],
];

function ScheduleBlocks({ blocks, options, busy, onAdd, onChange, onRemove }) {
  return <fieldset disabled={busy} className="agenda-schedule-blocks">
    {blocks.map((block, index) => <div key={block.id} className="agenda-time-block">
      <TemporalSelect label={'Inicio del bloque ' + (index + 1)} value={block.startTime} options={options.start} icon={Clock3}
        onChange={value => onChange(block.id, 'startTime', value)} />
      <TemporalSelect label={'Fin del bloque ' + (index + 1)} value={block.endTime} options={options.end} icon={Clock3}
        onChange={value => onChange(block.id, 'endTime', value)} />
      <button type="button" className="care-button care-button--quiet agenda-remove-block" aria-label={'Eliminar bloque ' + (index + 1)}
        onClick={() => onRemove(block.id)}><Trash2 size={16} aria-hidden="true" /></button>
    </div>)}
    <button type="button" className="care-button care-button--quiet" onClick={onAdd}><Plus size={16} aria-hidden="true" />Agregar horario</button>
  </fieldset>;
}

export function WeeklySchedule({ entries, options, busy, notice, onBack, onSave, onAdd, onChange, onRemove }) {
  return <div className="space-y-3">
    {notice && <div role="alert">{notice}</div>}
    {[...entries.slice(1), ...entries.slice(0, 1)].map(({ weekday, blocks }) => <section key={weekday} className="agenda-day-schedule" aria-label={weekdayLabels[weekday]}>
      <div className="agenda-schedule-heading"><h4>{weekdayLabels[weekday]}</h4>
        <span>{blocks.length === 0 ? 'Sin disponibilidad' : blocks.length === 1 ? '1 bloque' : blocks.length + ' bloques'}</span>
      </div>
      <ScheduleBlocks blocks={blocks} options={options} busy={busy} onAdd={() => onAdd(weekday)}
        onChange={(...args) => onChange(weekday, ...args)} onRemove={id => onRemove(weekday, id)} />
    </section>)}
    <div className="agenda-dialog-actions agenda-weekly-actions">
      <button type="button" className="care-button" onClick={onBack} disabled={busy}>Volver</button>
      <button type="button" className="care-button care-button--primary" onClick={onSave} disabled={busy}>{busy ? 'Guardando…' : 'Guardar cambios'}</button>
    </div>
  </div>;
}

export function ScheduleExceptions({ intention, onIntention, options, busy, notice, onBack, form, rangeForm,
  rangeDays, editingDate, editingRange, onDate, onRangeDate, onAdd, onChange, onRemove, onSaveDate, onSaveRange,
  blockedRanges, specialDays, onEditDate, onEditRange, onDeleteDate, onDeleteRange, onResetDate, onResetRange,
  confirmation, onCancelConfirmation }) {
  if (confirmation) return <section className="space-y-3">
    {notice && <div role="alert">{notice}</div>}
    <InlineNotice tone="warning" title={confirmation.title} message={confirmation.description} />
    <div className="agenda-dialog-actions">
      <button type="button" className="care-button" onClick={onCancelConfirmation}>Volver</button>
      <button type="button" className="care-button care-button--primary" disabled={busy} onClick={confirmation.onConfirm}>{confirmation.confirmLabel}</button>
    </div>
  </section>;
  const multi = intention === 'range';
  const special = intention === 'special';
  const editing = multi ? editingRange : editingDate;
  const submit = multi ? (editing ? 'Guardar período' : 'Bloquear período') : special ? 'Guardar horario especial' : 'Bloquear día';
  return <div className="space-y-4">
    {notice && <div role="alert">{notice}</div>}
    <fieldset className="agenda-exception-intentions" disabled={busy}>
      <legend className="font-semibold">¿Qué necesitas hacer?</legend>
      {intentions.map(([value, label, description, Icon]) => <label key={value} data-selected={intention === value}>
        <input type="radio" name="agenda-exception-intention" checked={intention === value} onChange={() => onIntention(value)} />
        {createElement(Icon, { size: 18, 'aria-hidden': true })}<span><strong>{label}</strong><small>{description}</small></span>
      </label>)}
    </fieldset>
    <form className="space-y-4" onSubmit={multi ? onSaveRange : onSaveDate}>
      {editing && <p className="care-muted text-sm">Editando {multi ? formatBlockedRangeLabel(editing) : formatExceptionDate(editing)}.
        <button type="button" className="care-button care-button--quiet" onClick={multi ? onResetRange : onResetDate} disabled={busy}>Cancelar edición</button>
      </p>}
      <fieldset disabled={busy} className="space-y-3">
        {multi ? <>
          <div className="agenda-exception-range">
            <TemporalDatePicker label="Fecha de inicio" value={rangeForm.startDate} onChange={value => onRangeDate('startDate', value)} />
            <TemporalDatePicker label="Fecha de fin" value={rangeForm.endDate} onChange={value => onRangeDate('endDate', value)} />
          </div>
          <p className="care-muted text-sm">{rangeDays ? rangeDays + (rangeDays === 1 ? ' día completo' : ' días completos') : 'Selecciona un rango válido.'}</p>
        </> : <>
          <TemporalDatePicker label="Fecha" value={form.date} onChange={onDate} />
          {special && <ScheduleBlocks blocks={form.blocks} options={options} busy={busy} onAdd={onAdd} onChange={onChange} onRemove={onRemove} />}
        </>}
      </fieldset>
      <p className="care-empty text-sm">Antes de guardar, se comprobará que las citas confirmadas conserven su cobertura.</p>
      <div className="agenda-dialog-actions">
        <button type="button" className="care-button" onClick={onBack} disabled={busy}>Volver</button>
        <button type="submit" className="care-button care-button--primary" disabled={busy || (multi ? !rangeDays : !form.date)}>
          {busy ? 'Guardando…' : submit}
        </button>
      </div>
    </form>
    <section className="space-y-2" aria-label="Fechas configuradas">
      <h4 className="font-semibold">Fechas configuradas</h4>
      {blockedRanges.map(range => <div key={range.startDate} className="agenda-schedule-heading agenda-day-schedule">
        <div><strong>{formatBlockedRangeLabel(range)}</strong><p className="care-muted text-sm">{range.dayCount === 1 ? 'Día bloqueado' : range.dayCount + ' días bloqueados'}</p></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="care-button" onClick={() => onEditRange(range)} disabled={busy}>Editar</button>
          <button type="button" className="care-button care-button--quiet" onClick={() => onDeleteRange(range)} disabled={busy}>Desbloquear</button>
        </div>
      </div>)}
      {specialDays.map(exception => <div key={exception.date} className="agenda-schedule-heading agenda-day-schedule">
        <div><strong>{formatExceptionDate(exception.date)}</strong>
          <p className="care-muted text-sm">{exception.blocks.map(block => block.startTime.slice(0, 5) + '–' + block.endTime.slice(0, 5)).join(' · ')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="care-button" onClick={() => onEditDate(exception)} disabled={busy}>Editar</button>
          <button type="button" className="care-button care-button--quiet" onClick={() => onDeleteDate(exception.date)} disabled={busy}>Eliminar</button>
        </div>
      </div>)}
      {!blockedRanges.length && !specialDays.length && <p className="care-muted text-sm">Todavía no hay fechas configuradas.</p>}
    </section>
  </div>;
}
