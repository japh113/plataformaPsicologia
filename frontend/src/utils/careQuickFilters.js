export const careQuickGroups = [
  { id: 'status', label: 'Estado de atención', options: [
    ['active', 'En tratamiento'], ['pre-care', 'Preatención'], ['action', 'Requieren mi acción'],
  ] },
  { id: 'documentation', label: 'Documentación', options: [
    ['documentation-pending', 'Por documentar'], ['documentation-current', 'Documentación al día'],
  ] },
  { id: 'appointment', label: 'Próxima consulta', options: [
    ['appointment-missing', 'Sin próxima cita'], ['appointment-booked', 'Con próxima cita'],
  ] },
];

const criteria = careQuickGroups.flatMap(group => group.options);
export const careQuickLabels = Object.fromEntries(criteria);

function bookingStatus(workspace, now) {
  if (workspace?.nextAppointment === null) return false;
  const starts = Date.parse(workspace?.nextAppointment?.startsAt);
  // An expired first reservation does not establish whether another follows.
  return starts > now ? true : null;
}

const inverse = value => value === null ? null : !value;

export function careQuickCriteria(stage, now) {
  if (!stage || stage.unavailable || stage.phase === 'unknown') return {};
  const active = stage.phase === 'active';
  const pending = stage.workspace?.documentationPending;
  const documentation = Number.isSafeInteger(pending) && pending >= 0 ? pending > 0 : null;
  const booked = bookingStatus(stage.workspace, now);
  return {
    active,
    'pre-care': stage.phase === 'pre-care',
    action: stage.owner === 'professional',
    'documentation-pending': active && documentation,
    'documentation-current': active && inverse(documentation),
    'appointment-missing': active && inverse(booked),
    'appointment-booked': active && booked,
  };
}

export function careEpisodeMatch(criteria, filters) {
  const checks = Object.values(filters).map(criterion => criteria[criterion]);
  if (checks.includes(false)) return false;
  return checks.every(value => value === true) ? true : null;
}

export function careRowMatch(episodes, filters) {
  const checks = episodes.map(episode => careEpisodeMatch(episode, filters));
  if (checks.includes(true)) return true;
  return checks.every(value => value === false) ? false : null;
}

export function careQuickCounts(rows, incomplete, filters = {}) {
  return Object.fromEntries(careQuickGroups.flatMap(({ id, options }) => options.map(([key]) => {
    const matches = rows.map(episodes => careRowMatch(episodes, { ...filters, [id]: key }));
    return [key, incomplete || matches.includes(null) ? null : matches.filter(Boolean).length];
  })));
}
