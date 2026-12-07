import { useEffect, useState } from 'react';
import { agendaDate, elapsedSince } from './episodeWorkspaceDates';

export default function AppointmentWorkspaceSummary({ summary, professional }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const next = Date.parse(summary?.nextAppointment?.startsAt) > now.getTime() ? summary.nextAppointment : null;
  const expired = summary?.nextAppointment && !next;
  const last = summary?.lastSession;
  const elapsed = last && elapsedSince(last.date, now);

  return <dl className={'grid gap-3 text-sm ' + (professional ? 'min-[400px]:grid-cols-2' : '')}>
    <div className="min-w-0">
      <dt className="text-slate-600">Próxima consulta</dt>
      <dd className="mt-1 font-semibold text-slate-950">
        {!summary || expired ? 'Por confirmar' : next ? agendaDate(next.date) + ' · ' + next.time : 'Sin cita programada'}
      </dd>
      {next && <dd className="text-xs text-slate-600">Hora de Los Ángeles</dd>}
    </div>
    {professional && <div className="min-w-0">
      <dt className="text-slate-600">Última sesión</dt>
      <dd className="mt-1 font-semibold text-slate-950">
        {!summary ? 'Por confirmar' : last ? elapsed[0].toUpperCase() + elapsed.slice(1) : 'Sin sesiones realizadas'}
      </dd>
      {last && <dd className="text-xs text-slate-600">{agendaDate(last.date)}</dd>}
    </div>}
  </dl>;
}
