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

export function agendaPage(total, size, offset, targetIndex = -1) {
  const pageCount = Math.max(1, Math.ceil(total / size));
  const page = Math.min(pageCount - 1, Math.floor((targetIndex >= 0 ? targetIndex : offset) / size));
  return { page, pageCount, firstRow: page * size };
}

export function agendaDocumentation(rows, incomplete) {
  let pending = 0;
  let unknown = incomplete;
  for (const row of rows) {
    if (row.status !== 'active') continue;
    const count = row.workspace?.documentationPending;
    if (Number.isSafeInteger(count) && count >= 0) pending += count;
    else unknown = true;
  }
  return { pending, unknown };
}
