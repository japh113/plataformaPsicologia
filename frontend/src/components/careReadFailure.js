// An unavailable read invalidates its display. Only transient failures may
// retain the identity of an already authorized editor for later verification.
export function isTransientCareRead(status) {
  return status == null || status === 408 || status === 429 || status >= 500;
}
