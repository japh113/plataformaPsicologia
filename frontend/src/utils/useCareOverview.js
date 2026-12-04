import { useCallback, useEffect, useRef } from 'react';
import { useCareRead } from '../components/useCareRead';
import { useVisibleCareRefresh } from '../components/useVisibleCareRefresh';
import { agreementCare, firstConsultationEnabled } from '../components/individualCareState';

const overviewRefreshGapMs = 9000;
const isConfirmedEmpty = read => !read?.loading && !read?.error && !read?.incomplete
  && Array.isArray(read?.data) && read.data.length === 0;

export function useCareOverview(scope, professional) {
  const links = useCareRead(scope ? '/bilateral-invitations/' + (professional ? 'linked-patients' : 'agreements') : null, null, scope, false);
  const admissions = useCareRead(scope ? '/admissions' : null, null, scope, false);
  const consultations = useCareRead(scope && firstConsultationEnabled ? '/admissions/consultations' : null, null, scope, false);
  const { reload: reloadLinks } = links;
  const { reload: reloadAdmissions } = admissions;
  const { reload: reloadConsultations } = consultations;
  const flight = useRef(null);
  const lastReadAt = useRef(0);
  const appointmentsChangedAt = useRef(null);
  const reload = useCallback(async (retain = false, refreshAfter = false, {
    appointmentsOnly = false, notBefore = null, emptyPatientOverview = false,
  } = {}) => {
    if (!scope) return;
    const canShare = read => emptyPatientOverview || !read.emptyPatientOverview;
    let pending = flight.current;
    if (pending?.scope === scope) {
      if (canShare(pending) && (!refreshAfter || (notBefore !== null && pending.startedAt > notBefore))) return pending.promise;
      do {
        await pending.promise;
        pending = flight.current;
      } while (pending?.scope === scope && !canShare(pending));
      if (pending) return pending.scope === scope ? pending.promise : undefined;
    }
    if (!appointmentsOnly && !emptyPatientOverview) lastReadAt.current = Date.now();
    const request = { scope, startedAt: performance.now(), emptyPatientOverview, promise: null };
    flight.current = request;
    request.promise = (async () => {
      // Both admission lists share a server work budget. Request them in
      // sequence so an overview does not consume both slots by itself.
      if (!appointmentsOnly) {
        const freshLinks = await reloadLinks(retain);
        if (flight.current !== request) return;
        if (emptyPatientOverview) {
          if (isConfirmedEmpty(freshLinks)) return;
          lastReadAt.current = Date.now();
        }
        await reloadAdmissions(retain);
      }
      await reloadConsultations(retain);
    })().finally(() => {
      if (flight.current === request) flight.current = null;
    });
    return request.promise;
  }, [reloadLinks, reloadAdmissions, reloadConsultations, scope]);
  useEffect(() => {
    if (scope) queueMicrotask(() => void reload());
  }, [scope, reload]);
  const refreshIfStale = useCallback(() => {
    if (Date.now() - lastReadAt.current >= overviewRefreshGapMs) return reload(true);
  }, [reload]);
  const refreshPatientOverview = () => reload(false, true, {
    // An invitation refresh still checks for new or historical agreements.
    // Check both clinical lists if either has data or an unconfirmed result.
    emptyPatientOverview: !professional && isConfirmedEmpty(links)
      && isConfirmedEmpty(admissions) && isConfirmedEmpty(consultations),
  });
  const invalidateAppointments = useCallback(() => {
    appointmentsChangedAt.current = { scope, at: performance.now() };
  }, [scope]);
  const refreshAppointments = useCallback((force = false) => {
    const changed = appointmentsChangedAt.current;
    // A read started before a write cannot satisfy the post-write refresh.
    const staleWrite = changed && changed.scope === scope && !(consultations.readAt > changed.at);
    if (!force && !staleWrite && !consultations.incomplete && Array.isArray(consultations.data)
      && performance.now() - consultations.readAt < overviewRefreshGapMs) return;
    return reload(true, Boolean(staleWrite), { appointmentsOnly: true, notBefore: staleWrite ? changed.at : null });
  }, [consultations.readAt, consultations.incomplete, consultations.data, reload, scope]);
  useVisibleCareRefresh(refreshIfStale, Boolean(scope), 12000);

  const incomplete = Boolean(admissions.incomplete || consultations.incomplete);
  const forAgreement = id => incomplete && !admissions.data?.some(assignment => assignment.agreementId === id)
    ? null : agreementCare(id, admissions.data, consultations.data, professional);
  const agreements = professional ? links.data : links.data?.filter(link => link.status === 'completed');
  const audience = professional ? 'professional' : 'patient';
  const count = agreements?.reduce((total, link) => total
    + (forAgreement(professional ? link.agreementId : link.id)?.filter(stage => stage.owner === audience).length ?? 0), 0) ?? 0;
  return { links, admissions, consultations, forAgreement, reload, refreshIfStale, refreshPatientOverview,
    refreshAppointments, invalidateAppointments, count, incomplete };
}
