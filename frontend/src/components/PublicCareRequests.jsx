import {useEffect, useRef, useState} from 'react';
import {Clock3, Search} from 'lucide-react';
import {useCareAction} from './useCareAction';
import {useCareRead} from './useCareRead';
import {useVisibleCareRefresh} from './useVisibleCareRefresh';
import {careRequestsChanged} from '../api/careRequests';
import {ProfessionalAvatar} from './professional/PublicProfile';
import {primary, secondary} from './professional/fields';
import {CareDisclosure} from './CareDisclosure';

const labels = {
  requested: 'Esperando respuesta del profesional',
  awaiting_confirmation: 'Esperando confirmación del paciente',
  completed: 'Vinculación completada',
  declined: 'Solicitud rechazada',
  cancelled: 'Solicitud cancelada',
  withdrawn: 'Aceptación retirada',
  expired: 'Solicitud vencida',
  invalidated: 'Solicitud no disponible',
};
const confirmations = {
  accept: ['Aceptar solicitud', 'Ofrecerás la vinculación con las condiciones mostradas. El paciente tendrá 7 días para confirmar. Puedes retirar tu aceptación mientras espera.'],
  confirm: ['Confirmar mi vinculación', 'Se completará el acuerdo. La admisión queda pendiente y podrás continuar con la entrevista inicial.'],
  decline: ['Rechazar solicitud', 'Se cerrará la solicitud y el paciente podrá consultar el estado en Mi atención.'],
  cancel: ['Cancelar solicitud', 'Se cerrará la solicitud y liberarás tu cupo. Se mantienen los plazos para solicitar al mismo profesional.'],
  withdraw: ['Retirar aceptación', 'Se cerrará la solicitud y el paciente ya no podrá confirmar la vinculación.'],
};
const terminalStatusByAction = {
  confirm: 'completed',
  decline: 'declined',
  cancel: 'cancelled',
  withdraw: 'withdrawn',
};
const deadline = new Intl.DateTimeFormat('es-MX', {dateStyle: 'medium', timeStyle: 'short'});
const isPending = status => status === 'requested' || status === 'awaiting_confirmation';

