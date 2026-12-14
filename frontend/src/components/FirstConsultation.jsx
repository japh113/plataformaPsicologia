import { firstAppointmentStatus } from '../mappers/appointments';
import { useCallback, useEffect, useRef, useState } from 'react';
import FirstBooking from './FirstBooking';
import { useAgendaWrites } from './useAgendaWrites';
import EpisodeBookingForm from './EpisodeBookingForm';
import { appointmentZoneLabel } from './episodeWorkspaceDates';
import EpisodeWorkspace from './EpisodeWorkspace';
import SessionDocumentation from './SessionDocumentation';
import { isTransientCareRead } from './careReadFailure';
import { EpisodeAppointmentActions } from './EpisodeAppointmentActions';
import { createPortal } from 'react-dom';
import { CareDisclosure, SensitiveAction } from './CareDisclosure';
import { apiRequest } from '../api/client';
import { useCareRead } from './useCareRead';
import { useVisibleCareRefresh } from './useVisibleCareRefresh';
import { episodeTitle } from './individualCareState';

const button = 'rounded-lg bg-indigo-700 px-4 py-2 text-white disabled:opacity-50';
const field = 'rounded-lg border border-slate-300 p-2';
const statusLabels = { prepared: 'Preparado', active: 'Activo', withdrawn: 'Acceso clínico retirado' };
const hours = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, '0') + ':00');

function confirmationFor(detail, professional) {
  if (detail?.status !== 'prepared' || !detail.documentVersion) return null;
  let operation, payload;
  if (professional && !detail.sufficiencyId) {
    operation = 'sufficiency';
    payload = { assignmentVersion: detail.admissionVersion, documentVersion: detail.documentVersion, criteriaVersion: detail.criteriaVersion };
  } else if (!professional && detail.sufficiencyId && !detail.consentAccepted && !detail.consentId) {
    operation = 'consent';
    payload = { sufficiencyId: detail.sufficiencyId, consentVersion: detail.consentVersion, consentHash: detail.consentHash };
  } else {
    return null;
  }
  const key = JSON.stringify([operation, detail.id, detail.episodeId, detail.professionalName, detail.admissionVersion,
    detail.documentVersion, detail.criteriaVersion, detail.consentTerms, payload]);
  return { key, operation, payload };
}

function waitingForPatient(detail, professional) {
  return professional && !detail.consentAccepted && !detail.consentId;
}

