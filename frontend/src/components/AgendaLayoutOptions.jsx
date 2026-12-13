import { useId, useLayoutEffect, useRef, useState } from 'react';
import { LayoutGrid } from 'lucide-react';

const layouts = [
  ['wide', 'Vista amplia', 'Calendario completo y citas debajo.'],
  ['workspace', 'Vista con panel lateral', 'Calendario y citas en paralelo cuando hay espacio.'],
];

export function AgendaLayoutOptions({ layout, onLayout, previews = false }) {
  const group = useId();
  return <fieldset className={previews ? 'agenda-layout-options agenda-layout-options--previews' : 'agenda-layout-options'}>
    <legend className="font-semibold">Diseño del calendario</legend>
    {layouts.map(([key, label, description]) => <label key={key}>
      {previews && <span className="agenda-layout-preview" data-layout={key} aria-hidden="true">
        <span className="agenda-layout-preview__header" />
        <span className="agenda-layout-preview__calendar"><i /><i /><i /><i /><i /></span>
        <span className="agenda-layout-preview__list"><i /><i /><i /></span>
      </span>}
      <span className="agenda-layout-option-text">
        <input type="radio" name={group} checked={layout === key} onChange={() => onLayout(key)} />
        <span><strong>{label}</strong><small>{description}</small></span>
      </span>
    </label>)}
  </fieldset>;
}

export function PatientAgendaLayout({ layout, onLayout }) {
  const [open, setOpen] = useState(false);
  const dialog = useRef(null);
  const trigger = useRef(null);
  const title = useId();
  useLayoutEffect(() => { if (open) dialog.current.showModal(); }, [open]);
  return <>
    <button ref={trigger} type="button" className="care-button" onClick={() => setOpen(true)}>
      <LayoutGrid size={17} aria-hidden="true" /> Diseño de vista
    </button>
    {open && <dialog ref={dialog} aria-labelledby={title} className="care-dialog agenda-operation-dialog space-y-4"
      onClose={() => { setOpen(false); trigger.current?.focus(); }}>
      <h3 id={title} className="text-lg font-bold">Diseño de vista</h3>
      <AgendaLayoutOptions layout={layout} onLayout={onLayout} previews />
      <div className="agenda-dialog-actions"><button type="button" className="care-button" onClick={() => dialog.current.close()}>Cerrar</button></div>
    </dialog>}
  </>;
}
