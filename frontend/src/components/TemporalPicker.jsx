import { useId, useLayoutEffect, useRef, useState } from 'react';
import { CalendarDays, CalendarRange, Check, ChevronDown, ChevronLeft, ChevronRight, UserRound } from 'lucide-react';
import { adjacentMonth, agendaDate, agendaMonthLabel, agendaShortDate, agendaToday, monthRange } from './episodeWorkspaceDates';
import { calendarWeeks, dateInMonth, shiftCivilDay } from './temporalPickerDates';

function Picker({ label, value, placeholder, icon, panelRole, invalid, viewportOnly, compact, children }) {
  const Icon = icon;
  const id = useId();
  const trigger = useRef(null);
  const panel = useRef(null);
  const [open, setOpen] = useState(false);

  function close() {
    if (panel.current?.matches(':popover-open')) panel.current.hidePopover();
    trigger.current?.focus({ preventScroll: true });
  }

  useLayoutEffect(() => {
    if (!open) return;
    const element = panel.current;
    const anchor = trigger.current;
    const gap = 8;

    const position = () => {
      const bounds = anchor.getBoundingClientRect();
      const viewport = document.documentElement;
      const visible = window.visualViewport;
      const modal = viewportOnly ? null : anchor.closest('dialog[open]')?.getBoundingClientRect();
      const left = Math.max(visible?.offsetLeft ?? 0, modal?.left ?? 0);
      const top = Math.max(visible?.offsetTop ?? 0, modal?.top ?? 0);
      const right = Math.min((visible?.offsetLeft ?? 0) + (visible?.width ?? viewport.clientWidth), modal?.right ?? viewport.clientWidth);
      const bottom = Math.min((visible?.offsetTop ?? 0) + (visible?.height ?? viewport.clientHeight), modal?.bottom ?? viewport.clientHeight);
      const above = bounds.top - top - gap * 2;
      const below = bottom - bounds.bottom - gap * 2;
      const useAbove = below < element.scrollHeight && above > below;

      element.style.maxWidth = Math.max(0, right - left - gap * 2) + 'px';
      element.style.maxHeight = Math.max(0, useAbove ? above : below) + 'px';
      element.style.top = useAbove ? 'auto' : bounds.bottom + gap + 'px';
      element.style.bottom = useAbove ? viewport.clientHeight - bounds.top + gap + 'px' : 'auto';
      element.style.left = Math.max(left + gap, Math.min(bounds.left, right - element.offsetWidth - gap)) + 'px';
    };

    position();
    element.querySelector('[data-picker-focus="true"]')?.focus();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    window.visualViewport?.addEventListener('resize', position);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      window.visualViewport?.removeEventListener('resize', position);
    };
  }, [open, viewportOnly]);

  return <div className="care-temporal-field">
    <span className={compact ? 'sr-only' : undefined} id={id + '-label'}>{label}</span>
    <button ref={trigger} className="care-temporal-trigger" type="button" popoverTarget={id}
      aria-labelledby={id + '-label' + (!compact || value ? ' ' + id + '-value' : '')} aria-haspopup={panelRole} aria-expanded={open}
      aria-controls={id} aria-invalid={invalid || undefined}
      onKeyDown={event => {
        if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
          event.preventDefault();
          event.currentTarget.click();
        }
      }}>
      <Icon size={18} aria-hidden="true" />
      <span id={id + '-value'}>{value || placeholder}</span>
      <ChevronDown size={16} aria-hidden="true" />
    </button>
    <div ref={panel} className="care-temporal-panel" id={id} popover="auto" role={panelRole}
      aria-labelledby={id + '-label'} onToggle={event => setOpen(event.currentTarget.matches(':popover-open'))}
      onBlur={event => {
        if (event.relatedTarget && event.relatedTarget !== trigger.current && !event.currentTarget.contains(event.relatedTarget)
          && event.currentTarget.matches(':popover-open')) event.currentTarget.hidePopover();
      }}
      onClick={event => { if (event.target.closest('[data-picker-commit]')) close(); }}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}>
      {open && children}
    </div>
  </div>;
}

function focusOption(event, columns, selector) {
  const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns };
  if (!(event.key in steps) && event.key !== 'Home' && event.key !== 'End') return;
  const items = [...event.currentTarget.querySelectorAll(selector)];
  const index = items.indexOf(document.activeElement);
  if (index < 0) return;
  event.preventDefault();
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : index + steps[event.key];
  items[Math.max(0, Math.min(next, items.length - 1))]?.focus();
}

export function TemporalSelect({ label, value, options, onChange, icon = CalendarRange }) {
  return <Picker label={label} value={options.find(([id]) => id === value)?.[1]} icon={icon} panelRole="listbox">
    <div className="care-temporal-options" onKeyDown={event => focusOption(event, 1, '[role="option"]')}>
      {options.map(([id, title]) => <button key={id} className="care-temporal-option" role="option"
        type="button" aria-selected={id === value} tabIndex={id === value ? 0 : -1} data-picker-focus={id === value}
        data-picker-commit onClick={() => { if (id !== value) onChange(id); }}>
        {title}{id === value && <Check size={16} aria-hidden="true" />}
      </button>)}
    </div>
  </Picker>;
}

