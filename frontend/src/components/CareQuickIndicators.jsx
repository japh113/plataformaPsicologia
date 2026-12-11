import { useEffect, useId, useRef, useState } from 'react';
import { CalendarClock, Check, ChevronDown, ChevronRight, ClipboardList, UsersRound } from 'lucide-react';
import { careQuickGroups, careQuickLabels } from '../utils/careQuickFilters';

const icons = { status: UsersRound, documentation: ClipboardList, appointment: CalendarClock };

export default function CareQuickIndicators({ filters, onFilter, counts }) {
  const scope = useId();
  const grid = useRef(null);
  const [choices, setChoices] = useState({});
  const [open, setOpen] = useState(null);

  useEffect(() => {
    if (!open) return;
    const menu = document.getElementById(scope + open);
    menu?.querySelector('[aria-checked="true"]')?.focus();
    const closeOutside = event => {
      if (!grid.current?.contains(event.target)) setOpen(null);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open, scope]);

  const closeMenu = id => {
    setOpen(null);
    document.getElementById(scope + id + '-trigger')?.focus();
  };
  const handleMenuKey = (event, id) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeMenu(id);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const items = Array.from(event.currentTarget.querySelectorAll('[role="menuitemradio"]'));
    const index = items.indexOf(document.activeElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
      : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  };

  return <section ref={grid} aria-label="Indicadores de atención" className="app-card-grid care-indicators">
    {careQuickGroups.map(({ id, label, options }) => {
      const Icon = icons[id];
      const criterion = choices[id] ?? options[0][0];
      const text = careQuickLabels[criterion];
      const count = counts[criterion];
      const selected = filters[id] === criterion;
      return <div key={id} className="care-indicator" data-tone={id} data-selected={selected}
        onBlur={event => { if (open === id && !event.currentTarget.contains(event.relatedTarget)) setOpen(null); }}>
        <button type="button" className="care-indicator__body" aria-pressed={selected} aria-label={text}
          aria-describedby={scope + id + '-count'} onClick={() => { setOpen(null); onFilter(id, selected ? null : criterion); }}>
          <span className="care-indicator__icon"><Icon size={23} aria-hidden="true" /></span>
          <strong>{text}</strong>
          <span id={scope + id + '-count'} className="care-indicator__count">
            <span aria-hidden="true">{count ?? '—'}</span>
            <span className="sr-only">{count === null ? 'Conteo por confirmar' : count === 1 ? '1 atención' : count + ' atenciones'}</span>
          </span>
          <span className="care-indicator__action" aria-hidden="true">
            {selected ? 'Quitar filtro' : 'Ver atenciones'}
            {selected ? <Check size={16} /> : <ChevronRight size={16} />}
          </span>
        </button>
        <button id={scope + id + '-trigger'} type="button" className="care-indicator__trigger"
          aria-label={'Opciones de ' + label.toLocaleLowerCase('es-MX')} aria-haspopup="menu"
          aria-controls={open === id ? scope + id : undefined} aria-expanded={open === id}
          onClick={() => setOpen(open === id ? null : id)}
          onKeyDown={event => {
            if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(id); }
            if (event.key === 'Escape' && open === id) { event.preventDefault(); closeMenu(id); }
          }}>
          <ChevronDown size={19} aria-hidden="true" />
        </button>
        {open === id && <div id={scope + id} className="care-indicator__menu" role="menu" aria-label={label}
          onKeyDown={event => handleMenuKey(event, id)}>
          {options.map(([key, option]) => <button key={key} type="button" role="menuitemradio"
            aria-checked={criterion === key} tabIndex={-1} onClick={() => {
              setChoices(previous => ({ ...previous, [id]: key }));
              onFilter(id, key);
              closeMenu(id);
            }}>
            <span>{option}</span>
            {criterion === key && <span aria-hidden="true" className="care-indicator__check">✓</span>}
          </button>)}
        </div>}
      </div>;
    })}
  </section>;
}
