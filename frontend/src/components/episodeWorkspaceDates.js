const zone = 'America/Los_Angeles';
const agendaDay = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, dateStyle: 'short' });
const displayDate = new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeZone: 'UTC' });
const relative = new Intl.RelativeTimeFormat('es-MX', { numeric: 'always' });
const dayMs = 86400000;

export function agendaDate(date) {
  return displayDate.format(new Date(date + 'T00:00:00Z'));
}

export function elapsedSince(date, now = new Date()) {
  const today = agendaDay.format(now);
  const days = Math.round((Date.parse(today) - Date.parse(date)) / dayMs);
  if (days <= 1) return days === 1 ? 'ayer' : 'hoy';
  if (days < 7) return relative.format(-days, 'day');
  const [fromYear, fromMonth, fromDay] = date.split('-').map(Number);
  const [year, month, day] = today.split('-').map(Number);
  const endOfMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const months = (year - fromYear) * 12 + month - fromMonth - Number(day < Math.min(fromDay, endOfMonth));
  // Only count whole civil months and years, clamping the anniversary to
  // the last day of a shorter month.
  if (months >= 12) return relative.format(-Math.floor(months / 12), 'year');
  if (months > 0) return relative.format(-months, 'month');
  return relative.format(-Math.floor(days / 7), 'week');
}
