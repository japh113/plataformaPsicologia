import { useEffect, useRef, useState } from 'react';
import { apiRequest } from '../api/client';
import { SensitiveAction } from './CareDisclosure';

const secondary = 'care-appointment-action min-h-11 rounded-lg border border-indigo-200 bg-white px-3 text-sm font-semibold text-indigo-800 disabled:opacity-50';

export function EpisodeAppointmentActions({ appointment, assignmentId, onChange, disabled }) {
  const pending = useRef(null);
  const mounted = useRef(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function submit(operation) {
    if (pending.current || disabled) return;
    const operationId = retry?.operation === operation ? retry.operationId : crypto.randomUUID();
    pending.current = operationId;
    setBusy(true);
    setError('');
    try {
      await apiRequest('/admissions/consultations/' + assignmentId + '/' + operation, {
        method: 'POST',
        body: JSON.stringify({ appointmentId: appointment.id, operationId, confirmed: true }),
      });
    } catch (failure) {
      if (!mounted.current) return;
      const uncertain = !failure.status || failure.status >= 500;
      setRetry(uncertain ? { operation, operationId } : null);
      setError(uncertain ? 'El resultado está por confirmar. Puedes verificarlo con la misma solicitud.' : failure.message);
      try {
        if ([401, 403, 404, 409].includes(failure.status)) await onChange?.();
      } finally {
        pending.current = null;
        if (mounted.current) setBusy(false);
      }
      return;
    }
    if (!mounted.current) return;
    setRetry(null);
    try {
      await onChange?.();
    } catch {
      if (mounted.current) setError('La cita se actualizó. Vuelve a consultar la agenda.');
    } finally {
      pending.current = null;
      if (mounted.current) setBusy(false);
    }
  }

  if (!appointment.canCancel && !appointment.canComplete && !retry && !error) return null;
  return <div className="space-y-2">
    <div className="flex flex-wrap gap-2">
      {appointment.canComplete && !retry && <button type="button" className={secondary}
        disabled={busy || disabled} onClick={() => void submit('complete')}>Completar cita</button>}
      {appointment.canCancel && !retry && <SensitiveAction
        label="Cancelar cita"
        description={`La cita del ${appointment.date} a las ${appointment.time} quedará en tu historial como cancelada y el horario se liberará.`}
        disabled={busy || disabled} onConfirm={() => void submit('cancel')} />}
      {retry && <button type="button" className={secondary} disabled={busy || disabled}
        onClick={() => void submit(retry.operation)}>Confirmar resultado</button>}
    </div>
    {busy && <p role="status" className="text-sm text-slate-600">Verificando la cita…</p>}
    {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
  </div>;
}
