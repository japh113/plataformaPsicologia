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

function anyConfirmed(values) {
  if (values.includes(true)) return true;
  return values.every(value => value === false) ? false : null;
}

function bookingStatus(workspace, now) {
  if (workspace?.nextAppointment === null) return false;
  const starts = Date.parse(workspace?.nextAppointment?.startsAt);
  // The summary only contains the first reservation. When it expires it
  // cannot establish whether another reservation follows.
  return starts > now ? true : null;
}

export function careQuickCriteria(stages, now) {
  if (!stages) return {};
  const active = stages.filter(stage => stage.phase === 'active');
  const unconfirmed = stages.some(stage => stage.unavailable || stage.phase === 'unknown');
  const status = (match) => anyConfirmed([
    ...stages.filter(stage => !stage.unavailable).map(match), ...(unconfirmed ? [null] : []),
  ]);
  const activeCriterion = match => anyConfirmed([
    ...active.map(stage => match(stage.workspace)), ...(unconfirmed ? [null] : []),
  ]);
  const documentation = activeCriterion(workspace => Number.isSafeInteger(workspace?.documentationPending)
    && workspace.documentationPending >= 0 ? workspace.documentationPending > 0 : null);
  const booked = activeCriterion(workspace => bookingStatus(workspace, now));
  return {
    active: status(stage => stage.phase === 'active'),
    'pre-care': status(stage => stage.phase === 'pre-care'),
    action: status(stage => stage.owner === 'professional'),
    'documentation-pending': documentation,
    'documentation-current': active.length > 0 && documentation === false ? true : documentation === null ? null : false,
    'appointment-missing': active.length > 0 && booked === false ? true : booked === null ? null : false,
    'appointment-booked': booked,
  };
}

export function careQuickCounts(rows, incomplete) {
  return Object.fromEntries(criteria.map(([key]) => {
    const matches = rows.map(row => row[key]);
    return [key, incomplete || matches.some(value => value == null)
      ? null : matches.filter(value => value === true).length];
  }));
}
