import { useCareRead } from './useCareRead';
import { useVisibleCareRefresh } from './useVisibleCareRefresh';

export function useAgendaWaitlist(date, scope, active) {
  const read = useCareRead(date ? '/admissions/consultations/waitlist?' +
    new URLSearchParams({ from: date, through: date }) : null, null, scope);
  useVisibleCareRefresh(() => read.reload(true), Boolean(date && active), 30_000);
  return read;
}
