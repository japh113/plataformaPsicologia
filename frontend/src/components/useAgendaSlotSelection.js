import { useState } from 'react';
import { useCareRead } from './useCareRead';

export function useAgendaSlotSelection(path, initialDate, appointmentId) {
  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState('');
  const params = date ? new URLSearchParams({ date }) : null;
  if (params && appointmentId) params.set('appointmentId', appointmentId);
  const slots = useCareRead(path && params ? path + '/slots?' + params : null);
  const times = !slots.loading && !slots.error && !slots.incomplete && slots.data?.timeZone && Array.isArray(slots.data.times)
    ? slots.data.times : null;
  const selected = times?.includes(time);
  function changeDate(value) {
    setDate(value);
    setTime('');
  }
  function reload() {
    setTime('');
    void slots.reload();
  }
  return { date, changeDate, time: selected ? time : '', selectTime: setTime, slots, times, reload,
    selection: selected ? { date, time, timeZone: slots.data.timeZone } : null };
}
