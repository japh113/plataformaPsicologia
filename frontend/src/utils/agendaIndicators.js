export function agendaStatus(appointment) {
  const slot = appointment.episodeAppointment;
  if (slot?.needsResolution) return 'resolucion';
  if (appointment.estado !== 'pendiente') return appointment.estado;
  if (slot?.canMarkNoShow || Date.parse(slot?.startsAt) + 3_600_000 <= new Date().getTime()) return 'transcurrida';
  return 'programada';
}

export function agendaCounts(slots, complete) {
  if (!complete) return null;
  const counts = {};
  const seen = new Set();
  for (const slot of slots) {
    if (seen.has(slot.id)) continue;
    seen.add(slot.id);
    const key = agendaStatus(slot);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}
