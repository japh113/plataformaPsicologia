import { useRef, useState } from 'react';
import { apiRequest } from '../api/client';
import { agendaDate, appointmentZoneLabel } from './episodeWorkspaceDates';

import { AgendaWrites } from './useAgendaWrites';

export function AgendaWritesProvider({ children, onReconciled }) {
  const requests = useRef(new Map());
  const [attempts, setAttempts] = useState([]);
  const [message, setMessage] = useState('');

  async function send(key, url, payload) {
    const previous = requests.current.get(key);
    if (previous?.busy || (previous && payload)) return;
    const attempt = previous ?? {
      key, url, payload: { ...payload, confirmed: true, operationId: crypto.randomUUID() },
    };
    if (attempt.url.endsWith('/cancel')) setMessage('');
    attempt.busy = true;
    requests.current.set(key, attempt);
    setAttempts([...requests.current.values()]);
    try {
      const result = await apiRequest(attempt.url, { method: 'POST', body: JSON.stringify(attempt.payload) });
      requests.current.delete(key);
      return result.data;
    } catch (error) {
      if (error.agendaCancellation) {
        const { date, time, timeZone } = error.agendaCancellation;
        setMessage(`La cita ahora figura el ${agendaDate(date)} a las ${time} (${appointmentZoneLabel(timeZone)}). Abre una nueva confirmación para cancelar ese horario.`);
      }
      if ((!error.status || error.status >= 500) || (previous && error.status === 429)) {
        attempt.uncertain = true;
        error.agendaUncertain = true;
      } else {
        requests.current.delete(key);
      }
      throw error;
    } finally {
      attempt.busy = false;
      setAttempts([...requests.current.values()]);
    }
  }

  const pending = attempts.filter(attempt => attempt.uncertain);
  async function reconcile(attempt) {
    setMessage('');
    try {
      if (await send(attempt.key)) {
        setMessage('Operación confirmada. La agenda se está actualizando.');
        await onReconciled();
      }
    } catch (error) {
      if (!error.agendaCancellation) {
        setMessage(error.agendaUncertain
          ? 'El resultado sigue por confirmar. Puedes volver a consultar la misma operación.'
          : error.message);
      }
      if ([401, 403, 404, 409].includes(error.status)) await onReconciled();
    }
  }

  return <AgendaWrites.Provider value={{ send, attempts }}>
    {(Boolean(pending.length) || message) && <section className="care-surface care-card mb-4 space-y-2" aria-label="Operaciones de agenda por confirmar">
      {pending.length > 0 && <p role="status">Hay {pending.length === 1 ? 'una operación de Agenda por confirmar' : pending.length + ' operaciones de Agenda por confirmar'}.</p>}
      {pending.map((attempt, index) => <button key={attempt.key} type="button" className="care-button mr-2"
        disabled={attempt.busy} onClick={() => void reconcile(attempt)}>
        {attempt.busy ? 'Verificando…' : pending.length === 1 ? 'Confirmar resultado' : 'Confirmar resultado ' + (index + 1)}
      </button>)}
      {message && <p role="status">{message}</p>}
    </section>}
    {children}
  </AgendaWrites.Provider>;
}
