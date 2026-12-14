import TherapeuticFrequency from './TherapeuticFrequency';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import CareInterview, { ActiveDocument, primaryButton as primary, secondaryButton as secondary } from './CareInterview';
import { CalendarDays, ClipboardList, FileCheck2, Link2, Settings2, Target, UsersRound } from 'lucide-react';
import CareTreatmentBadge from './CareTreatmentBadge';
import CareSectionNav, { CareView } from './CareSectionNav';
import { CareDisclosure } from './CareDisclosure';
import { useCareAction } from './useCareAction';
import { useCareRead } from './useCareRead';
import { isTransientCareRead } from './careReadFailure';
import { useVisibleCareRefresh } from './useVisibleCareRefresh';
import { RetainedEpisodeHistory } from './EpisodeWorkspace';
import { ConsultationDetail, TreatmentWithdrawals } from './FirstConsultation';
import { episodeStartDisplay } from './episodeWorkspaceDates';
import { careActionLabel, careChecklist, careProgress, episodeTitle, firstConsultationEnabled } from './individualCareState';

const section = 'space-y-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5';
const defaultTemplate = 'fictional-initial-interview-v1';
const contextRefreshGapMs = 4000;

function ReadMessage({ read, loadingText }) {
  if (read.error) return <p role="alert" className="care-feedback care-feedback--danger">{read.error}</p>;
  return read.loading && !read.data ? <p role="status" className="care-feedback care-loading">{loadingText}</p> : null;
}

function JourneyProgress({ progress }) {
  return <section aria-label="Progreso de atención" className="care-card">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-base font-bold text-slate-950">Progreso de atención</h3>
      <span className="text-sm font-medium text-slate-600">{progress.closed ? 'Acciones restringidas'
        : progress.unavailable ? 'Estado por confirmar' : `${progress.completed} de ${progress.steps.length} completados`}</span>
    </div>
    {!progress.closed && !progress.unavailable && <div role="progressbar" aria-label="Etapas completadas"
      aria-valuenow={progress.completed} aria-valuemax={progress.steps.length} aria-valuemin={0}
      className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200">
      <div className="h-full rounded-full bg-teal-700" style={{ width: `${100 * progress.completed / progress.steps.length}%` }} />
    </div>}
    <ol className="mt-3 divide-y divide-slate-100">
      {progress.steps.map(step => {
        const label = step.complete ? 'Completado' : step.current ? 'En proceso'
          : progress.closed ? 'Cerrado' : progress.unavailable ? 'Por confirmar' : 'Pendiente';
        return <li key={step.label} aria-current={step.current ? 'step' : undefined} className="flex items-center gap-3 py-2.5">
          <span aria-hidden="true" className={`flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${step.complete
            ? 'bg-emerald-100 text-emerald-800' : step.current ? 'bg-amber-100 text-amber-950' : 'bg-slate-100 text-slate-600'}`}>
            {step.complete ? '✓' : step.current ? '●' : '·'}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-slate-900">{step.label}</span>
            <span className="block text-xs text-slate-600">{label}{step.owner && ` · ${step.owner === 'professional' ? 'Psicólogo' : 'Paciente'}`}</span>
          </span>
        </li>;
      })}
    </ol>
  </section>;
}

function NextStep({ progress, professional, children, treatment }) {
  const mine = progress.owner === (professional ? 'professional' : 'patient');
  const label = progress.closed ? 'Acciones restringidas' : progress.unavailable ? 'Estado pendiente de confirmar'
    : progress.owner ? mine ? careActionLabel(progress, professional) : professional ? 'En espera del paciente' : 'En espera de tu profesional' : 'Estado de atención';
  return <section aria-label={treatment ? 'Espacio de atención' : 'Siguiente paso'}
    className={treatment ? 'min-w-0' : 'care-card care-card--next'}>
    {!treatment && <>
      <p className="care-overline">{label}</p>
      <h3 className="mt-1 text-xl font-bold tracking-tight text-slate-950">{progress.stage}</h3>
      <p role="status" className="mt-1 text-sm leading-relaxed text-slate-700">{progress.next}</p>
    </>}
    {children && <div className={treatment ? '' : 'mt-4 space-y-4'}>{children}</div>}
  </section>;
}

const journey = 'grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(15rem,0.68fr)]';

