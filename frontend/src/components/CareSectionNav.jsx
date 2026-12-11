import { CalendarDays, ClipboardList, FileText, FolderOpen } from 'lucide-react';

const sections = [
  ['summary', 'Resumen', ClipboardList],
  ['notes', 'Notas', FileText],
  ['appointments', 'Citas', CalendarDays],
  ['documents', 'Documentos', FolderOpen],
];

export default function CareSectionNav({ group, professional, selected, onSelect, includeDocuments = true }) {
  const views = sections.filter(([view]) => (professional || view !== 'notes') && (includeDocuments || view !== 'documents'));
  const current = views.findIndex(([view]) => view === selected);

  function moveFocus(event, index) {
    const last = views.length - 1;
    const next = {
      ArrowLeft: (index + last) % views.length, ArrowRight: (index + 1) % views.length,
      Home: 0, End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    event.currentTarget.parentElement.querySelectorAll('[role="tab"]')[next]?.focus();
  }

  return <div className="care-nav">
    <div className="care-nav__tabs" role="tablist" aria-label="Secciones de esta atención"
      style={{ '--tab-count': views.length, '--tab-index': current }}>
      {views.map(([view, label, icon], index) => {
        const Icon = icon;
        return <button key={view} id={group + '-tab-' + view}
          role="tab" type="button" aria-controls={group + '-' + view} aria-selected={view === selected}
          tabIndex={view === selected ? 0 : -1} onKeyDown={event => moveFocus(event, index)}
          onClick={() => onSelect(view, false)}>
          <Icon size={21} strokeWidth={1.8} aria-hidden="true" /> {label}
        </button>;
      })}
    </div>
  </div>;
}

export function CareView({ group, name, selected, children }) {
  return <section id={group + '-' + name} role="tabpanel" aria-labelledby={group + '-tab-' + name}
    tabIndex={0} hidden={selected !== name} className="care-view">
    {children}
  </section>;
}