function RequestCard({item, professional, onChange, onAgreement, onNotice, now}) {
  const [decision, setDecision] = useState('');
  const [consented, setConsented] = useState(false);
  const [confirmedStatus, setConfirmedStatus] = useState(null);
  const dialog = useRef(null);
  const {act, busy, error} = useCareAction(() => {});
  const expires = Date.parse(item.expiresAt);
  const effectiveDeadline = Math.min(expires, Date.parse(item.coverageUntil ?? item.expiresAt));
  const status = confirmedStatus ?? (isPending(item.status) && effectiveDeadline <= now
    ? (expires <= effectiveDeadline ? 'expired' : 'invalidated') : item.status);
  const pending = isPending(status);
  const needsAction = professional ? status === 'requested' : status === 'awaiting_confirmation';
  const name = professional ? item.patientName || 'Solicitante' : item.professionalName;
  const label = needsAction && item.actionsAvailable
    ? professional ? 'Solicitud recibida: elige cómo responder' : 'Solicitud aceptada: confirma tu vinculación'
    : labels[status];
  const primaryAction = needsAction && item.actionsAvailable ? (professional ? 'accept' : 'confirm') : null;
  const terminalAction = pending && (!professional ? 'cancel' : status === 'awaiting_confirmation' ? 'withdraw' : 'decline');
  const consent = decision === 'accept' || decision === 'confirm';

  function open(action) {
    setDecision(action);
    setConsented(false);
    dialog.current.showModal();
  }

  async function submit(event) {
    event.preventDefault();
    if (consent && !consented) return;
    const success = await act('/care-requests/' + item.id + '/' + decision, {
      expectedVersion: item.version,
      ...(consent && {conditionsVersion: item.conditionsVersion, conditionsHash: item.conditionsHash}),
    });
    if (success) {
      setConfirmedStatus(terminalStatusByAction[decision] ?? null);
      dialog.current?.close();
      onNotice(decision === 'confirm' ? 'Vinculación completada. La admisión está pendiente.' : 'Solicitud actualizada.');
    }
    await onChange();
  }

  return <article className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
    <div className="flex items-start gap-3">
      <ProfessionalAvatar name={name}/>
      <div className="min-w-0">
        <p className={'text-sm font-semibold ' + (needsAction && item.actionsAvailable ? 'text-indigo-800' : 'text-slate-700')}>{label}</p>
        <h3 className="mt-1 break-words text-lg font-bold text-slate-950">{name}</h3>
        {pending && <p className="mt-2 flex items-start gap-1.5 text-sm text-slate-700">
          <Clock3 size={16} className="mt-0.5 shrink-0" aria-hidden="true"/>
          <span>{status === 'requested' ? 'Respuesta hasta el ' : 'Confirmación hasta el '}
            <time dateTime={item.expiresAt}>{deadline.format(expires)}</time></span>
        </p>}
      </div>
    </div>
    {pending && item.message && <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <h4 className="text-sm font-semibold text-slate-900">{professional ? 'Mensaje del paciente' : 'Tu mensaje'}</h4>
      <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-700">{item.message}</p>
    </div>}
    {pending && !item.actionsAvailable && <p className="text-sm text-slate-700">La vinculación está temporalmente pausada. El plazo sigue corriendo.</p>}
    {status === 'completed' && item.agreementId && <p className="text-sm text-slate-700">Consulta en la ficha los pasos pendientes de admisión.</p>}
    <div className="flex flex-wrap gap-2">
      {status === 'completed' && item.agreementId && <button className={primary} onClick={() => onAgreement(item.agreementId)}>Abrir ficha de atención</button>}
      {primaryAction && <button className={primary} disabled={busy} onClick={() => open(primaryAction)}>{confirmations[primaryAction][0]}</button>}
      {terminalAction && <button className={secondary} disabled={busy} onClick={() => open(terminalAction)}>{confirmations[terminalAction][0]}</button>}
    </div>
    <dialog ref={dialog} aria-labelledby={'decision-' + item.id}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl backdrop:bg-slate-950/45 sm:p-6"
      onCancel={event => {if (busy) event.preventDefault();}}>
      {decision && <form className="space-y-4" onSubmit={submit}>
        <h4 id={'decision-' + item.id} className="text-lg font-bold text-slate-950">{confirmations[decision][0]}</h4>
        <p className="text-sm leading-6 text-slate-700">{confirmations[decision][1]}</p>
        {consent && <>
          <p className="rounded-xl bg-indigo-50 p-3 text-sm leading-6 text-indigo-950">{item.conditionsText}</p>
          <label className="flex items-start gap-2 text-sm font-semibold text-slate-900">
            <input type="checkbox" className="mt-0.5 h-5 w-5 accent-indigo-700" checked={consented}
              disabled={busy} onChange={event => setConsented(event.target.checked)}/>
            Acepto las condiciones de vinculación mostradas.
          </label>
        </>}
        {error && <p role="alert" className="text-sm text-rose-900">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={secondary} disabled={busy} onClick={() => dialog.current.close()}>Volver</button>
          <button className={consent ? primary : secondary + ' text-rose-900'} disabled={busy || !pending || (consent && (!consented || !item.actionsAvailable))}>
            {busy ? 'Guardando…' : confirmations[decision][0]}
          </button>
        </div>
      </form>}
    </dialog>
  </article>;
}

export default function PublicCareRequests({professional, onAgreement, onChange}) {
  const requests = useCareRead('/care-requests');
  const [notice, setNotice] = useState('');
  const [now, setNow] = useState(() => Date.now());
  useVisibleCareRefresh(() => { if (!requests.loading) void requests.reload(true); });
  useEffect(() => {
    const current = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(current);
  }, []);

  async function changed() {
    await requests.reload(true);
    careRequestsChanged();
    if (onChange) await onChange();
  }

  const needsDecision = item => item.actionsAvailable && item.status === (professional ? 'requested' : 'awaiting_confirmation');
  const current = requests.data?.filter(item => isPending(item.status)).sort((a,b) =>
    Number(needsDecision(b)) - Number(needsDecision(a)) || Date.parse(a.expiresAt) - Date.parse(b.expiresAt)) ?? [];
  const links = requests.data?.filter(item => item.status === 'completed' && item.agreementId).slice(0, 1) ?? [];
  const history = requests.data?.filter(item => !isPending(item.status) && item.id !== links[0]?.id) ?? [];
  const cards = items => items.map(item => <RequestCard key={item.id}
    item={item} professional={professional} onChange={changed} onAgreement={onAgreement} now={now} onNotice={setNotice}/>);

  return <div className="space-y-4">
    {professional
      ? <p className="max-w-xl text-sm text-slate-700">Revisa las solicitudes del directorio y responde antes del plazo indicado.</p>
      : <a className={secondary} href="/directorio"><Search aria-hidden="true" size={17}/> Explorar el directorio</a>}
    {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-950">{notice}</p>}
    {requests.error ? <div className="space-y-2 rounded-xl bg-rose-50 p-3">
      <p role="alert" className="text-sm text-rose-900">{requests.error}</p>
      <button className={secondary} onClick={() => requests.reload()}>Reintentar</button>
    </div> : requests.loading && !requests.data
      ? <p role="status" className="text-sm text-slate-700">Consultando solicitudes…</p>
      : <>{current.length ? <div className="grid gap-3 lg:grid-cols-2">{cards(current)}</div>
        : <p className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-700">No tienes solicitudes en curso.</p>}
      {links.length > 0 && <div className="grid gap-3 lg:grid-cols-2">{cards(links)}</div>}
      {history.length > 0 && <CareDisclosure label="Historial de solicitudes">
        <div className="grid gap-3 lg:grid-cols-2">{cards(history)}</div>
      </CareDisclosure>}
      </>}
  </div>;
}