export function ConsultationDetail({ assignmentId, professional, onRefresh, revision, onDetail, onUnavailable, contextual = false, managementTarget, treatmentTermsTarget, assignmentVersion, overview, workspaceNavigation, contextVerified = true }) {
  const [read, setRead] = useState(null);
  const detail = read?.revision === revision && (assignmentVersion === undefined || read?.data.admissionVersion === assignmentVersion)
    ? read?.data : null;
  const [documentAppointment, setDocumentAppointment] = useState(null);
  const [documentRevision, setDocumentRevision] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [confirmation, setConfirmation] = useState(null);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [openBooking, setOpenBooking] = useState(false);
  const [note, setNote] = useState('');
  const generation = useRef(0);
  const checking = useRef(false);
  const bookingAttempt = useRef(null);
  const agendaWrites = useAgendaWrites();
  const bookingKey = 'book/' + assignmentId;
  const [uncertainBooking, setUncertainBooking] = useState(null);
  const path = '/admissions/consultations/' + assignmentId;
  const displayed = confirmationFor(detail, professional);
  const confirmed = Boolean(confirmation && confirmation.key === displayed?.key);
  const invalidate = useCallback(() => { generation.current++; }, []);

  const load = useCallback(async current => {
    const response = await apiRequest(path);
    if (current !== generation.current) return;
    const next = confirmationFor(response.data, professional);
    setConfirmation(previous => previous?.key === next?.key ? previous : null);
    if (response.data.status !== 'active' || !response.data.workspace) setDocumentAppointment(null);
    setRead({ revision, data: { ...response.data, readGeneration: current } });
    onDetail?.(response.data);
  }, [path, professional, onDetail, revision]);

  const report = useCallback((failure, current) => {
    if (current !== generation.current) return;
    setError(failure.message);
    setConfirmation(null);
    setRead(null);
    onUnavailable?.();
    if (!isTransientCareRead(failure.status)) setDocumentAppointment(null);
    if ([401, 403, 404].includes(failure.status)) setNote('');
  }, [onUnavailable]);

  useEffect(() => {
    const current = ++generation.current;
    load(current).catch(failure => report(failure, current)).finally(() => {
      if (current === generation.current) setBusy(false);
    });
    return invalidate;
  }, [load, report, invalidate, revision, assignmentVersion]);

  const submit = async (operation, payload) => {
    if (busy || !detail) return;
    const current = ++generation.current;
    setBusy(true);
    setError('');
    let saved = false;
    const sharedBooking = operation === 'book' && Boolean(detail.agendaTimeZone);
    if (operation === 'book' && !sharedBooking && (detail.windowed || Array.isArray(detail.appointments))) {
      const key = JSON.stringify([detail.id, payload.date, payload.time]);
      if (bookingAttempt.current?.key !== key) bookingAttempt.current = { key, operationId: crypto.randomUUID() };
      payload = { ...payload, operationId: bookingAttempt.current.operationId };
    }
    try {
      if (sharedBooking) {
        if (!await agendaWrites?.send(bookingKey, path + '/book', payload)) return;
      } else {
        await apiRequest(path + '/' + operation, {
          method: 'POST',
          body: JSON.stringify({ ...payload, confirmed: true }),
        });
      }
      if (current !== generation.current) return;
      saved = true;
      if (operation === 'book') {
        bookingAttempt.current = null;
        setUncertainBooking(null);
      }
      if (['book', 'complete', 'withdraw', 'revoke-admission'].includes(operation)) overview?.invalidateAppointments();
      setConfirmation(null);
      if (contextual && operation === 'activate') setOpenBooking(true);
      if (operation === 'note' || operation === 'withdraw' || operation === 'revoke-admission') setNote('');
      if (contextual && operation === 'revoke-admission') {
        setRead(null);
        setDocumentAppointment(null);
        onUnavailable?.();
        await onRefresh?.(operation);
        return true;
      }
      await load(current);
      if (current === generation.current) await onRefresh?.(operation);
      return true;
    } catch (failure) {
      if (current !== generation.current) return;
      if (saved) {
        report(Object.assign(new Error('La operación se registró. Actualiza para confirmar el estado de la agenda.'), { status: failure.status }), current);
        void onRefresh?.(operation);
        return true;
      }
      if (sharedBooking && failure.agendaUncertain) {
        setError('El resultado de la reserva está por confirmar.');
        return true;
      }
      if (operation === 'book' && bookingAttempt.current && (!failure.status || failure.status >= 500 ||
        (uncertainBooking && failure.status === 429))) {
        setUncertainBooking(payload);
        setError('El resultado de la reserva está por confirmar.');
        return;
      }
      if (operation === 'book') {
        bookingAttempt.current = null;
        setUncertainBooking(null);
      }
      if (contextual && operation === 'book' && failure.status === 409 && current === generation.current) {
        setError(failure.message);
        try { await load(current); } catch (refreshFailure) { report(refreshFailure, current); }
        return;
      }
      report(failure, current);
      if (contextual && failure.status === 409 && current === generation.current) {
        try { await load(current); } catch (refreshFailure) { report(refreshFailure, current); }
      }
    } finally {
      if (current === generation.current) setBusy(false);
    }
  };

  const confirmDisplayed = event => {
    setConfirmation(event.target.checked ? displayed : null);
  };

  const submitConfirmation = () => {
    if (confirmed) void submit(confirmation.operation, confirmation.payload);
  };

  const reload = async (background = false) => {
    const current = ++generation.current;
    if (background) checking.current = true;
    else setBusy(true);
    setError('');
    try {
      await load(current);
    } catch (failure) {
      report(failure, current);
    } finally {
      if (background) checking.current = false;
      else if (current === generation.current) setBusy(false);
    }
  };

  useVisibleCareRefresh(() => {
    if (!busy && !checking.current) return reload(Boolean(detail));
  }, contextual, 8000);

  const documentationAuthorized = contextVerified && detail?.status === 'active' && Boolean(detail.workspace);
  const revalidateDocumentation = () => {
    void onRefresh?.();
    if (!busy && !checking.current) void reload(Boolean(detail));
  };
  const onDocumentChange = (operation, appointmentId) => {
    if (operation === 'add-session-addendum') return;
    setDocumentRevision(value => value + 1);
    const documentation = operation === 'finalize-session-note' ? 'finalized' : 'draft';
    setRead(previous => {
      if (!previous?.data.workspace) return previous;
      const data = previous.data;
      const appointments = data.recent.appointments.map(slot => slot.id === appointmentId ? { ...slot, documentation } : slot);
      return { ...previous, data: { ...data, recent: { ...data.recent, appointments } } };
    });
    if (documentation === 'finalized') {
      overview?.invalidateContext();
      void reload();
    }
  };

  if (contextual && detail?.status === 'prepared' && (!detail.sufficiencyId
    || waitingForPatient(detail, professional))) return null;

  const continuity = Boolean(detail?.windowed || Array.isArray(detail?.appointments));
  const followUp = detail?.appointment?.status === 'completed';
  const showBooking = detail?.status === 'active' && (continuity ? detail.canBook || uncertainBooking : !detail.appointment);
  const updateAgenda = async () => {
    overview?.invalidateAppointments();
    await reload();
    await onRefresh?.('cancel');
  };

  const bookingBusy = busy || agendaWrites?.attempts.some(attempt => attempt.key === bookingKey);
  const bookingPanel = (detail && professional
        ? contextual ? <FirstBooking assignmentId={assignmentId} agendaTimeZone={detail.agendaTimeZone} date={date} time={time} setDate={setDate} setTime={setTime} busy={bookingBusy} overview={overview} followUp={followUp} windowed={detail?.windowed}
          onBook={payload => submit('book', payload)} error={error} seriesEnabled={detail.agendaBlockTwo} onSeriesSaved={updateAgenda}
          autoOpen={openBooking} onAutoOpened={() => setOpenBooking(false)} />
        : detail.agendaTimeZone ? <EpisodeBookingForm assignmentId={assignmentId} timeZone={detail.agendaTimeZone}
          onBook={payload => submit('book', payload)} seriesEnabled={detail.agendaBlockTwo} onSeriesSaved={updateAgenda} followUp={followUp} busy={bookingBusy} />
        : <form className="space-y-3" onSubmit={event => { event.preventDefault(); void submit('book', { date, time }); }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">{followUp ? 'Fecha de la cita de seguimiento' : 'Fecha de la primera cita'} <input className={field + ' mt-1 block w-full'} type="date" value={date} required onChange={event => setDate(event.target.value)} /></label>
            <label className="block">Hora de inicio <select className={field + ' mt-1 block w-full'} value={time} required onChange={event => setTime(event.target.value)}>
              <option value="">Seleccionar hora</option>
              {hours.map(hour => <option key={hour}>{hour}</option>)}
            </select></label>
          </div>
          <button className={button} disabled={busy || !date || !time}>{contextual ? 'Reservar primera cita' : 'Reservar cita de 60 minutos'}</button>
        </form>
        : detail && !contextual && <p>Todavía no hay una cita reservada.</p>);

  const noteForm = <form className="space-y-3" autoComplete="off" onSubmit={event => {
    event.preventDefault();
    void submit('note', { appointmentId: detail.appointment.id, content: note });
  }}>
    <label className="block">Nota profesional privada <textarea className={field + ' block w-full'} required maxLength={10000} value={note} onChange={event => setNote(event.target.value)} /></label>
    <button className={button} disabled={busy || !note.trim()}>Registrar nota privada</button>
  </form>;
  const revoke = detail?.status === 'active' && <SensitiveAction
    label={professional ? 'Retirar autorización de entrevista' : 'Retirar consentimiento de entrevista'}
    description="Retirarás la autorización de esta entrevista. Las acciones que dependan de ella dejan de estar disponibles y su documentación se conserva."
    disabled={busy} onConfirm={() => void submit('revoke-admission', { assignmentVersion: detail.admissionVersion })} />;
  return <section className="min-w-0 space-y-4" aria-label="Estado de la primera consulta">
    {contextVerified && error && !(contextual && showBooking && professional && !uncertainBooking) && <p role="alert" className="care-feedback care-feedback--danger">{error}</p>}
    {contextVerified && !detail && !error && <p role="status" className="care-feedback care-loading">Consultando el estado de la atención…</p>}
    {contextVerified && (!contextual || error) && <button type="button" className={field} disabled={busy} onClick={() => void reload()}>{contextual ? 'Reintentar consulta de atención' : 'Actualizar episodio'}</button>}
    {contextVerified && detail && <>
      {!contextual && <p>Episodio {detail.episodeId} · {detail.professionalName} · {statusLabels[detail.status]}</p>}
      {detail.status === 'prepared' && <>
        {!contextual && !detail.documentVersion && <p>Falta validar la versión vigente de la admisión.</p>}
        {!contextual && detail.documentVersion && !detail.sufficiencyId && (professional ? <>
          <label className="block"><input type="checkbox" checked={confirmed} onChange={confirmDisplayed} /> Declaro suficiente para este ensayo la admisión validada, versión {detail.documentVersion}, del episodio{contextual ? ' seleccionado' : ' ' + detail.episodeId}.</label>
          <button type="button" className={button} disabled={busy || !confirmed} onClick={submitConfirmation}>Declarar suficiencia</button>
        </> : <p>El profesional debe declarar la suficiencia de la admisión.</p>)}
        {detail.sufficiencyId && !detail.consentAccepted && !detail.consentId && (professional
          ? <p>El paciente debe aceptar el consentimiento de tratamiento.</p>
          : <>
            {contextual && <h3 className="font-bold">Consentimiento de tratamiento</h3>}
            <p>{detail.consentTerms}</p>
            {!contextual && <label className="block"><input type="checkbox" checked={confirmed} onChange={confirmDisplayed} /> He leído y acepto el consentimiento de tratamiento de este episodio.</label>}
            <button type="button" className={button} disabled={busy || (contextual ? !displayed : !confirmed)}
              onClick={contextual ? () => void submit(displayed.operation, displayed.payload) : submitConfirmation}>
              {contextual ? 'Aceptar tratamiento' : 'Aceptar tratamiento ficticio'}
            </button>
          </>)}
        {detail.consentId && !detail.consentAccepted && <p>Consentimiento de tratamiento retirado.</p>}
        {detail.consentAccepted && (professional
          ? detail.canActivate === false ? <p className="care-feedback">Hay una atención individual vigente. Podrás iniciar otra cuando finalice.</p>
            : <button type="button" className={button} disabled={busy} onClick={() => submit('activate', { consentId: detail.consentId })}>{contextual ? 'Iniciar tratamiento' : 'Activar episodio ficticio'}</button>
          : !contextual && <p>El profesional puede activar el episodio.</p>)}
      </>}
      {uncertainBooking && <button className={button} type="button" disabled={busy}
        onClick={() => void submit('book', uncertainBooking)}>Confirmar resultado de la reserva</button>}
      {detail.workspace ? <EpisodeWorkspace detail={detail} path={path} professional={professional} navigation={workspaceNavigation}
        booking={showBooking && !uncertainBooking && bookingPanel} disabled={busy} onAgendaChange={updateAgenda}
        onOpenDocumentation={setDocumentAppointment} documentRevision={documentRevision} />
        : showBooking && !uncertainBooking && bookingPanel}
      {detail.appointment && <>
        {!continuity && <p>Cita del {detail.appointment.date} a las {detail.appointment.time} · {detail.appointment.durationMinutes} minutos · {firstAppointmentStatus(detail.appointment)}</p>}
        {!continuity && professional && detail.appointment.canComplete && (
          <button type="button" className={button} disabled={busy} onClick={() => submit('complete', { appointmentId: detail.appointment.id })}>Completar cita</button>
        )}
        {!detail.windowed && professional && detail.appointment.status === 'completed' && (contextual
          ? <CareDisclosure label="Nota profesional privada" keepMounted>
            {detail.note ? <p className="whitespace-pre-wrap">{detail.note.content}</p> : noteForm}
          </CareDisclosure>
          : detail.note
            ? <section className="space-y-2"><h3 className="font-bold">Nota profesional privada</h3><p className="whitespace-pre-wrap">{detail.note.content}</p></section>
            : noteForm)}

      </>}
      {Array.isArray(detail.appointments) && detail.appointments.length > 0 && <section className="space-y-3" aria-label="Citas de este episodio">
        <h3 className="font-bold text-slate-900">Citas de este episodio</h3>
        <ul className="space-y-2">
          {detail.appointments.map(appointment => <li key={appointment.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
            <div className="space-y-1">
              <p className="font-semibold">{appointment.kind === 'first' ? 'Primera cita' : 'Cita de seguimiento'}</p>
              <p className="text-sm">{appointment.date} · {appointment.time} · {appointment.durationMinutes} minutos · {firstAppointmentStatus(appointment)} · {appointmentZoneLabel(appointment.timeZone)}</p>
              {appointment.needsResolution && <p className="text-sm font-medium text-amber-800">Cita pendiente de resolución.</p>}
            </div>
            <EpisodeAppointmentActions appointment={appointment} assignmentId={assignmentId} disabled={busy} onChange={updateAgenda} />
          </li>)}
        </ul>
      </section>}
      {treatmentTermsTarget && detail.consentAccepted && createPortal(
        <><h4 className="font-semibold">Consentimiento de tratamiento aceptado</h4><p>{detail.consentTerms}</p></>, treatmentTermsTarget)}
      {managementTarget === undefined && !professional && detail.consentAccepted && (contextual
        ? <CareDisclosure label="Gestionar consentimiento de tratamiento">
          <p>{detail.consentTerms}</p>
          <SensitiveAction label="Retirar consentimiento de tratamiento" disabled={busy}
            description="Se retirará el consentimiento para este tratamiento. Las citas futuras se cancelarán y podrás consultar tu historial de citas."
            onConfirm={() => void submit('withdraw', { consentId: detail.consentId })} />
        </CareDisclosure>
        : <button type="button" className={field} disabled={busy} onClick={() => submit('withdraw', { consentId: detail.consentId })}>Retirar consentimiento de tratamiento</button>)}
      {revoke && (managementTarget ? createPortal(revoke, managementTarget) : managementTarget === undefined && (contextual
        ? <CareDisclosure label="Gestionar autorización de entrevista">{revoke}</CareDisclosure>
        : <button type="button" className={field} disabled={busy} onClick={() => submit('revoke-admission', { assignmentVersion: detail.admissionVersion })}>Revocar admisión</button>))}
    </>}
    {professional && documentAppointment && <SessionDocumentation key={documentAppointment.id} path={path}
      appointment={documentAppointment} authorized={documentationAuthorized} onRevalidate={revalidateDocumentation}
      onClose={() => setDocumentAppointment(null)} onChange={operation => onDocumentChange(operation, documentAppointment.id)} />}
  </section>;
}

export function TreatmentWithdrawals({ revision, onWithdraw, assignment, contextual = false }) {
  const read = useCareRead('/admissions/consultations/withdrawals', null, revision);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null);
  const generation = useRef(0);
  useEffect(() => () => { generation.current++; }, [revision]);

  const withdraw = async reference => {
    if (busy) return;
    const current = generation.current;
    setBusy(reference.consentId);
    setError('');
    try {
      await apiRequest('/admissions/consultations/' + reference.assignmentId + '/withdraw', {
        method: 'POST',
        body: JSON.stringify({ confirmed: true, consentId: reference.consentId }),
      });
      if (current !== generation.current) return;
      await read.reload();
      if (current === generation.current) {
        setBusy(null);
        await onWithdraw();
      }
    } catch (failure) {
      if (current === generation.current) setError(failure.message);
    } finally {
      if (current === generation.current) setBusy(null);
    }
  };

  const visible = (read.data ?? []).filter(reference => !assignment || reference.assignmentId === assignment.id);
  if (!read.data && read.loading) return contextual ? <p role="status">Consultando consentimientos vigentes…</p> : null;
  if (!visible.length && !error && !read.error) return contextual ? <p>No hay consentimientos disponibles para retirar.</p> : null;
  return <section className="space-y-2" aria-label="Consentimientos de tratamiento">
    <h3 className="font-bold">Consentimientos de tratamiento</h3>
    {error && <p role="alert">{error}</p>}
    {read.error && <div role="alert"><p>{read.error}</p>
      <button type="button" className={field} onClick={() => void read.reload()}>Reintentar consulta de consentimientos</button>
    </div>}
    {visible.map(reference => contextual || assignment
      ? <SensitiveAction key={reference.consentId} label={assignment ? 'Retirar consentimiento de tratamiento'
        : 'Retirar consentimiento · ' + reference.professionalName + ' · ' + episodeTitle(reference)}
        description="Se retirará el consentimiento para este tratamiento. Las citas futuras se cancelarán y podrás consultar tu historial de citas. La documentación se conserva."
        disabled={Boolean(busy)} onConfirm={() => void withdraw(reference)} />
      : <button key={reference.consentId} type="button" className={field} disabled={Boolean(busy)}
        onClick={() => void withdraw(reference)}>Retirar consentimiento del episodio {reference.episodeId}</button>)}
  </section>;
}

export default function FirstConsultation({ professional }) {
  const [items, setItems] = useState([]);
  const [selected, setSelected] = useState('');
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const invalidate = useCallback(() => { generation.current++; }, []);
  const refresh = useCallback(async () => {
    const current = ++generation.current;
    try {
      const response = await apiRequest('/admissions/consultations');
      if (current === generation.current) { setItems(response.data); setError(''); }
    } catch (failure) {
      if (current === generation.current) {
        setItems([]);
        setSelected('');
        setError(failure.message);
      }
    }
  }, []);
  const refreshAfterWrite = async () => {
    setRevision(value => value + 1);
    await refresh();
  };
  const refreshAfterWithdrawal = async () => {
    setSelected('');
    await refresh();
  };
  useEffect(() => {
    let mounted = true;
    queueMicrotask(() => {
      if (mounted) void refresh();
    });
    return () => {
      mounted = false;
      invalidate();
    };
  }, [refresh, invalidate]);

  return <section className="space-y-4" aria-label="Primera consulta ficticia">
    <h2 className="text-xl font-bold">Primera consulta ficticia</h2>
    {error && <p role="alert">{error}</p>}
    <label className="block">Seleccionar episodio <select className={field} value={selected} onChange={event => setSelected(event.target.value)}>
      <option value="">Seleccionar</option>
      {items.map(item => <option key={item.id} value={item.id}>Episodio {item.episodeId} · {item.professionalName} · {statusLabels[item.status]}</option>)}
    </select></label>
    {selected && items.some(item => item.id === selected) && <ConsultationDetail key={selected} assignmentId={selected} professional={professional} onRefresh={refreshAfterWrite} />}
    {!professional && <TreatmentWithdrawals revision={revision} onWithdraw={refreshAfterWithdrawal} />}
  </section>;
}