function StartInterview({ preparation, agreementId, catalog, onChange, blocked, another = false }) {
  const fieldId = useId();
  const [templateId, setTemplateId] = useState(defaultTemplate);
  const [mode, setMode] = useState('self');
  const template = catalog.find(item => item.id === templateId);
  const { act, error, busy } = useCareAction(onChange);
  return <section aria-label="Enviar entrevista inicial">
    <form className="space-y-3" onSubmit={event => {
      event.preventDefault();
      if (template && !blocked) void act('/admissions/care-start', {
        agreementId, mode, templateId: template.id, ...(preparation && { episodeId: preparation.episodeId }),
      });
    }}>
      {another && <p className="text-sm text-slate-700">
        Se preparará una atención con su propia entrevista y su propio consentimiento. La atención anterior conserva su estado, sus documentos y sus permisos.
      </p>}
      <div>
          <label htmlFor={fieldId + '-mode'} className="mb-1 block text-sm font-semibold">Modalidad</label>
          <select id={fieldId + '-mode'} className={secondary + ' w-full'} value={mode} disabled={busy} onChange={event => setMode(event.target.value)}>
            <option value="self">El paciente responde en su cuenta</option>
            <option value="directed">Entrevista con el profesional</option>
          </select>
      </div>
      <details className="space-y-3">
        <summary className="cursor-pointer font-semibold text-indigo-800">Plantilla · {template?.title ?? 'Seleccionar'}</summary>
        <div>
          <label htmlFor={fieldId + '-template'}>Plantilla</label>
          <select id={fieldId + '-template'} className={secondary + ' block w-full'} value={templateId} disabled={busy} onChange={event => setTemplateId(event.target.value)}>
            {catalog.map(option => <option key={option.id} value={option.id}>{option.title}</option>)}
          </select>
        </div>
        {template && <>
          <p>{template.description}</p>
          <ul className="list-disc space-y-1 pl-5">{template.questions.map(question => <li key={question.id}>{question.label}</li>)}</ul>
        </>}
      </details>
      {error && <p role="alert">{error}</p>}
      <button className={primary} disabled={busy || blocked || !template}>{another ? 'Enviar entrevista para otra atención' : 'Enviar entrevista inicial'}</button>
    </form>
  </section>;
}

function EpisodeMetadata({ episode, onFrequencyChange }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const start = episodeStartDisplay(episode.episodeStartedAt, now);
  return <div className="care-hero__meta">
    <div className="care-hero__fact">
      <CalendarDays size={25} aria-hidden="true" />
      <dl>
        <dt>Episodio actual</dt>
        <dd>{start ? <>Desde <time dateTime={episode.episodeStartedAt}>{start.date}</time></> : 'Fecha no disponible'}</dd>
        {start && <dd className="care-hero__duration">{start.duration}</dd>}
      </dl>
    </div>
    {episode.episodeModality === 'individual' && <div className="care-hero__fact">
      <Target size={25} aria-hidden="true" />
      <dl>
        <dt>Modalidad</dt>
        <dd>Individual</dd>
      </dl>
    </div>}
    {episode.frequency && <TherapeuticFrequency assignmentId={episode.id} frequency={episode.frequency} onChange={onFrequencyChange} />}
  </div>;
}

function CareProfileHeader({ profile, episode, onFrequencyChange }) {
  return <header className="care-hero">
    <div className="care-hero__identity">
      {profile.avatar}
      <div className="min-w-0">
        <p className="care-overline">{profile.label}</p>
        <h2>{profile.name}</h2>
        {episode && <CareTreatmentBadge as="h3" />}
        <p className="care-hero__link">
          <Link2 size={16} aria-hidden="true" />
          <span>{profile.status} · <time dateTime={profile.completedAt}>{profile.date}</time></span>
        </p>
      </div>
    </div>
    {episode && <EpisodeMetadata episode={episode} onFrequencyChange={onFrequencyChange} />}
  </header>;
}

