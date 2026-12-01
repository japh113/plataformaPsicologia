import {apiRequest} from './client';

export const publicCareRequestsEnabled = import.meta.env.DEV && import.meta.env.VITE_D3_ENABLED === 'true' &&
  import.meta.env.VITE_PUBLIC_CARE_REQUESTS_ENABLED === 'true';

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export const careProcessId = hash => uuid.test(hash.slice(1)) ? hash.slice(1) : null;

export function selectedProfessional(search = window.location.search) {
  const id = new URLSearchParams(search).get('profesional');
  return uuid.test(id ?? '') ? id : null;
}

export const submitCareRequest = (id, payload, signal) =>
  apiRequest('/care-requests/professional/' + id, {method: 'POST', body: JSON.stringify(payload), signal}).then(response => response.data);

export const careRequestsChanged = () => window.dispatchEvent(new Event('psicopanel-care-requests-changed'));
