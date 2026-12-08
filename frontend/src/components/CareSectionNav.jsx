import { useState } from 'react';
import { CalendarDays, FolderOpen, LayoutDashboard } from 'lucide-react';

const sections = [
  ['summary', 'Resumen', LayoutDashboard],
  ['activity', 'Citas y actividad', CalendarDays],
  ['documents', 'Documentos', FolderOpen],
];

export default function CareSectionNav({ group }) {
  const [current, setCurrent] = useState('summary');

  return <nav aria-label="Secciones de esta atención" className="care-nav">
    {sections.map(([section, label, icon]) => {
      const Icon = icon;
      const id = group + '-' + section;
      return <a key={section} href={'#' + id} aria-current={section === current ? 'location' : undefined} onClick={event => {
        const target = document.getElementById(id);
        if (!target || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        setCurrent(section);
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: 'start',
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        });
      }}><Icon size={17} aria-hidden="true" /> {label}</a>;
    })}
  </nav>;
}