function Episode({ item, professional, onChange, manageAgreement, agreementTerms, agreementLabel, overview, profile, context, contextVerified }) {
  const sectionGroup = useId();
  const [view, setView] = useState('summary');
  const [managementOpen, setManagementOpen] = useState(false);
  const focusPanel = useRef(null);
  const selectView = (next, fromContent = true) => {
    focusPanel.current = fromContent ? next : null;
    if (next !== 'documents') setManagementOpen(false);
    setView(next);
  };
  useEffect(() => {
    if (focusPanel.current === view) {
      document.getElementById(sectionGroup + '-' + view)?.focus();
      focusPanel.current = null;
    }
  }, [view, sectionGroup]);
  const [admissionRevision, setAdmissionRevision] = useState(0);
  const [consultationState, setConsultationState] = useState(null);
  const [consultationFailed, setConsultationFailed] = useState(false);
  const [managementTarget, setManagementTarget] = useState(null);
  const [treatmentTermsTarget, setTreatmentTermsTarget] = useState(null);
  const onConsultation = useCallback(data => { setConsultationFailed(false); setConsultationState(data); }, []);
  const onConsultationError = useCallback(() => { setConsultationFailed(true); setConsultationState(null); }, []);
  const consultation = firstConsultationEnabled && item.state !== 'revoked';
  const status = consultationState?.admissionVersion === item.version ? consultationState : null;
  const active = status?.status === 'active';
  const workspace = contextVerified && active && Boolean(status.workspace);
  const completed = item.episodeStatus === 'active' || ['active', 'withdrawn'].includes(status?.status);
  const progress = careChecklist(item, status, professional, consultationFailed ? 'error' : consultation ? 'loading' : 'disabled');
  const currentStep = progress.steps.findIndex(step => step.current);
  const interviewAction = !completed && progress.owner === (professional ? 'professional' : 'patient')
    && (currentStep === 1 || currentStep === 2);
  const documentsAvailable = professional ? active || (!completed && item.state === 'accepted'
    && ['submitted', 'documented', 'validated', 'correction_requested'].includes(item.reviewState)) : item.state !== 'proposed';
  const restoreState = useCallback(async () => {
    setAdmissionRevision(value => value + 1);
    await onChange();
  }, [onChange]);
  const restoreAfterWithdrawal = () => {
    overview?.invalidateAppointments();
    return restoreState();
  };

  const documents = <section aria-label="Documentos y atención" className="care-card space-y-4">
    <h3 className="care-panel-heading"><span className="care-panel-icon"><FileCheck2 size={22} aria-hidden="true" /></span> Documentos y atención</h3>
    <div className="care-documents">
      {documentsAvailable && <CareDisclosure label="Ver entrevista inicial" icon={ClipboardList} keepMounted>
        {professional && active ? <ActiveDocument id={item.id} /> : <CareInterview item={item}
          professional={professional} completed={completed} consultation={status} onChange={restoreState} panel="documents" />}
      </CareDisclosure>}
      <CareDisclosure label={agreementLabel} icon={UsersRound}>{agreementTerms}</CareDisclosure>
      <CareDisclosure label="Consultar consentimientos" icon={FileCheck2}>
        {(!professional || !completed) && <CareInterview item={item} professional={professional} completed={completed}
          consultation={status} onChange={restoreState} panel="terms" />}
        <div ref={setTreatmentTermsTarget} className="space-y-2" />
      </CareDisclosure>
    </div>
    <CareDisclosure label="Gestionar atención"
      caption="Retirar consentimientos o terminar la vinculación" icon={Settings2} initialOpen={managementOpen} onOpenChange={setManagementOpen}>
      <section className="care-management-row">
        <div><h4>Consentimiento de entrevista</h4><p className="care-muted text-sm">Gestiona la autorización específica de esta entrevista.</p></div>
        <div className="care-management-action">
          {!completed && item.state !== 'revoked' && <CareInterview item={item} professional={professional} completed={completed}
            consultation={status} onChange={restoreState} panel="management" />}
          <div ref={setManagementTarget} />
        </div>
      </section>
      {!professional && firstConsultationEnabled && <section className="care-management-row">
        <div><h4>Consentimiento de tratamiento</h4><p className="care-muted text-sm">Consulta o retira el consentimiento de esta atención.</p></div>
        <div className="care-management-action"><TreatmentWithdrawals revision={admissionRevision + item.version}
          onWithdraw={restoreAfterWithdrawal} assignment={item} contextual /></div>
      </section>}
      {manageAgreement && <section className="care-management-row">
        <div><h4>Vinculación profesional</h4><p className="care-muted text-sm">Gestiona el vínculo con el profesional.</p></div>
        <div className="care-management-action">{manageAgreement}</div>
      </section>}
    </CareDisclosure>
  </section>;

  return <div className="care-episode">
    {contextVerified && <CareProfileHeader profile={profile} episode={workspace ? status : null} onFrequencyChange={restoreState} />}
    {context}
    {workspace && <CareSectionNav group={sectionGroup} professional={professional} selected={view} onSelect={selectView} />}
    <div className={workspace ? '' : journey}>
      <NextStep progress={progress} professional={professional} treatment={workspace || !contextVerified}>
        {contextVerified && interviewAction && <CareInterview item={item} professional={professional} completed={completed}
          consultation={status} onChange={restoreState} panel="action" />}
        {contextVerified && !interviewAction && !completed && item.state === 'accepted' && (item.reviewState === 'correction_requested' || (!professional && item.latestSubmission > 1))
          && <CareInterview item={item} professional={professional} completed={completed} consultation={status}
            onChange={restoreState} panel="clarification" />}
        {consultation && <ConsultationDetail assignmentId={item.id} professional={professional} onRefresh={onChange} contextVerified={contextVerified}
          revision={admissionRevision} assignmentVersion={item.version} onDetail={onConsultation} onUnavailable={onConsultationError} contextual
          managementTarget={managementTarget} treatmentTermsTarget={treatmentTermsTarget} overview={overview}
          workspaceNavigation={{ group: sectionGroup, selected: view, onSelect: selectView }} />}
      </NextStep>
      {contextVerified && !workspace && <JourneyProgress progress={progress} />}
    </div>
    {!professional && !workspace && overview?.consultations.windowed &&
      (status?.status === 'withdrawn' || (item.state === 'revoked' && completed) ||
        overview.consultations.data?.some(record => record.id === item.id && record.episodeId === item.episodeId
          && (record.historicalOnly || record.status === 'withdrawn'))) &&
      <RetainedEpisodeHistory assignmentId={item.id} onChange={onChange} />}
    {contextVerified && (workspace ? <CareView group={sectionGroup} name="documents" selected={view}>
      {view === 'documents' && documents}
    </CareView> : documents)}
  </div>;
}

