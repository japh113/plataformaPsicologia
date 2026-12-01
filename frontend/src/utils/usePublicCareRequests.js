import {useEffect, useState} from 'react';
import {careProcessId, publicCareRequestsEnabled, selectedProfessional} from '../api/careRequests';
import {getAuthToken} from '../api/client';
import {useCareRead} from '../components/useCareRead';
import {useVisibleCareRefresh} from '../components/useVisibleCareRefresh';

export function usePublicCareRequests(scope, userId, role, setView) {
  const [requestEntry, setRequestEntry] = useState(0);
  const [returnProfessional, setReturnProfessional] = useState(null);
  const [careProcess, setCareProcess] = useState(null);
  const enabled = Boolean(publicCareRequestsEnabled && scope);
  const {data, reload, loading} = useCareRead(enabled ? '/care-requests/summary' : null, null, scope);
  useVisibleCareRefresh(() => { if (!loading) void reload(true); }, enabled);

  useEffect(() => {
    if (!publicCareRequestsEnabled || !userId || !getAuthToken()) return;
    const mode = new URLSearchParams(window.location.search).get('atencion');
    if (mode === 'cuenta' && role === 'patient') {
      const destination = selectedProfessional();
      queueMicrotask(() => {setReturnProfessional(destination); setView('account');});
    } else if (['solicitudes', 'invitacion', 'acuerdo'].includes(mode) && ['patient', 'psychologist'].includes(role)) {
      const id = careProcessId(window.location.hash);
      queueMicrotask(() => {
        setView(role === 'psychologist' ? 'my-patients' : 'my-care');
        if (mode === 'solicitudes') setRequestEntry(value => value + 1);
        if (id && mode !== 'solicitudes' && role === 'patient') setCareProcess({id, mode});
      });
    } else return;
    window.history.replaceState(window.history.state, '', '/');
  }, [userId, role, setView]);

  useEffect(() => {
    if (!enabled) return;
    const refresh = () => { void reload(true); };
    window.addEventListener('psicopanel-care-requests-changed', refresh);
    return () => window.removeEventListener('psicopanel-care-requests-changed', refresh);
  }, [enabled, reload]);

  function openRequests() {
    setView(role === 'psychologist' ? 'my-patients' : 'my-care');
    setRequestEntry(value => value + 1);
  }

  function clearDestination() {
    setRequestEntry(0);
    setCareProcess(null);
    setReturnProfessional(null);
  }

  return {requestEntry, returnProfessional, careProcess, count: data?.count ?? 0, clearDestination, openRequests};
}
