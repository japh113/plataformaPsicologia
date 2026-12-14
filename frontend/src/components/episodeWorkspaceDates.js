export const legacyAgendaZone = 'America/Los_Angeles';
const zone = legacyAgendaZone;
const agendaDay = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, dateStyle: 'short' });
const agendaClock = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const displayDate = new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeZone: 'UTC' });
const displayShortDate = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: 'UTC' });
const relative = new Intl.RelativeTimeFormat('es-MX', { numeric: 'always' });
const dayMs = 86400000;

export function agendaShortDate(date) {
  return displayShortDate.format(new Date(date + 'T00:00:00Z'));
}

export function agendaDate(date) {
  return displayDate.format(new Date(date + 'T00:00:00Z'));
}

export function elapsedSince(date, now = new Date(), reference) {
  const today = agendaToday(now, reference);
  const { amount, unit } = wholeCivilPeriods(date, today);
  if (unit === 'day' && amount <= 1) return amount === 1 ? 'ayer' : 'hoy';
  return relative.format(-amount, unit);
}

function wholeCivilPeriods(date, today) {
  const days = Math.round((Date.parse(today) - Date.parse(date)) / dayMs);
  if (days < 7) return { amount: days, unit: 'day' };
  const [fromYear, fromMonth, fromDay] = date.split('-').map(Number);
  const [year, month, day] = today.split('-').map(Number);
  const endOfMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const months = (year - fromYear) * 12 + month - fromMonth - Number(day < Math.min(fromDay, endOfMonth));
  // Only count whole civil months and years, clamping the anniversary to
  // the last day of a shorter month.
  if (months >= 12) return { amount: Math.floor(months / 12), unit: 'year' };
  if (months > 0) return { amount: months, unit: 'month' };
  return { amount: Math.floor(days / 7), unit: 'week' };
}

export function episodeStartDisplay(startedAt, now = new Date()) {
  if (typeof startedAt !== 'string' || !/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(startedAt)) return null;
  const start = new Date(startedAt);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(now.getTime()) || start > now) return null;

  const firstDay = agendaDay.format(start);
  const today = agendaDay.format(now);
  const date = displayShortDate.format(new Date(firstDay + 'T00:00:00Z'));
  if (firstDay === today) return { date, duration: 'Iniciado hoy' };

  // Complete a civil period at the local start time. Crossing midnight alone
  // does not turn a recently started episode into a full day of treatment.
  const elapsedThrough = agendaClock.format(now) < agendaClock.format(start)
    ? new Date(Date.parse(today) - dayMs).toISOString().slice(0, 10) : today;
  const { amount, unit } = wholeCivilPeriods(firstDay, elapsedThrough);
  const duration = amount > 0
    ? new Intl.NumberFormat('es-MX', { style: 'unit', unit, unitDisplay: 'long' }).format(amount)
    : 'Menos de un día';
  return { date, duration };
}

const monthLabel = new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const shortMonth = new Intl.DateTimeFormat('es-MX', { month: 'short', timeZone: 'UTC' });

export function agendaToday(now = new Date(), reference) {
  return reference && reference !== zone
    ? new Intl.DateTimeFormat('sv-SE', { timeZone: reference, dateStyle: 'short' }).format(now)
    : agendaDay.format(now);
}

export function agendaDayWindow(date) {
  // A booking's original zone and the reference zone can differ by over 24 hours.
  const midnight = Date.parse(date + 'T00:00:00Z');
  return {
    from: new Date(midnight - 2 * dayMs).toISOString().slice(0, 10),
    through: new Date(midnight + 2 * dayMs).toISOString().slice(0, 10),
  };
}

export function compareAgendaInstants(left, right) {
  return Date.parse(left.episodeAppointment.startsAt) - Date.parse(right.episodeAppointment.startsAt)
    || String(left.id).localeCompare(String(right.id));
}

export function appointmentsOnAgendaDay(appointments, { date, timeZone }) {
  let incomplete = false;
  const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short' });
  const rows = appointments.filter(row => {
    if (row.source !== 'episode' || row.estado === 'cancelada') return false;
    const startsAt = row.episodeAppointment?.startsAt;
    const instant = typeof startsAt === 'string' && /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(startsAt) ? Date.parse(startsAt) : NaN;
    if (!Number.isFinite(instant)) {
      incomplete = true;
      return false;
    }
    return localDate.format(instant) === date;
  });
  return { rows: rows.sort(compareAgendaInstants), incomplete };
}

export function appointmentZoneLabel(reference) {
  return reference === legacyAgendaZone ? 'Hora de Los Ángeles' : reference || 'Zona sin confirmar';
}

export function appointmentLocalTime(appointment, localZone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  if (!appointment.timeZone || !appointment.startsAt || !localZone) return null;
  const starts = new Date(appointment.startsAt);
  if (!Number.isFinite(starts.getTime())) return null;
  try {
    const options = { dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23' };
    const here = new Intl.DateTimeFormat('es-MX', { ...options, timeZone: localZone }).format(starts);
    const origin = new Intl.DateTimeFormat('es-MX', { ...options, timeZone: appointment.timeZone }).format(starts);
    return here !== origin ? 'En tu dispositivo · ' + here + ' (' + localZone + ')' : null;
  } catch {
    return null;
  }
}

export function agendaMonth(now = new Date()) {
  return agendaToday(now).slice(0, 7);
}

export function monthRange(month) {
  if (!/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
  const from = month + '-01';
  const last = new Date(from + 'T00:00:00Z');
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  return { from, through: last.toISOString().slice(0, 10) };
}

export function adjacentMonth(month, offset) {
  const date = new Date(month + '-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.getUTCFullYear() >= 1 && date.getUTCFullYear() <= 9999 ? date.toISOString().slice(0, 7) : null;
}

export function agendaMonthLabel(month) {
  const label = monthLabel.format(new Date(month + '-01T00:00:00Z'));
  return label[0].toLocaleUpperCase('es-MX') + label.slice(1);
}

export function agendaShortMonth(date) {
  return shortMonth.format(new Date(date + 'T00:00:00Z'));
}
