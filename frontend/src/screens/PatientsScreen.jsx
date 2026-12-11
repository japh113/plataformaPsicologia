import React, { useEffect, useMemo, useState } from 'react';
import { Search, CalendarDays, FileText, CheckSquare, X } from 'lucide-react';
import CareQuickIndicators from '../components/CareQuickIndicators';
import { CareDisclosure } from '../components/CareDisclosure';
import { careEpisodeMatch, careQuickCounts, careQuickCriteria, careQuickGroups, careQuickLabels, careRowMatch } from '../utils/careQuickFilters';
import { getRiskColor } from '../utils/risk';

const getPatientStatusClasses = (status) => (
  status === 'activo'
    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
    : status === 'en pausa'
      ? 'border-amber-200 bg-amber-50 text-amber-700'
      : status === 'de alta'
        ? 'border-sky-200 bg-sky-50 text-sky-700'
        : 'border-slate-200 bg-slate-100 text-slate-600'
);

const getPatientSubtitle = (patient) => {
  const reason = patient.motivo || 'Motivo no registrado';
  const age = patient.edad === null || typeof patient.edad === 'undefined' ? 'Edad no registrada' : `${patient.edad} anos`;
  return `${reason} - ${age}`;
};

const getPatientsEmptyStateCopy = ({ isPsychologist, hasPatients, hasActiveFilters }) => {
  if (hasActiveFilters) {
    return {
      title: 'No encontramos pacientes para estos filtros',
      description: 'Prueba limpiar la busqueda o ajustar riesgo, estado o tarjetas resumen para volver a ver expedientes.',
    };
  }

  if (hasPatients) {
    return {
      title: 'No hay pacientes visibles en este momento',
      description: 'Revisa si el resumen activo esta ocultando parte de tu panel.',
    };
  }

  return isPsychologist
    ? {
      title: 'Aun no tienes pacientes registrados',
      description: 'Las nuevas vinculaciones están temporalmente deshabilitadas. Tus expedientes existentes aparecer?n aquí.',
    }
    : {
      title: 'Tu seguimiento todavia no esta disponible aqui',
      description: 'Cuando tu expediente quede vinculado o se sincronice la informacion clinica, lo veras en esta vista.',
    };
};

const normalizeSearch = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-MX');