export default function IndividualCare({ agreement, professional, manageAgreement, agreementTerms, initialEpisode, overview, profile, linkVerified = true, onVerifyLink }) {
  const admissions = useCareRead(
    professional && agreement.status !== 'completed' ? null : '/admissions/care-context', agreement.id
  );
  const [selection, setSelection] = useState(initialEpisode ?? '');
  const [lastEpisode, setLastEpisode] = useState(null);
  const episodeLabel = useId();
  const reload = admissions.reload;
  const holdOverview = overview?.holdDetail;
  const windowed = overview?.consultations.windowed;
  useEffect(() => {
    if (windowed) return holdOverview?.();
  }, [holdOverview, windowed]);
  const onOverviewChange = overview?.refreshIfStale;
  const invalidateOverviewContext = overview?.invalidateContext;
  const refreshAppointments = overview?.refreshAppointments;
  const consultationSummaries = overview?.consultations.data;
  const lastRefresh = useRef(0);
  const refreshContext = useCallback(() => {
    lastRefresh.current = Date.now();
    return reload(true);
  }, [reload]);
  const onChange = useCallback(async operation => {
    if (!linkVerified) void onVerifyLink?.(true);
    // These writes update consultation detail, not the agreement's admission index.
    if (!['consent', 'book', 'complete', 'cancel', 'note'].includes(operation)) await refreshContext();
    if (windowed) {
      invalidateOverviewContext?.();
    } else if (['book', 'complete', 'cancel', 'withdraw', 'revoke-admission'].includes(operation)) {
      void refreshAppointments?.();
    } else {
      void onOverviewChange?.();
    }
  }, [refreshContext, onOverviewChange, refreshAppointments, windowed, invalidateOverviewContext, linkVerified, onVerifyLink]);
  useVisibleCareRefresh(() => {
    if (!admissions.loading && Date.now() - lastRefresh.current >= contextRefreshGapMs) return refreshContext();
  });
  const assigned = admissions.data?.assignments;
  const assignedIds = new Set(assigned?.map(item => item.episodeId));
  const unassigned = admissions.data?.preparations?.filter(item => !assignedIds.has(item.episodeId)) ?? [];
  const episodes = [...unassigned, ...(assigned ?? [])].sort((a, b) => Date.parse(b.preparedAt) - Date.parse(a.preparedAt));
  const consultationFor = item => consultationSummaries?.find(summary => summary.id === item.id && summary.episodeId === item.episodeId
    && (summary.admissionVersion == null || summary.admissionVersion === item.version));
  const isCurrent = item => item.state !== 'revoked'
    && (consultationFor(item)?.status ?? item.episodeStatus) !== 'withdrawn'
    && !consultationFor(item)?.consentWithdrawn;
  const current = episodes.filter(isCurrent);
  const history = episodes.filter(item => !isCurrent(item));
  const invalid = !assigned;
  const pending = assigned?.some(item => item.state !== 'revoked' && item.episodeStatus === 'prepared');
  const hasCurrentEpisode = admissions.data?.canPrepare === false
    || episodes.some(item => ['active', 'paused'].includes(item.episodeStatus));
  const selected = !invalid && (selection ? episodes.find(item => item.episodeId === selection)
    : current.find(item => ['active', 'paused'].includes(item.episodeStatus))
      ?? (current.length === 1 ? current[0] : episodes.length === 1 ? episodes[0] : undefined));
  const contextRecoverable = professional && agreement.status === 'completed' && !selected?.id && !admissions.data
    && (admissions.loading || (admissions.error && isTransientCareRead(admissions.status)));
  const episode = selected?.id ? selected : contextRecoverable ? lastEpisode : null;
  // Only keep the identity necessary to preserve the mounted editor. No
  // admission fields, agreement documents or old projections are displayed.
  if (professional && selected?.id && (lastEpisode?.id !== selected.id || lastEpisode.episodeId !== selected.episodeId
    || lastEpisode.version !== selected.version || lastEpisode.state !== selected.state)) {
    setLastEpisode({ id: selected.id, episodeId: selected.episodeId, version: selected.version, state: selected.state });
  } else if (lastEpisode && !episode) setLastEpisode(null);
  const canStart = professional && agreement.status === 'completed' && !pending && !hasCurrentEpisode;
  const start = (preparation, another = false) => <StartInterview key={preparation?.episodeId ?? agreement.id} preparation={preparation}
    agreementId={agreement.id} onChange={onChange} catalog={admissions.data.templates} blocked={admissions.loading} another={another} />;

  const readyToStart = !invalid && !hasCurrentEpisode && agreement.status === 'completed' && (!episodes.length || selected && !selected.id);
  const unassignedProgress = readyToStart && careChecklist({}, null, professional, 'disabled');
  const agreementLabel = agreement.origin === 'public_request' ? 'Solicitud y vinculación' : 'Invitación y vinculación';

  const context = <>
    <ReadMessage read={admissions} loadingText="Consultando la atención…" />
    {admissions.error && <button type="button" className={secondary} onClick={onChange}>Reintentar consulta de atención</button>}
    {!invalid && episodes.length > 1 && <div>
      <label htmlFor={episodeLabel} className="block font-semibold">Selecciona la atención que quieres abrir</label>
      <select id={episodeLabel} className="care-control mt-1" value={selected?.episodeId ?? ''} onChange={event => setSelection(event.target.value)}>
        <option value="">Elige una atención</option>
        {[[current, 'Atenciones actuales'], [history, 'Historial de atenciones']].map(([items, label]) => items.length > 0 &&
          <optgroup key={label} label={label}>
            {items.map(item => <option key={item.episodeId} value={item.episodeId}>
              {episodeTitle(item)} · {item.professionalName ? item.professionalName + ' · ' : ''}{careProgress(item, consultationFor(item), professional).stage}
            </option>)}
          </optgroup>)}
      </select>
    </div>}
    {selection && !invalid && !selected && <p role="status">La atención seleccionada ya no está disponible.</p>}
    {selected && !isCurrent(selected) && <p className="text-sm font-semibold text-slate-700">Historial de atenciones</p>}
    {professional && hasCurrentEpisode && !current.some(item => ['active', 'paused'].includes(item.episodeStatus)) &&
      <p className="care-feedback">Hay una atención individual vigente. Podrás preparar otra cuando finalice.</p>}
  </>;
  return <section aria-label="Atención individual" className="space-y-4">
    {!episode && linkVerified && <><CareProfileHeader profile={profile} />{context}</>}
    {linkVerified && unassignedProgress && <div className={journey}>
      <NextStep progress={unassignedProgress} professional={professional}>{canStart && start(selected || undefined)}</NextStep>
      <JourneyProgress progress={unassignedProgress} />
    </div>}
    {episode ? <Episode key={JSON.stringify([professional, episode.episodeId, episode.id])} item={episode}
      professional={professional} onChange={onChange} contextVerified={Boolean(selected?.id && linkVerified)}
      manageAgreement={manageAgreement} agreementTerms={agreementTerms} agreementLabel={agreementLabel} overview={overview}
      profile={profile} context={linkVerified ? context : null} /> : linkVerified && <div className="grid items-start gap-3 sm:grid-cols-2">
      <CareDisclosure label={agreementLabel} icon={UsersRound}>{agreementTerms}</CareDisclosure>
      {manageAgreement && <CareDisclosure label="Gestionar atención" caption="Terminar la vinculación" icon={Settings2}>{manageAgreement}</CareDisclosure>}
    </div>}
    {linkVerified && !invalid && selected?.id && canStart && !unassigned.length && <details className={section}>
      <summary className="cursor-pointer font-semibold">Preparar una nueva atención</summary>
      {start(undefined, true)}
    </details>}
  </section>;
}
