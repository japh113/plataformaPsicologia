import { useCallback, useEffect, useRef, useState } from 'react';
import { useCareRead } from '../components/useCareRead';
import { useVisibleCareRefresh } from '../components/useVisibleCareRefresh';
import { agreementCare, firstConsultationEnabled } from '../components/individualCareState';

const overviewRefreshGapMs = 9000;
const isComplete = read => Array.isArray(read?.data) && !read.incomplete;
const isConfirmedEmpty = read => !read?.loading && !read?.error && isComplete(read) && read.data.length === 0;

export function useCareOverview(scope, professional, calendarVisible = false) {
  const readScope = scope ? JSON.stringify([scope, professional]) : null;
  const links = useCareRead(scope ? '/bilateral-invitations/' + (professional ? 'linked-patients' : 'agreements') : null, null, readScope, false);
  const admissions = useCareRead(scope ? '/admissions' : null, null, readScope, false);
  const consultations = useCareRead(scope && firstConsultationEnabled ? '/admissions/consultations' : null, null, readScope, false);
  const { reload: reloadLinks } = links;
  const { reload: reloadAdmissions } = admissions;
  const { reload: reloadConsultations } = consultations;
  const lifetime = useRef(null);
  const [calendarRevision, setCalendarRevision] = useState(0);
  const reload = useCallback(async (retain = false, refreshAfter = false, {
    kind = 'full', notBefore = null,
  } = {}) => {
    const owner = lifetime.current;
    if (!owner || owner.scope !== readScope) return;
    const initialFlight = owner.flight;
    while (owner.flight) {
      const pending = owner.flight;
      const covers = pending.kind === 'full' || pending.kind === kind;
      const fresh = notBefore !== null ? pending.startedAt > notBefore : !refreshAfter || pending !== initialFlight;
      if (covers && fresh) return pending.promise;
      await pending.promise;
      if (lifetime.current !== owner) return;
    }
    const request = { kind, startedAt: performance.now(), promise: null };
    owner.flight = request;
    request.promise = (async () => {
      // Both admission lists share a server work budget. Request them in
      // sequence so an overview does not consume both slots by itself.
      let completeOverview = false;
      if (kind !== 'appointments') {
        const freshLinks = await reloadLinks(retain);
        if (lifetime.current !== owner) return;
        if (kind === 'inbox' && isConfirmedEmpty(freshLinks)) return;
        request.kind = 'full';
        owner.fullReadAt = null;
        const freshAdmissions = await reloadAdmissions(retain);
        if (lifetime.current !== owner) return;
        completeOverview = isComplete(freshLinks) && isComplete(freshAdmissions);
      }
      const freshConsultations = await reloadConsultations(retain);
      if (lifetime.current !== owner) return;
      if (firstConsultationEnabled && !isComplete(freshConsultations)) owner.fullReadAt = null;
      else if (completeOverview) owner.fullReadAt = request.startedAt;
    })().finally(() => {
      owner.flight = null;
    });
    return request.promise;
  }, [reloadLinks, reloadAdmissions, reloadConsultations, readScope]);
  useEffect(() => {
    if (!readScope) return;
    const owner = { scope: readScope, flight: null, fullReadAt: null, appointmentsChangedAt: null, contextChangedAt: null, detailConsumers: 0 };
    lifetime.current = owner;
    queueMicrotask(() => { if (lifetime.current === owner) void reload(); });
    return () => { lifetime.current = null; };
  }, [readScope, reload]);
  const refreshIfStale = useCallback(() => {
    const owner = lifetime.current;
    const readAt = owner?.fullReadAt;
    const changedAt = owner?.contextChangedAt;
    const changed = changedAt != null && !(readAt > changedAt);
    if (changed || readAt == null || performance.now() - readAt >= overviewRefreshGapMs) {
      return reload(!changed, false, { notBefore: changed ? changedAt : null });
    }
  }, [reload]);
  const invalidateContext = useCallback(() => {
    const owner = lifetime.current;
    if (owner?.scope === readScope) owner.contextChangedAt = performance.now();
  }, [readScope]);
  const refreshPatientOverview = () => reload(false, true, {
    // An invitation refresh still checks for new or historical agreements.
    // Check both clinical lists if either has data or an unconfirmed result.
    kind: !professional && isConfirmedEmpty(links) && isConfirmedEmpty(admissions) && isConfirmedEmpty(consultations)
      ? 'inbox' : 'full',
  });
  const invalidateAppointments = useCallback(() => {
    const owner = lifetime.current;
    if (owner?.scope === readScope) {
      owner.appointmentsChangedAt = performance.now();
      setCalendarRevision(value => value + 1);
    }
  }, [readScope]);
  const refreshAppointments = useCallback((force = false) => {
    const changed = lifetime.current?.appointmentsChangedAt;
    // A read started before a write cannot satisfy the post-write refresh.
    const staleWrite = changed != null && !(consultations.readAt > changed);
    if (!force && !staleWrite && !consultations.incomplete && Array.isArray(consultations.data)
      && performance.now() - consultations.readAt < overviewRefreshGapMs) return;
    return reload(true, false, { kind: 'appointments', notBefore: staleWrite ? changed : null });
  }, [consultations.readAt, consultations.incomplete, consultations.data, reload]);
  const holdDetail = useCallback(() => {
    const owner = lifetime.current;
    if (!owner || owner.scope !== readScope) return;
    owner.detailConsumers++;
    return () => { owner.detailConsumers--; };
  }, [readScope]);
  useVisibleCareRefresh(() => {
    // The detail and calendar own revalidation for their narrower coverage.
    // Explicit overview refreshes still use the full-read coordinator.
    if (consultations.windowed && (calendarVisible || lifetime.current?.detailConsumers)) return;
    return refreshIfStale();
  }, Boolean(scope), 12000);

  const incomplete = Boolean(admissions.incomplete || consultations.incomplete);
  const forAgreement = id => incomplete && !admissions.data?.some(assignment => assignment.agreementId === id)
    ? null : agreementCare(id, admissions.data, consultations.data, professional);
  const agreements = professional ? links.data : links.data?.filter(link => link.status === 'completed');
  const audience = professional ? 'professional' : 'patient';
  const count = agreements?.reduce((total, link) => total
    + (forAgreement(professional ? link.agreementId : link.id)?.filter(stage => stage.owner === audience).length ?? 0), 0) ?? 0;
  return { links, admissions, consultations, forAgreement, reload, refreshIfStale, refreshPatientOverview,
    refreshAppointments, invalidateAppointments, calendarScope: readScope, calendarRevision, holdDetail, invalidateContext, count, incomplete };
}