function PatientOptions({ options, value, onChange }) {
  const [query, setQuery] = useState('');
  const normalize = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es-MX');
  const results = options.filter(([, name]) => normalize(name).includes(normalize(query.trim())));
  return <>
    {options.length > 6 && <input className="care-control agenda-patient-search" aria-label="Buscar paciente" placeholder="Buscar por nombre"
      value={query} onChange={event => setQuery(event.target.value)} data-picker-focus="true"
      onKeyDown={event => { if (event.key === 'ArrowDown') event.currentTarget.nextElementSibling?.querySelector('button')?.focus(); }} />}
    <div className="care-temporal-options" role="listbox" aria-label="Pacientes disponibles" onKeyDown={event => focusOption(event, 1, '[role="option"]')}>
      {results.map(([id, name], index) => <button key={id} type="button" className="care-temporal-option" role="option"
        aria-selected={id === value} tabIndex={id === value || index === 0 ? 0 : -1}
        data-picker-focus={options.length <= 6 && (value ? id === value : index === 0)} data-picker-commit
        onClick={() => onChange(id)}><UserRound size={16} aria-hidden="true" /> <span>{name}</span>{id === value && <Check size={16} aria-hidden="true" />}</button>)}
    </div>
    {!results.length && <p className="care-empty" role="status">Sin coincidencias.</p>}
  </>;
}

export function PatientPicker({ value, options, onChange }) {
  return <Picker label="Paciente" value={options.find(([id]) => id === value)?.[1]} placeholder="Seleccionar paciente"
    icon={UserRound} panelRole="dialog" viewportOnly>
    <PatientOptions options={options} value={value} onChange={onChange} />
  </Picker>;
}

const monthNames = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const weekdays = [
  ['Lu', 'lunes'], ['Ma', 'martes'], ['Mi', 'miércoles'], ['Ju', 'jueves'],
  ['Vi', 'viernes'], ['Sá', 'sábado'], ['Do', 'domingo'],
];
const monthAt = (year, index) => String(year).padStart(4, '0') + '-' + String(index + 1).padStart(2, '0');

function MonthButtons({ date, today, value, select, commit }) {
  const current = Number(date.slice(5, 7)) - 1;
  const [focusedMonth, setFocusedMonth] = useState(current);
  const [yearText, setYearText] = useState(String(Number(date.slice(0, 4))));
  const year = Number(yearText);
  const valid = /^\d{1,4}$/.test(yearText) && year >= 1 && year <= 9999;

  return <>
    <div className="care-calendar-nav">
      <button type="button" className="care-calendar-arrow" aria-label="Año anterior" disabled={!valid || year === 1}
        onClick={() => setYearText(String(year - 1))}><ChevronLeft size={18} aria-hidden="true" /></button>
      <label className="care-calendar-year">Año
        <input className="care-control" type="text" inputMode="numeric" maxLength={4} value={yearText}
          aria-invalid={!valid || undefined} onChange={event => setYearText(event.target.value)} />
      </label>
      <button type="button" className="care-calendar-arrow" aria-label="Año siguiente" disabled={!valid || year === 9999}
        onClick={() => setYearText(String(year + 1))}><ChevronRight size={18} aria-hidden="true" /></button>
    </div>
    {!valid && <p className="care-calendar-feedback" role="status">Escribe un año entre 1 y 9999.</p>}
    <div className="care-calendar-months" onKeyDown={event => focusOption(event, 4, 'button:not(:disabled)')}>
      {monthNames.map((name, index) => {
        const month = monthAt(year, index);
        return <button type="button" key={name} className="care-calendar-cell"
          aria-label={valid ? agendaMonthLabel(month) : name}
          aria-pressed={month === value} aria-current={month === today.slice(0, 7) ? 'date' : undefined}
          data-picker-focus={index === focusedMonth} tabIndex={index === focusedMonth ? 0 : -1} disabled={!valid}
          data-picker-commit={commit || undefined} onFocus={() => setFocusedMonth(index)} onClick={() => select(month)}>
          {name}
        </button>;
      })}
    </div>
  </>;
}