export default function PatientsScreen({ currentUser, patients, onOpenPatient, directory }) {
  const [query, setQuery] = useState('');
  const [riskFilter, setRiskFilter] = useState('todos');
  const [statusFilter, setStatusFilter] = useState('todos');
  const [summaryFilter, setSummaryFilter] = useState('todos');
  const isPsychologist = currentUser?.role === 'psychologist';
  const careRows = directory?.rows ?? [];
  const [careFilters, setCareFilters] = useState({});
  const [now, setNow] = useState(() => Date.now());
  const hasCareDirectory = Boolean(directory);
  useEffect(() => {
    if (!hasCareDirectory) return;
    const clock = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(clock);
  }, [hasCareDirectory]);
  const hasPending = patient => (patient.tareas || []).some(task => !task.completada);
  const patientSummary = useMemo(() => {
    const highRisk = patients.filter((patient) => patient.riesgo === 'alto').length;
    const withoutSessions = patients.filter((patient) => !patient.ultimaSesion || !(patient.sesiones || []).length).length;

    return {
      highRisk,
      withoutSessions,
    };
  }, [patients]);
  const pendingTasks = patients.filter(hasPending).length;
  const term = normalizeSearch(query.trim());
  const hasActiveFilters = query.trim() || riskFilter !== 'todos' || statusFilter !== 'todos' || summaryFilter !== 'todos';
  const emptyState = getPatientsEmptyStateCopy({
    isPsychologist,
    hasPatients: patients.length > 0,
    hasActiveFilters: Boolean(hasActiveFilters),
  });

  const filteredPatients = patients.filter((patient) => {
      const patientName = patient.nombre || '';
      const patientReason = patient.motivo || '';
      const matchesQuery =
        normalizeSearch(patientName).includes(term) || normalizeSearch(patientReason).includes(term);
      const matchesRisk = riskFilter === 'todos' ? true : patient.riesgo === riskFilter;
      const matchesStatus = statusFilter === 'todos' || (patient.estado || 'activo') === statusFilter;
      const matchesSummary =
        summaryFilter === 'todos'
          ? true
          : summaryFilter === 'high_risk'
            ? patient.riesgo === 'alto'
            : summaryFilter === 'pending_tasks'
              ? hasPending(patient)
              : !patient.ultimaSesion || !(patient.sesiones || []).length;
      return matchesQuery && matchesRisk && matchesStatus && matchesSummary;
  });
  const matchingCare = careRows.filter(row => normalizeSearch(row.name).includes(term)).map(row => ({
    ...row, criteria: (row.episodes ?? [null]).map(stage => careQuickCriteria(stage, now)),
  }));
  const hasCareFilters = Object.keys(careFilters).length > 0;
  const careCounts = careQuickCounts(matchingCare.map(row => row.criteria), directory?.incomplete, careFilters);
  const results = matchingCare.map(row => ({ ...row, match: careRowMatch(row.criteria, careFilters) }));
  const filteredCare = hasCareFilters ? results.filter(row => row.match === true) : results;
  const careResultsPending = directory?.incomplete || (hasCareFilters && results.some(row => row.match === null));
  const changeCareFilter = (group, criterion) => {
    setCareFilters(previous => {
      const next = { ...previous };
      if (criterion) next[group] = criterion;
      else delete next[group];
      return next;
    });
  };

  const handleSummaryFilter = (nextFilter) => {
    setSummaryFilter((currentFilter) => (currentFilter === nextFilter ? 'todos' : nextFilter));
  };

  const clearFilters = () => {
    setQuery('');
    setRiskFilter('todos');
    setStatusFilter('todos');
    setSummaryFilter('todos');
    setCareFilters({});
  };

  const recordFilters = <>
            <select
              value={riskFilter}
              aria-label="Filtrar por riesgo"
              onChange={(e) => setRiskFilter(e.target.value)}
              className="px-3 py-2.5 border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            >
              <option value="todos">Todos los riesgos</option>
              <option value="sin riesgo">Sin riesgo</option>
              <option value="alto">Riesgo alto</option>
              <option value="medio">Riesgo medio</option>
              <option value="bajo">Riesgo bajo</option>
            </select>
            <select
              value={statusFilter}
              aria-label="Filtrar por estado del expediente"
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2.5 border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            >
              <option value="todos">Todos los estados</option>
              <option value="activo">Activo</option>
              <option value="en pausa">En pausa</option>
              <option value="de baja">De baja</option>
              <option value="de alta">De alta</option>
            </select>
            {hasActiveFilters && !directory && (
              <button type="button" onClick={clearFilters} className="px-3 py-2.5 border border-slate-300 rounded-lg bg-white text-sm font-medium text-slate-600 hover:bg-slate-50 transition">
                Limpiar filtros
              </button>
            )}
  </>;

  const recordList = <>
    {filteredPatients.map((patient) => (
      <div key={patient.id} className="rounded-xl border border-gray-200 bg-white p-4 hover:shadow-sm transition">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h3 className="font-bold text-gray-900">{patient.nombre}</h3>
              {isPsychologist && (
                <span className={`px-2.5 py-1 rounded-full text-[10px] md:text-xs font-bold border uppercase ${getRiskColor(patient.riesgo)}`}>
                  Riesgo {patient.riesgo}
                </span>
              )}
              <span className={`px-2.5 py-1 rounded-full text-[10px] md:text-xs font-bold border uppercase ${getPatientStatusClasses(patient.estado || 'activo')}`}>
                {patient.estado || 'activo'}
              </span>
              {!!(patient.tareas || []).some((task) => !task.completada) && (
                <span className="px-2.5 py-1 rounded-full text-[10px] md:text-xs font-bold border border-indigo-200 bg-indigo-50 text-indigo-700">
                  {(patient.tareas || []).filter((task) => !task.completada).length} tarea(s) pendiente(s)
                </span>
              )}
              {!patient.ultimaSesion && (
                <span className="px-2.5 py-1 rounded-full text-[10px] md:text-xs font-bold border border-amber-200 bg-amber-50 text-amber-700">
                  Sin notas clinicas
                </span>
              )}
            </div>
            <p className="text-sm text-gray-500 mt-1">{getPatientSubtitle(patient)}</p>
            <p className="text-xs text-gray-400 mt-2">Ultima nota clinica: {patient.ultimaSesion || 'Sin notas clinicas registradas'}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2 w-full md:w-auto">
            <button
              onClick={() => onOpenPatient(patient)}
              className="px-3 py-2 bg-indigo-50 text-indigo-700 rounded-lg hover:bg-indigo-100 transition text-sm font-medium inline-flex items-center justify-center"
            >
              <FileText size={16} className="mr-2" /> {isPsychologist ? 'Expediente' : 'Ver Detalle'}
            </button>
            <button
              onClick={() => onOpenPatient(patient)}
              className="px-3 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition text-sm font-medium inline-flex items-center justify-center"
            >
              <CalendarDays size={16} className="mr-2" /> Nota clinica
            </button>
            <button
              onClick={() => onOpenPatient(patient)}
              className="px-3 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition text-sm font-medium inline-flex items-center justify-center"
            >
              <CheckSquare size={16} className="mr-2" /> Tareas
            </button>
          </div>
        </div>
      </div>
    ))}

    {filteredPatients.length === 0 && !directory?.clinicalUnknown && (
      <div className="rounded-2xl border border-dashed border-gray-300 bg-gray-50 p-6 text-center">
        <p className="text-sm font-semibold text-slate-700">{directory ? 'No hay expedientes para esta selección.' : emptyState.title}</p>
        {!directory && <p className="mt-2 text-sm text-gray-500">{emptyState.description}</p>}
      </div>
    )}
  </>;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className={directory ? 'flex flex-wrap items-start justify-between gap-3' : undefined}>
        <div>
          <h2 id={directory?.headingId} ref={directory?.headingRef} tabIndex={directory ? -1 : undefined}
            className={directory ? 'care-page-title' : 'text-xl md:text-2xl font-bold text-gray-800'}>{isPsychologist ? (directory ? 'Mis pacientes' : 'Mis Pacientes') : 'Mi Seguimiento'}</h2>
          <p className={directory ? 'mt-2 text-sm care-muted' : 'text-sm md:text-base text-gray-500'}>
            {directory ? 'Consulta tus atenciones y expedientes autorizados.' : isPsychologist ? 'Busca expedientes, prioriza riesgo y abre acciones rápidas.' : 'Consulta tu perfil, tu motivo de atención y tu progreso actual.'}
          </p>
        </div>
        {directory?.headerAction}
      </div>

      {directory && <CareQuickIndicators filters={careFilters} onFilter={changeCareFilter} counts={careCounts} />}
      {isPsychologist && !directory && (
        <section className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          <button type="button" onClick={() => handleSummaryFilter('high_risk')} className={`rounded-2xl border p-4 text-left transition ${summaryFilter === 'high_risk' ? 'border-rose-400 bg-rose-100 ring-2 ring-rose-200' : 'border-rose-200 bg-rose-50 hover:bg-rose-100/70'}`}>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-rose-700">Prioridad alta</p>
            <p className="mt-2 text-3xl font-black text-rose-900">{patientSummary.highRisk}</p>
            <p className="mt-1 text-sm text-rose-800">Pacientes con nivel de riesgo alto.</p>
          </button>
          <button type="button" onClick={() => handleSummaryFilter('pending_tasks')} className={`rounded-2xl border p-4 text-left transition ${summaryFilter === 'pending_tasks' ? 'border-indigo-400 bg-indigo-100 ring-2 ring-indigo-200' : 'border-indigo-200 bg-indigo-50 hover:bg-indigo-100/70'}`}>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-indigo-700">Seguimiento activo</p>
            <p className="mt-2 text-3xl font-black text-indigo-900">{pendingTasks}</p>
            <p className="mt-1 text-sm text-indigo-800">Pacientes con tareas pendientes.</p>
          </button>
          <button type="button" onClick={() => handleSummaryFilter('without_sessions')} className={`rounded-2xl border p-4 text-left transition ${summaryFilter === 'without_sessions' ? 'border-amber-400 bg-amber-100 ring-2 ring-amber-200' : 'border-amber-200 bg-amber-50 hover:bg-amber-100/70'}`}>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-amber-700">Por documentar</p>
            <p className="mt-2 text-3xl font-black text-amber-900">{patientSummary.withoutSessions}</p>
            <p className="mt-1 text-sm text-amber-800">Pacientes sin notas clinicas registradas.</p>
          </button>
        </section>
      )}

      <div className={directory ? 'space-y-5' : 'bg-white rounded-xl shadow-sm border border-gray-100 p-4 md:p-5 space-y-4'}>
        {isPsychologist && (
          <div className={directory ? 'care-toolbar flex flex-wrap items-center gap-3' : 'flex flex-col md:flex-row gap-3'}>
            <div className={directory ? 'care-search' : 'relative flex-1'}>
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
              <input
                value={query}
                aria-label={directory ? 'Buscar atenciones y expedientes' : undefined}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={directory ? 'Buscar por nombre' : 'Buscar por nombre o motivo de consulta'}
                className={directory ? 'care-control' : 'w-full pl-10 pr-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none'}
              />
            </div>
            {!directory && <>{recordFilters}</>}
            {directory?.refreshAction}
            {directory && (hasActiveFilters || hasCareFilters) &&
              <button type="button" className="care-button care-button--quiet" onClick={clearFilters}>Limpiar filtros</button>}
          </div>
        )}

        {directory?.notice}
        {directory && <section aria-label="Atenciones por episodio" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="care-panel-heading">{hasCareFilters || term ? 'Atenciones coincidentes' : 'Todas las atenciones'}</h3>
              <p role="status" className="text-sm care-muted">
                {!filteredCare.length && careResultsPending ? 'Resultados por confirmar'
                  : filteredCare.length + (filteredCare.length === 1 ? ' atención' : ' atenciones')
                    + (careResultsPending ? (filteredCare.length === 1 ? ' confirmada' : ' confirmadas') : '')}
              </p>
            </div>
          </div>
          {hasCareFilters && <ul aria-label="Filtros activos" className="care-filter-chips">
            {careQuickGroups.filter(({ id }) => careFilters[id]).map(({ id }) => <li key={id}>
              <button className="care-filter-chip" type="button" onClick={() => changeCareFilter(id, null)}
                aria-label={'Quitar filtro ' + careQuickLabels[careFilters[id]]}>
                {careQuickLabels[careFilters[id]]}<X size={14} aria-hidden="true" />
              </button>
            </li>)}
          </ul>}
          {filteredCare.length > 0 && <div className="app-card-grid--bounded">
            {filteredCare.map(row => <div key={row.id} className="min-w-0">{row.render(hasCareFilters ? row.episodes?.filter((_, index) =>
              careEpisodeMatch(row.criteria[index], careFilters) === true) : undefined)}</div>)}
          </div>}
          {!filteredCare.length && !careResultsPending && <p className="care-empty">No hay atenciones para esta selección.</p>}
        </section>}
        {directory ? patients.length > 0 && <CareDisclosure label="Expedientes autorizados" icon={FileText} keepMounted>
          <section aria-label="Expedientes autorizados" className="space-y-3">
            <div className="flex flex-wrap gap-2">{recordFilters}</div>
            {recordList}
          </section>
        </CareDisclosure> : <section className="space-y-3">{recordList}</section>}
        {directory?.receipts}
      </div>
    </div>
  );
}
