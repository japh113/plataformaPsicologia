import {primary} from './professional/fields';

export default function PublicCareRequestNotice({professional, count, onOpen}) {
  if (!count) return null;
  const caption = professional
    ? count === 1 ? 'Tienes una solicitud por responder' : 'Tienes solicitudes por responder'
    : 'Una solicitud espera que confirmes tu vinculación';
  return <section className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
    <h2 className="font-semibold text-slate-900">{caption}</h2>
    <button type="button" onClick={onOpen} className={primary}>
      {professional ? 'Responder solicitudes' : 'Revisar mi solicitud'}
    </button>
  </section>;
}