function CalendarDaysGrid({ date, today, value, move, select }) {
  const month = date.slice(0, 7);

  function handleKey(event) {
    if (!event.target.matches('button')) return;
    const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    let next;
    if (offset) next = shiftCivilDay(date, offset);
    else if (event.key === 'PageUp' || event.key === 'PageDown') {
      const target = adjacentMonth(month, (event.key === 'PageUp' ? -1 : 1) * (event.shiftKey ? 12 : 1));
      if (target) next = dateInMonth(target, Number(date.slice(-2)));
    } else if (event.key === 'Home' || event.key === 'End') {
      const weekDay = (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7;
      next = shiftCivilDay(date, event.key === 'Home' ? -weekDay : 6 - weekDay);
    } else return;
    event.preventDefault();
    if (next && next !== date) move(next, true);
  }

  return <table role="grid" aria-label={agendaMonthLabel(month)} className="care-calendar-days" onKeyDown={handleKey}>
    <thead><tr>{weekdays.map(([short, name]) => <th key={name} scope="col" abbr={name}>{short}</th>)}</tr></thead>
    <tbody>{calendarWeeks(month).map((week, index) => <tr key={index}>{week.map((day, weekday) =>
      <td key={weekday} aria-selected={day ? day === value : undefined}>
        {day && <button type="button" className="care-calendar-cell" aria-label={agendaDate(day)}
          aria-current={day === today ? 'date' : undefined} tabIndex={day === date ? 0 : -1}
          data-picker-focus={day === date} data-selected={day === value} data-picker-commit onClick={() => select(day)}>
          {Number(day.slice(-2))}
        </button>}
      </td>)}</tr>)}</tbody>
  </table>;
}

function CalendarPanel({ value, monthOnly, select }) {
  const today = agendaToday();
  const [date, setDate] = useState(() => value ? monthOnly ? value + '-01' : value : today);
  const [monthView, setMonthView] = useState(monthOnly);
  const focusGrid = useRef(null);
  const ref = useRef(null);
  const month = date.slice(0, 7);
  const previous = adjacentMonth(month, -1);
  const next = adjacentMonth(month, 1);
  const day = Number(date.slice(-2));

  useLayoutEffect(() => {
    if (!focusGrid.current) return;
    ref.current?.querySelector('[data-picker-focus="true"]')?.focus();
    focusGrid.current = false;
  }, [date, monthView]);

  function move(nextDate, focus = false) {
    focusGrid.current = focus;
    setDate(nextDate);
  }

  return <div ref={ref} className="care-calendar">
    {monthView ? <MonthButtons date={date} today={today} value={monthOnly ? value : month} commit={monthOnly} select={selected => {
      if (monthOnly) select(selected);
      else { move(dateInMonth(selected, day), true); setMonthView(false); }
    }} /> : <>
      <div className="care-calendar-nav">
        <button type="button" className="care-calendar-arrow" aria-label="Mes anterior" disabled={!previous}
          onClick={() => move(dateInMonth(previous, day))}><ChevronLeft size={18} aria-hidden="true" /></button>
        <button type="button" className="care-calendar-caption" aria-label={'Cambiar mes y año, ' + agendaMonthLabel(month)}
          onClick={() => { focusGrid.current = true; setMonthView(true); }}>
          {agendaMonthLabel(month)}<ChevronDown size={15} aria-hidden="true" />
        </button>
        <button type="button" className="care-calendar-arrow" aria-label="Mes siguiente" disabled={!next}
          onClick={() => move(dateInMonth(next, day))}><ChevronRight size={18} aria-hidden="true" /></button>
      </div>
      <CalendarDaysGrid date={date} today={today} value={value} move={move} select={select} />
    </>}
    <div className="care-calendar-footer">
      <button type="button" className="care-text-action" data-picker-commit onClick={() => select('')}>Limpiar</button>
      <button type="button" className="care-text-action" data-picker-commit onClick={() => select(monthOnly ? today.slice(0, 7) : today)}>
        {monthOnly ? 'Este mes' : 'Hoy'}
      </button>
    </div>
  </div>;
}

export function TemporalDatePicker({ label, value, onChange, monthOnly = false, invalid, compact }) {
  const display = value && (monthOnly ? monthRange(value) && agendaMonthLabel(value) : agendaShortDate(value));
  return <Picker label={label} value={display} placeholder={monthOnly ? 'Elegir mes' : 'Elegir fecha'}
    icon={CalendarDays} panelRole="dialog" invalid={invalid} compact={compact}>
    <CalendarPanel value={value} monthOnly={monthOnly} select={next => { if (next !== value) onChange(next); }} />
  </Picker>;
}

export function InlineDatePicker({ label, value, onChange }) {
  const id = useId();
  const trigger = useRef(null);
  const panel = useRef(null);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    if (open) panel.current?.querySelector('[data-picker-focus="true"]')?.focus({ preventScroll: true });
  }, [open]);
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  return <div className="care-temporal-field agenda-inline-calendar">
    <span id={id + '-label'}>{label}</span>
    <button ref={trigger} type="button" className="care-temporal-trigger" aria-expanded={open} aria-controls={id}
      aria-labelledby={id + '-label ' + id + '-date'} onClick={() => setOpen(previous => !previous)}>
      <CalendarDays size={18} aria-hidden="true" /><span id={id + '-date'}>{value ? agendaShortDate(value) : 'Elegir fecha'}</span><ChevronDown size={16} aria-hidden="true" />
    </button>
    <div id={id} role="region" aria-labelledby={id + '-label'} hidden={!open} ref={panel} onKeyDown={event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      close();
    }}>
      {open && <CalendarPanel value={value} select={next => { if (next !== value) onChange(next); close(); }} />}
    </div>
  </div>;
}
