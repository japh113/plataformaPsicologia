import { createContext, useContext } from 'react';

export const AgendaWrites = createContext(null);

export function useAgendaWrites() {
  return useContext(AgendaWrites);
}
