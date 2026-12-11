import { useEffect, useState } from 'react';
import { CalendarCheck, CalendarDays } from 'lucide-react';
import { agendaDate, appointmentLocalTime, appointmentZoneLabel, elapsedSince } from './episodeWorkspaceDates';

export default function AppointmentWorkspaceSummary({ summary, professional, featured = false }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const next = Date.parse(summary?.nextAppointment?.startsAt) > now.getTime() ? summary.nextAppointment : null;
  const expired = summary?.nextAppointment && !next;
  const last = summary?.lastSession;
  const elapsed = last && elapsedSince(last.date, now, last.timeZone);

  return <dl className={'care-metrics ' + (featured ? 'care-metrics--featured' : 'care-metrics--compact')} data-professional={professional}>
    <div className="care-metric care-metric--next">
      <dt><CalendarDays aria-hidden="true" /> Próxima consulta</dt>
      <dd>{!summary || expired ? 'Por confirmar' : next ? agendaDate(next.date) : 'Sin cita programada'}</dd>
      {next && <dd className="care-metric__detail">{next.time} · {appointmentZoneLabel(next.timeZone)}</dd>}
      {next && !professional && appointmentLocalTime(next) && <dd className="care-metric__detail">{appointmentLocalTime(next)}</dd>}
    </div>
    {professional && <div className="care-metric care-metric--last">
      <dt><CalendarCheck aria-hidden="true" /> Última sesión</dt>
      <dd>{!summary ? 'Por confirmar' : last ? elapsed[0].toUpperCase() + elapsed.slice(1) : 'Sin sesiones realizadas'}</dd>
      {last && <dd className="care-metric__detail">{agendaDate(last.date)}{last.timeZone && ' · ' + appointmentZoneLabel(last.timeZone)}</dd>}
    </div>}
  </dl>;
}
