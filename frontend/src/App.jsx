import { AgendaWritesProvider } from './components/AgendaWrites';
import {publicCareRequestsEnabled, selectedProfessional} from './api/careRequests';
import {usePublicCareRequests} from './utils/usePublicCareRequests';
import PublicCareRequestNotice from './components/PublicCareRequestNotice';
import { firstConsultationEnabled, unifiedCareEnabled } from './components/individualCareState';
import AdmissionsScreen from './screens/AdmissionsScreen';
import BilateralInvitationsScreen from './screens/BilateralInvitationsScreen';
import { preservePatientFollowUp } from './utils/patientFollowUp';
import IdentityPanel from './components/IdentityPanel';
import PatientFollowUp from './components/PatientFollowUp';
import ProfessionalProfileScreen from './screens/ProfessionalProfileScreen';
import ProfessionalDirectorySettings from './screens/ProfessionalDirectorySettings';
import {directoryEnabled} from './api/directory';
import ProfessionalReviewScreen from './screens/ProfessionalReviewScreen';
import { patientRegistrationError } from './utils/identityFeedback';
import { useCareOverview } from './utils/useCareOverview';
import { useReceivedInvitations } from './utils/receivedInvitations';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './App.css';
import Sidebar from './components/layout/Sidebar';
import MobileNav from './components/layout/MobileNav';
import PsicoPanelBrand from './components/layout/PsicoPanelBrand';
import NewPatientModal from './modals/NewPatientModal';
import DashboardScreen from './screens/DashboardScreen';
import PatientsScreen from './screens/PatientsScreen';
import NotesScreen from './screens/NotesScreen';
import LoginScreen from './screens/LoginScreen';
import AppointmentsScreen from './screens/AppointmentsScreen';
import BackofficeScreen from './screens/BackofficeScreen';
import {
  createMyUnavailableAvailabilityRange,
  deleteMyUnavailableAvailabilityRange,
  deleteMyAvailabilityException,
  getMyAvailability,
  getMyAvailabilityExceptions,
  updateMyAvailability,
  updateMyUnavailableAvailabilityRange,
  upsertMyAvailabilityException,
} from './api/availability';
import {
  createPatient,
  createPatientClinicalNote,
  deletePatientTask,
  getPatient,
  getPatientFollowUp,
  getPatients,
  updatePatient,
  updatePatientClinicalNote,
  updatePatientTask,
} from './api/patients';
import {
  createAppointment,
  createAppointmentWaitlistEntry,
  cancelFutureRecurringAppointments,
  deleteAppointmentWaitlistEntry,
  getAppointments,
  getAppointmentWaitlist,
  reorderAppointmentWaitlistEntries,
  updateAppointment,
} from './api/appointments';
import { apiRequest, getAuthToken, storageEndedSession } from './api/client';
import {
  acceptCareRelationshipByCode,
  createCareRelationship,
  getAuditLogs,
  getBackofficeUsers,
  getCareRelationships,
  getCurrentUser,
  getPendingPsychologists,
  inviteCareRelationship,
  login,
  logout,
  requestPasswordReset,
  requestCareRelationship,
  registerPatient,
  registerPsychologist,
  respondToCareRelationship,
  reviewPsychologist,
  confirmPasswordReset,
  updateCareRelationship,
} from './api/auth';
import { getMyReminders } from './api/reminders';
import {
  mapBackendPatientToUiPatient,
  mapBackendFollowUpToUiFollowUp,
  mapBackendTaskToUiTask,
  mapUiPatientToBackendPatient,
} from './mappers/patients';
import {
  filterAppointmentsByDate,
  getFirstCalendarAppointments,
  getTodayDateString,
  mapBackendAppointmentToUiAppointment,
  mapBackendWaitlistToUiWaitlistEntry,
  mapUiAppointmentToBackendAppointment,
} from './mappers/appointments';

const sortAppointments = (appointments) =>
  [...appointments].sort((a, b) => {
    const left = `${a.fecha}T${a.hora24}`;
    const right = `${b.fecha}T${b.hora24}`;
    return left.localeCompare(right);
  });

const buildDateRangeStrings = (startDate, endDate) => {
  if (!startDate || !endDate || endDate < startDate) {
    return [];
  }

  const [startYear = '0', startMonth = '1', startDay = '1'] = String(startDate).split('-');
  const [endYear = '0', endMonth = '1', endDay = '1'] = String(endDate).split('-');
  const currentDate = new Date(Number(startYear), Number(startMonth) - 1, Number(startDay));
  const lastDate = new Date(Number(endYear), Number(endMonth) - 1, Number(endDay));
  const dates = [];

  while (currentDate <= lastDate) {
    dates.push(currentDate.toISOString().slice(0, 10));
    currentDate.setDate(currentDate.getDate() + 1);
  }

  return dates;
};

export default function App({onRestrictedSession}) {
  const sessionEpoch = useRef(0);
  const followUpRequests = useRef(new Map());
  const clinicalAccess = useRef({ generation: 0, denied: false });
  const patientRevisions = useRef(new Map());
  const clinicalRecordSyncRef = useRef(new Map());
  const [clinicalRecordSync, setClinicalRecordSync] = useState({});
  const [vistaActiva, setVistaActiva] = useState('dashboard');
  const [pacienteSeleccionado, setPacienteSeleccionado] = useState(null);
  const [sessionDraftAppointmentId, setSessionDraftAppointmentId] = useState(null);
  const [appointmentsViewContext, setAppointmentsViewContext] = useState({ date: '', nonce: 0 });
  const [pacientes, setPacientes] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [appointmentWaitlist, setAppointmentWaitlist] = useState([]);
  const [availability, setAvailability] = useState([]);
  const [availabilityDraft, setAvailabilityDraft] = useState([]);
  const [availabilityExceptions, setAvailabilityExceptions] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [backofficeUsers, setBackofficeUsers] = useState([]);
  const [pendingPsychologists, setPendingPsychologists] = useState([]);
  const [careRelationships, setCareRelationships] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [mostrarModalNuevoPaciente, setMostrarModalNuevoPaciente] = useState(false);
  const [nuevoPacienteForm, setNuevoPacienteForm] = useState({ nombre: '', edad: '', motivo: '', riesgo: 'sin riesgo' });
  const [notasTemp, setNotasTemp] = useState('');
  const [cargandoDatos, setCargandoDatos] = useState(false);
  const [errorCarga, setErrorCarga] = useState('');
  const [guardandoPaciente, setGuardandoPaciente] = useState(false);
  const [guardandoNotas, setGuardandoNotas] = useState(false);
  const [guardandoPerfilPaciente, setGuardandoPerfilPaciente] = useState(false);
  const [guardandoSesion, setGuardandoSesion] = useState(false);
  const [sessionActionError, setSessionActionError] = useState('');
  const [procesandoTareaId, setProcesandoTareaId] = useState(null);
  const [guardandoCita, setGuardandoCita] = useState(false);
  const [procesandoCitaId, setProcesandoCitaId] = useState(null);
  const [appointmentActionError, setAppointmentActionError] = useState('');
  const [guardandoListaEspera, setGuardandoListaEspera] = useState(false);
  const [procesandoListaEsperaId, setProcesandoListaEsperaId] = useState(null);
  const [waitlistActionError, setWaitlistActionError] = useState('');
  const [savingAvailability, setSavingAvailability] = useState(false);
  const [availabilityActionError, setAvailabilityActionError] = useState('');
  const [savingAvailabilityException, setSavingAvailabilityException] = useState(false);
  const [availabilityExceptionActionError, setAvailabilityExceptionActionError] = useState('');
  const [currentUser, setCurrentUser] = useState(null);
  const calendarNavigation = useRef(null);
  const [calendarCare, setCalendarCare] = useState(null);
  const [notesOrigin, setNotesOrigin] = useState(null);
  const [invitationSession, setInvitationSession] = useState(0);
  const [authLoading, setAuthLoading] = useState(true);
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [registrationError, setRegistrationError] = useState('');
  const [registrationSuccess, setRegistrationSuccess] = useState('');
  const [registeringAccount, setRegisteringAccount] = useState(false);
  const [passwordResetError, setPasswordResetError] = useState('');
  const [passwordResetSuccess, setPasswordResetSuccess] = useState('');
  const [passwordResetPreview, setPasswordResetPreview] = useState(null);
  const [resettingPassword, setResettingPassword] = useState(false);
  const [reviewingPsychologistId, setReviewingPsychologistId] = useState(null);
  const [processingRelationshipId, setProcessingRelationshipId] = useState(null);
  const [backofficeActionError, setBackofficeActionError] = useState('');
  const [relationshipActionError, setRelationshipActionError] = useState('');
  const [relationshipInvitePreview, setRelationshipInvitePreview] = useState(null);
  const [uiFeedback, setUiFeedback] = useState(null);

  const isPsychologist = currentUser?.role === 'psychologist';
  const isBackoffice = ['admin', 'support', 'superadmin'].includes(currentUser?.role || '');
  const bilateralEnabled = import.meta.env?.VITE_BILATERAL_ENABLED === 'true';
  const patientCare = bilateralEnabled && currentUser?.role === 'patient';
  const invitationScope = patientCare && !authLoading && getAuthToken()
    ? JSON.stringify([currentUser.id, invitationSession])
    : null;
  const receivedInvitations = useReceivedInvitations(invitationScope, apiRequest);
  const pendingCount = receivedInvitations.actionable.length;
  const unifiedScope = bilateralEnabled && unifiedCareEnabled && import.meta.env?.VITE_ADMISSION_ENABLED === 'true'
    && (isPsychologist || patientCare) && !authLoading && getAuthToken()
    ? JSON.stringify([currentUser.id, currentUser.role, invitationSession]) : null;
  const careOverview = useCareOverview(unifiedScope, isPsychologist, vistaActiva === 'appointments');
  const requestNavigation = usePublicCareRequests(unifiedScope, currentUser?.id, currentUser?.role, setVistaActiva);
  const {requestEntry, returnProfessional, careProcess} = requestNavigation;
  const actionCount = pendingCount + careOverview.count + requestNavigation.count;
  const todayDate = getTodayDateString();
  const todayAppointments = useMemo(() => filterAppointmentsByDate(appointments, todayDate), [appointments, todayDate]);

  useEffect(() => {
    if (!uiFeedback) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      setUiFeedback(null);
    }, 4500);

    return () => window.clearTimeout(timeoutId);
  }, [uiFeedback]);

  const showUiFeedback = (type, message) => {
    setUiFeedback({
      id: Date.now(),
      type,
      message,
    });
  };

  const showSuccessFeedback = (message) => showUiFeedback('success', message);
  const showErrorFeedback = (message) => showUiFeedback('error', message);
  const showWarningFeedback = (message) => showUiFeedback('warning', message);

  const resetSessionState = () => {
    sessionEpoch.current += 1;
    receivedInvitations.clear();
    setInvitationSession(value => value + 1);
    setCalendarCare(null);
    setNotesOrigin(null);
    clinicalAccess.current = { generation: clinicalAccess.current.generation + 1, denied: false };
    patientRevisions.current.clear();
    clinicalRecordSyncRef.current.clear();
    setClinicalRecordSync({});
    followUpRequests.current.clear();
    setVistaActiva('dashboard');
    requestNavigation.clearDestination();
    setPacienteSeleccionado(null);
    setSessionDraftAppointmentId(null);
    setAppointmentsViewContext({ date: '', nonce: 0 });
    setPacientes([]);
    setAppointments([]);
    setAppointmentWaitlist([]);
    setAvailability([]);
    setAvailabilityDraft([]);
    setAvailabilityExceptions([]);
    setReminders([]);
    setBackofficeUsers([]);
    setPendingPsychologists([]);
    setCareRelationships([]);
    setAuditLogs([]);
    setNotasTemp('');
    setErrorCarga('');
    setAppointmentActionError('');
    setWaitlistActionError('');
    setAvailabilityActionError('');
    setAvailabilityExceptionActionError('');
    setSessionActionError('');
    setGuardandoSesion(false);
    setCargandoDatos(false); setProcesandoTareaId(null);
    setGuardandoCita(false); setProcesandoCitaId(null); setGuardandoListaEspera(false); setProcesandoListaEsperaId(null);
    setGuardandoNotas(false); setGuardandoPerfilPaciente(false); setGuardandoPaciente(false);
    setSavingAvailability(false); setSavingAvailabilityException(false);
    setUiFeedback(null);
    setReviewingPsychologistId(null);
    setProcessingRelationshipId(null);
    setBackofficeActionError('');
    setRelationshipActionError('');
    setRelationshipInvitePreview(null);
    setMostrarModalNuevoPaciente(false);
    setNuevoPacienteForm({ nombre: '', edad: '', motivo: '', riesgo: 'sin riesgo' });
    setPasswordResetError('');
    setPasswordResetSuccess('');
    setPasswordResetPreview(null);
    setResettingPassword(false);
  };

  const beginClinicalOperation = useCallback(({ allowDenied = false } = {}) => {
    const token = getAuthToken();
    const session = sessionEpoch.current;
    const access = clinicalAccess.current.generation;
    return () => Boolean(token) && getAuthToken() === token && sessionEpoch.current === session &&
      clinicalAccess.current.generation === access && (allowDenied || !clinicalAccess.current.denied);
  }, []);

  const advancePatientRevision = useCallback((patientId) => {
    patientRevisions.current.set(patientId, (patientRevisions.current.get(patientId) || 0) + 1);
  }, []);

  const setClinicalRecordSyncEntry = useCallback((patientId, entry) => {
    clinicalRecordSyncRef.current.set(patientId, entry);
    setClinicalRecordSync(previous => ({ ...previous, [patientId]: entry }));
  }, []);

  const markClinicalNoteConfirmed = useCallback((patientId) => {
    const previous = clinicalRecordSyncRef.current.get(patientId);
    setClinicalRecordSyncEntry(patientId, {
      patientId, session: sessionEpoch.current, access: clinicalAccess.current.generation,
      version: (previous?.version || 0) + 1, pending: true, status: 'pending',
    });
  }, [setClinicalRecordSyncEntry]);

  const isClinicalRecordPending = (patientId) => Boolean(clinicalRecordSyncRef.current.get(patientId)?.pending);

  const finishClinicalRecordRead = useCallback((patientId, version, status) => {
    const entry = clinicalRecordSyncRef.current.get(patientId);
    if (!entry?.pending || entry.version !== version || entry.session !== sessionEpoch.current ||
        entry.access !== clinicalAccess.current.generation || clinicalAccess.current.denied) return;
    setClinicalRecordSyncEntry(patientId, { ...entry, pending: status !== 'current', status });
  }, [setClinicalRecordSyncEntry]);

  const invalidateClinicalAccess = useCallback(() => {
    clinicalAccess.current = { generation: clinicalAccess.current.generation + 1, denied: true };
    followUpRequests.current.clear();
    clinicalRecordSyncRef.current.clear(); setClinicalRecordSync({});
    setPacientes([]); setPacienteSeleccionado(null); setAppointments([]); setReminders([]); setCareRelationships([]);
    setAppointmentWaitlist([]); setAvailability([]); setAvailabilityDraft([]); setAvailabilityExceptions([]);
    setNotasTemp('');
    setCargandoDatos(false); setGuardandoSesion(false);
    setGuardandoPaciente(false); setGuardandoNotas(false); setGuardandoPerfilPaciente(false);
    setProcesandoTareaId(null);
    setGuardandoCita(false); setProcesandoCitaId(null); setGuardandoListaEspera(false); setProcesandoListaEsperaId(null);
    setSavingAvailability(false); setSavingAvailabilityException(false); setProcessingRelationshipId(null);
    setErrorCarga('Ya no tienes acceso a este expediente. Vuelve a comprobar tu sesión.');
  }, []);

  const commitPatientRows = useCallback((rows, revisions, isCurrent) => {
    if (!isCurrent()) return;
    const updates = rows.map(row => {
      const id = String(row.id);
      const stale = (revisions.get(id) || 0) !== (patientRevisions.current.get(id) || 0);
      if (stale) return { id, patient: null };
      advancePatientRevision(id);
      return { id, patient: mapBackendPatientToUiPatient(row) };
    });
    const apply = (previous, entry) => entry?.patient ? preservePatientFollowUp(previous, entry.patient) : previous;
    setPacientes(previous => !isCurrent() ? previous :
      updates.map(entry => apply(previous.find(patient => patient.id === entry.id), entry)).filter(Boolean));
    setPacienteSeleccionado(previous => {
      if (!isCurrent() || !previous) return previous;
      const entry = updates.find(update => update.id === previous.id);
      return entry ? apply(previous, entry) : null;
    });
  }, [advancePatientRevision]);

  const refreshBackofficeData = useCallback(async () => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    const [users, pending, relationships, nextAuditLogs] = await Promise.all([
      getBackofficeUsers(),
      getPendingPsychologists(),
      getCareRelationships(),
      getAuditLogs(),
    ]);
    if (!isCurrent()) return false;
    setBackofficeUsers(users);
    setPendingPsychologists(pending);
    setCareRelationships(relationships);
    setAuditLogs(nextAuditLogs);
  }, [beginClinicalOperation]);

  const refreshPatientFollowUp = useCallback(async (patientId) => {
    if (currentUser?.role !== 'patient' || String(currentUser.patientId) !== String(patientId)) return false;
    const isAccessCurrent = beginClinicalOperation();
    if (!isAccessCurrent()) return false;
    const revision = patientRevisions.current.get(patientId) || 0;
    const requestId = (followUpRequests.current.get(patientId) || 0) + 1;
    followUpRequests.current.set(patientId, requestId);
    const isCurrent = () => isAccessCurrent() && followUpRequests.current.get(patientId) === requestId;
    const update = transform => {
      setPacientes(previous => previous.map(patient => patient.id === patientId ? transform(patient) : patient));
      setPacienteSeleccionado(previous => previous?.id === patientId ? transform(previous) : previous);
    };
    if (!isCurrent()) return false;
    update(patient => ({ ...patient, seguimientoEstado: 'loading' }));
    try {
      const followUp = await getPatientFollowUp(patientId);
      if (!isCurrent()) return false;
      if ((patientRevisions.current.get(patientId) || 0) !== revision) {
        update(patient => patient.seguimientoEstado === 'loading' ? { ...patient, seguimientoEstado: 'error' } : patient);
        return false;
      }
      advancePatientRevision(patientId);
      update(patient => ({
        ...patient,
        seguimiento: mapBackendFollowUpToUiFollowUp(followUp),
        tareas: [...followUp.consultations.flatMap(entry => entry.tasks), ...followUp.unassignedTasks].map(mapBackendTaskToUiTask),
        seguimientoEstado: 'ready',
      }));
      return true;
    } catch (error) {
      if (!isAccessCurrent()) return false;
      if ([401, 403, 404].includes(error.status)) {
        invalidateClinicalAccess();
      } else if (isCurrent()) {
        update(patient => ({ ...patient, seguimientoEstado: 'error' }));
      }
      return false;
    }
  }, [currentUser, beginClinicalOperation, advancePatientRevision, invalidateClinicalAccess]);

  const cargarDatos = useCallback(async ({ recheckAccess = false } = {}) => {
    if (!currentUser) {
      return;
    }

    let isCurrent = beginClinicalOperation({ allowDenied: recheckAccess });
    if (!isCurrent()) return;
    const revisions = new Map(patientRevisions.current);
    setCargandoDatos(true);
    setErrorCarga('');

    try {
      if (['admin', 'support', 'superadmin'].includes(currentUser.role)) {
        await refreshBackofficeData();
        if (!isCurrent()) return;
        setPacientes([]);
        setAppointments([]);
        setAppointmentWaitlist([]);
        setAvailability([]);
        setAvailabilityDraft([]);
        setAvailabilityExceptions([]);
        setReminders([]);
        return;
      }

      const commonRequests = [getPatients(), getAppointments(), getMyReminders(), getCareRelationships()];
      let backendPatients;
      let backendAppointments;
      let backendReminders;
      let backendRelationships;
      let backendWaitlist = [];
      let backendAvailability = [];
      let backendAvailabilityExceptions = [];

      if (currentUser.role === 'psychologist') {
        [
          backendPatients,
          backendAppointments,
          backendReminders,
          backendRelationships,
          backendWaitlist,
          backendAvailability,
          backendAvailabilityExceptions,
        ] = await Promise.all([
          ...commonRequests,
          getAppointmentWaitlist(),
          getMyAvailability(),
          getMyAvailabilityExceptions(),
        ]);
      } else {
        [backendPatients, backendAppointments, backendReminders, backendRelationships] = await Promise.all(commonRequests);
      }

      if (!isCurrent()) return;
      let recheckedFollowUp = null;
      if (clinicalAccess.current.denied) {
        // Only the explicit button may probe again. All required reads must succeed.
        if (currentUser.role === 'patient') {
          recheckedFollowUp = await getPatientFollowUp(String(currentUser.patientId));
          if (!isCurrent()) return;
        }
        clinicalAccess.current = { generation: clinicalAccess.current.generation + 1, denied: false };
        // A clinical retry can finish after the user opens a preclinical screen.
        setVistaActiva(view => ['admissions', 'my-patients', 'my-care', 'account'].includes(view) || (view === 'appointments' && unifiedCareEnabled) ? view : 'dashboard');
        isCurrent = beginClinicalOperation();
      }
      const patientRows = recheckedFollowUp ? backendPatients.map(patient =>
        String(patient.id) === String(currentUser.patientId) ? { ...patient, followUp: recheckedFollowUp, tasks: [
          ...recheckedFollowUp.consultations.flatMap(entry => entry.tasks), ...recheckedFollowUp.unassignedTasks,
        ] } : patient) : backendPatients;
      commitPatientRows(patientRows, revisions, isCurrent);
      setAppointments(sortAppointments(backendAppointments.map(mapBackendAppointmentToUiAppointment)));
      setReminders(backendReminders);
      setCareRelationships(backendRelationships);
      if (currentUser.role === 'psychologist') {
        setAppointmentWaitlist(backendWaitlist.map(mapBackendWaitlistToUiWaitlistEntry));
        setAvailability(backendAvailability);
        setAvailabilityDraft(backendAvailability);
        setAvailabilityExceptions(backendAvailabilityExceptions);
      } else {
        setAppointmentWaitlist([]);
        setAvailability([]);
        setAvailabilityDraft([]);
        setAvailabilityExceptions([]);
      }
      if (!recheckedFollowUp && currentUser.role === 'patient' && backendPatients.some(patient => String(patient.id) === String(currentUser.patientId))) {
        void refreshPatientFollowUp(String(currentUser.patientId));
      }
    } catch (error) {
      if (!isCurrent()) return;
      if ([401, 403, 404].includes(error.status)) {
        invalidateClinicalAccess();
        return;
      }
      if (clinicalAccess.current.denied) {
        setErrorCarga('No se pudo comprobar el acceso. El expediente sigue bloqueado; puedes reintentar.');
        return;
      }
      setErrorCarga(error.message || 'No se pudieron cargar los datos del tablero.');
    } finally {
      if (isCurrent()) setCargandoDatos(false);
    }
  }, [currentUser, refreshBackofficeData, refreshPatientFollowUp, beginClinicalOperation, commitPatientRows, invalidateClinicalAccess]);

  useEffect(() => {
    const bootstrapSession = async () => {
      const token = getAuthToken();
      const epoch = sessionEpoch.current;
      const isCurrent = () => getAuthToken() === token && sessionEpoch.current === epoch;

      if (!token) {
        setAuthLoading(false);
        return;
      }

      try {
        const user = await getCurrentUser();
        if (isCurrent()) setCurrentUser(user);
      } catch {
        if (isCurrent()) {
          logout();
          resetSessionState();
        }
      } finally {
        setAuthLoading(false);
      }
    };

    bootstrapSession();
  }, []);

  useEffect(() => {
    if (!currentUser) {
      return;
    }

    cargarDatos();
  }, [currentUser, cargarDatos]);

  const handleLogin = async (credentials) => {
    if (loggingIn) {
      return;
    }

    setLoggingIn(true);
    setLoginError('');
    setRegistrationError('');
    setRegistrationSuccess('');
    setPasswordResetError('');
    setPasswordResetSuccess('');
    setPasswordResetPreview(null);

    const epoch = sessionEpoch.current;
    try {
      const session = await login(credentials);
      if (sessionEpoch.current !== epoch) return;
      if(session.sessionKind==='restricted') {
        setCurrentUser(null);resetSessionState();onRestrictedSession(session.restrictedToken);return;
      }
      if (getAuthToken() !== session.token) return;
      const professional = publicCareRequestsEnabled && selectedProfessional();
      if (professional && session.user.role === 'patient' && !new URLSearchParams(window.location.search).has('atencion')) {
        window.location.assign('/directorio/' + professional);
        return;
      }
      setCurrentUser(session.user);
      resetSessionState();
    } catch (error) {
      setLoginError(error.message || 'No se pudo iniciar sesion.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleRegisterPatient = async (payload) => {
    if (registeringAccount) {
      return false;
    }

    setRegisteringAccount(true);
    setRegistrationError('');
    setRegistrationSuccess('');
    setLoginError('');
    setPasswordResetError('');
    setPasswordResetSuccess('');
    setPasswordResetPreview(null);

    try {
      await registerPatient(payload);
      setRegistrationSuccess('Si los datos permiten el registro, ya puedes iniciar sesión. Si tienes cuenta, utiliza tu acceso habitual.');
      return true;
    } catch (error) {
      setRegistrationError(patientRegistrationError(error));
      return false;
    } finally {
      setRegisteringAccount(false);
    }
  };

  const handleRegisterPsychologist = async (payload) => {
    if (registeringAccount) {
      return false;
    }

    setRegisteringAccount(true);
    setRegistrationError('');
    setRegistrationSuccess('');
    setLoginError('');
    setPasswordResetError('');
    setPasswordResetSuccess('');
    setPasswordResetPreview(null);

    try {
      await registerPsychologist(payload);
      setRegistrationSuccess(import.meta.env.VITE_MANUAL_ACCREDITATION_ENABLED==='true'
        ? 'Si tus datos permiten el registro, inicia sesión para presentar tus credenciales y consultar el estado de tu acreditación.'
        : 'Tu cuenta profesional fue creada y quedo pendiente de revision. Te avisaremos cuando sea aprobada para iniciar sesion.');
      return true;
    } catch (error) {
      setRegistrationError(error.message || 'No se pudo crear la cuenta de psicologo.');
      return false;
    } finally {
      setRegisteringAccount(false);
    }
  };

  const handleRequestPasswordReset = async (payload) => {
    if (resettingPassword) {
      return false;
    }

    setResettingPassword(true);
    setPasswordResetError('');
    setPasswordResetSuccess('');
    setPasswordResetPreview(null);
    setLoginError('');
    setRegistrationError('');

    try {
      const result = await requestPasswordReset(payload);
      setPasswordResetSuccess('Si el correo existe, ya dejamos listo un enlace de recuperacion. En esta fase de desarrollo tambien mostramos una vista previa para probar el flujo sin email.');
      setPasswordResetPreview(result.preview || null);
      return true;
    } catch (error) {
      setPasswordResetError(error.message || 'No se pudo iniciar la recuperacion de acceso.');
      return false;
    } finally {
      setResettingPassword(false);
    }
  };

  const handleConfirmPasswordReset = async (payload) => {
    if (resettingPassword) {
      return false;
    }

    setResettingPassword(true);
    setPasswordResetError('');
    setPasswordResetSuccess('');

    try {
      await confirmPasswordReset(payload);
      setPasswordResetSuccess('La contrasena se actualizo correctamente. Ya puedes iniciar sesion con la nueva clave.');
      setPasswordResetPreview(null);
      return true;
    } catch (error) {
      setPasswordResetError(error.message || 'No se pudo restablecer la contrasena.');
      return false;
    } finally {
      setResettingPassword(false);
    }
  };

  useEffect(() => {
    const endSession = () => {
      setCurrentUser(null);
      setAuthLoading(false);
      resetSessionState();
    };
    const storageChanged = event => {
      if (storageEndedSession(event)) endSession();
    };
    window.addEventListener('storage', storageChanged);
    window.addEventListener('psicopanel-session-ended', endSession);
    return () => {
      window.removeEventListener('storage', storageChanged);
      window.removeEventListener('psicopanel-session-ended', endSession);
    };
  }, []);

  const handleLogout = () => {
    logout();
    setCurrentUser(null);
    resetSessionState();
  };

  const handleReviewPsychologist = async (userId, payload) => {
    if (!isBackoffice || reviewingPsychologistId) {
      return false;
    }

    setReviewingPsychologistId(userId);
    setBackofficeActionError('');

    try {
      const reviewedUser = await reviewPsychologist(userId, payload);
      syncBackofficeUserState(reviewedUser);
      showSuccessFeedback('Solicitud de psicologo actualizada correctamente.');
      return true;
    } catch (error) {
      setBackofficeActionError(error.message || 'No se pudo actualizar la revision del psicologo.');
      return false;
    } finally {
      setReviewingPsychologistId(null);
    }
  };

  const syncCareRelationshipState = (nextRelationship) => {
    setCareRelationships((currentRelationships) => {
      const existingRelationshipIndex = currentRelationships.findIndex((relationship) => relationship.id === nextRelationship.id);

      if (existingRelationshipIndex === -1) {
        return [nextRelationship, ...currentRelationships];
      }

      return currentRelationships.map((relationship) => (relationship.id === nextRelationship.id ? nextRelationship : relationship));
    });
  };

  const handleCreateCareRelationship = async (payload) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (!isBackoffice || processingRelationshipId) {
      return false;
    }

    setProcessingRelationshipId('new');
    setBackofficeActionError('');

    try {
      const relationship = await createCareRelationship(payload);
      if (!isCurrent()) return false;
      syncCareRelationshipState(relationship);
      showSuccessFeedback('Relacion paciente-psicologo creada correctamente.');
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      setBackofficeActionError(error.message || 'No se pudo crear la relacion paciente-psicologo.');
      return false;
    } finally {
      if (isCurrent()) {
        setProcessingRelationshipId(null);
      }
    }
  };

  const handleUpdateCareRelationship = async (relationshipId, payload) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (!isBackoffice || processingRelationshipId) {
      return false;
    }

    setProcessingRelationshipId(relationshipId);
    setBackofficeActionError('');

    try {
      const relationship = await updateCareRelationship(relationshipId, payload);
      if (!isCurrent()) return false;
      syncCareRelationshipState(relationship);
      showSuccessFeedback('Relacion paciente-psicologo actualizada correctamente.');
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      setBackofficeActionError(error.message || 'No se pudo actualizar la relacion paciente-psicologo.');
      return false;
    } finally {
      if (isCurrent()) {
        setProcessingRelationshipId(null);
      }
    }
  };

  const handleRequestCareRelationship = async (payload) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (currentUser?.role !== 'patient' || processingRelationshipId) {
      return false;
    }

    setProcessingRelationshipId('request');
    setRelationshipActionError('');

    try {
      const relationship = await requestCareRelationship(payload);
      if (!isCurrent()) return false;
      syncCareRelationshipState(relationship);
      showSuccessFeedback('Solicitud enviada al psicologo. Quedara pendiente hasta que la revise.');
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      setRelationshipActionError(error.message || 'No se pudo enviar la solicitud de vinculo.');
      return false;
    } finally {
      if (isCurrent()) {
        setProcessingRelationshipId(null);
      }
    }
  };

  const handleInviteCareRelationship = async (payload) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (currentUser?.role !== 'psychologist' || processingRelationshipId) {
      return false;
    }

    setProcessingRelationshipId('invite');
    setRelationshipActionError('');
    setRelationshipInvitePreview(null);

    try {
      const relationship = await inviteCareRelationship(payload);
      if (!isCurrent()) return false;
      syncCareRelationshipState(relationship);
      setRelationshipInvitePreview(relationship.invitePreview || null);
      showSuccessFeedback('Invitacion enviada al paciente para vincular su expediente.');
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      setRelationshipActionError(error.message || 'No se pudo enviar la invitacion al paciente.');
      return false;
    } finally {
      if (isCurrent()) {
        setProcessingRelationshipId(null);
      }
    }
  };

  const handleRespondToCareRelationship = async (relationshipId, payload) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (!['patient', 'psychologist'].includes(currentUser?.role || '') || processingRelationshipId) {
      return false;
    }

    setProcessingRelationshipId(relationshipId);
    setRelationshipActionError('');

    try {
      const relationship = await respondToCareRelationship(relationshipId, payload);
      if (!isCurrent()) return false;
      syncCareRelationshipState(relationship);

      if (currentUser?.role === 'psychologist' && payload.status === 'active') {
        try {
          const revisions = new Map(patientRevisions.current);
          const refreshedPatients = await getPatients();
          if (!isCurrent()) return false;
          commitPatientRows(refreshedPatients, revisions, isCurrent);
        } catch (error) {
          if (!isCurrent()) return false;
          if ([403, 404].includes(error.status)) {
            invalidateClinicalAccess();
            return false;
          }
          // Keep current state if background refresh fails.
        }
      }

      showSuccessFeedback(
        payload.status === 'active'
          ? 'Vinculo confirmado correctamente.'
          : 'Solicitud de vinculo rechazada.',
      );
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      setRelationshipActionError(error.message || 'No se pudo responder la solicitud de vinculo.');
      return false;
    } finally {
      if (isCurrent()) {
        setProcessingRelationshipId(null);
      }
    }
  };

  const handleAcceptCareRelationshipByCode = async (payload) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (currentUser?.role !== 'patient' || processingRelationshipId) {
      return false;
    }

    setProcessingRelationshipId('accept-code');
    setRelationshipActionError('');

    try {
      const relationship = await acceptCareRelationshipByCode(payload);
      if (!isCurrent()) return false;
      syncCareRelationshipState(relationship);
      showSuccessFeedback('Invitacion aceptada correctamente. El vinculo clinico ya quedo activo.');
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      setRelationshipActionError(error.message || 'No se pudo aceptar el codigo de invitacion.');
      return false;
    } finally {
      if (isCurrent()) {
        setProcessingRelationshipId(null);
      }
    }
  };

  const syncPatientState = (patientId, transform) => {
    const update = patient => clinicalAccess.current.denied ? patient : transform(patient);
    setPacientes(previous => previous.map(patient => patient.id === patientId ? update(patient) : patient));
    setPacienteSeleccionado(previous => previous?.id === patientId ? update(previous) : previous);
  };

  const syncAppointmentsState = (updater) => {
    setAppointments((currentAppointments) => sortAppointments(typeof updater === 'function' ? updater(currentAppointments) : updater));
  };

  const syncBackofficeUserState = (nextUser) => {
    setBackofficeUsers((currentUsers) => {
      const existingUserIndex = currentUsers.findIndex((user) => user.id === nextUser.id);

      if (existingUserIndex === -1) {
        return [nextUser, ...currentUsers];
      }

      return currentUsers.map((user) => (user.id === nextUser.id ? nextUser : user));
    });
    setPendingPsychologists((currentPendingUsers) => currentPendingUsers.filter((user) => user.id !== nextUser.id));
  };

  const refreshSelectedPatient = async (patientId) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return { status: 'invalidated' };
    const revision = patientRevisions.current.get(patientId) || 0;
    const confirmedVersion = clinicalRecordSyncRef.current.get(patientId)?.version || 0;
    finishClinicalRecordRead(patientId, confirmedVersion, 'refreshing');
    try {
      const refreshedPatient = await getPatient(patientId);
      if (!isCurrent()) return { status: 'invalidated' };
      if (revision !== (patientRevisions.current.get(patientId) || 0) ||
          confirmedVersion !== (clinicalRecordSyncRef.current.get(patientId)?.version || 0)) {
        finishClinicalRecordRead(patientId, confirmedVersion, 'pending');
        return { status: 'conflict' };
      }
      if (String(refreshedPatient.id) !== String(patientId)) throw new Error('El expediente recibido no corresponde al paciente solicitado.');
      const uiPatient = mapBackendPatientToUiPatient(refreshedPatient);
      advancePatientRevision(patientId);
      syncPatientState(patientId, previous => preservePatientFollowUp(previous, uiPatient));
      finishClinicalRecordRead(patientId, confirmedVersion, 'current');
      if (currentUser?.role === 'patient') void refreshPatientFollowUp(patientId);
      return { status: 'applied', patient: uiPatient };
    } catch (error) {
      if (isCurrent()) {
        finishClinicalRecordRead(patientId, confirmedVersion, 'pending');
        if ([401, 403, 404].includes(error.status)) invalidateClinicalAccess();
      }
      throw error;
    }
  };

  const refreshClinicalRecord = async (patientId) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent() || !isPsychologist || !pacientes.some(patient => patient.id === patientId) ||
        clinicalRecordSyncRef.current.get(patientId)?.status === 'refreshing') return false;
    try {
      const refreshed = await refreshSelectedPatient(patientId);
      if (!isCurrent()) return false;
      return refreshed.status === 'applied';
    } catch (error) {
      if (!isCurrent()) return false;
      showErrorFeedback(error.message || 'No se pudo actualizar el expediente. Puedes reintentar.');
      return false;
    }
  };

  const refreshAppointmentsAndWaitlist = useCallback(async () => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (!currentUser) {
      return;
    }

    const requests = [getAppointments()];

    if (currentUser.role === 'psychologist') {
      requests.push(getAppointmentWaitlist());
    }

    try {
      const [backendAppointments, backendWaitlist = []] = await Promise.all(requests);
      if (!isCurrent()) return false;
      setAppointments(sortAppointments(backendAppointments.map(mapBackendAppointmentToUiAppointment)));

      if (currentUser.role === 'psychologist') {
        setAppointmentWaitlist(backendWaitlist.map(mapBackendWaitlistToUiWaitlistEntry));
      } else {
        setAppointmentWaitlist([]);
      }
    } catch (error) {
      if (!isCurrent()) return false;
      if ([403, 404].includes(error.status)) invalidateClinicalAccess();
      // Keep current state if this background refresh fails.
    }
  }, [currentUser, beginClinicalOperation, invalidateClinicalAccess]);

  const refreshReminders = async () => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (!currentUser) {
      return;
    }

    try {
      const nextReminders = await getMyReminders();
      if (!isCurrent()) return false;
      setReminders(nextReminders);
    } catch (error) {
      if (!isCurrent()) return false;
      if ([403, 404].includes(error.status)) invalidateClinicalAccess();
      // Keep the current reminders on screen if the refresh fails.
    }
  };

  const abrirNotas = (paciente, options = {}) => {
    if (clinicalAccess.current.denied) return;
    const pacienteActualizado = options.preferProvided ? paciente :
      pacientes.find((currentPatient) => currentPatient.id === paciente.id) || paciente;
    setPacienteSeleccionado(pacienteActualizado);
    setNotesOrigin(options.origin ?? null);
    setSessionDraftAppointmentId(options.appointmentId || null);
    setSessionActionError('');
    setNotasTemp(pacienteActualizado.notas || '');
    setVistaActiva('notas');
  };

  const abrirAgenda = (date = '', openConfiguration = false, anchorDate, agendaDay, openWaitlist = false) => {
    setAppointmentsViewContext({ date, openConfiguration, anchorDate, agendaDay, openWaitlist, nonce: Date.now() });
    navigateFromMenu('appointments', true);
  };

  const handleInputChange = (e) => {
    const { name, type, checked, value } = e.target;
    setNuevoPacienteForm({ ...nuevoPacienteForm, [name]: type === 'checkbox' ? checked : value });
  };

  const guardarNuevoPaciente = async (e) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    e.preventDefault();

    if (!isPsychologist || !nuevoPacienteForm.nombre.trim() || guardandoPaciente) {
      return;
    }

    setGuardandoPaciente(true);

    try {
      const createdPatient = await createPatient(
        mapUiPatientToBackendPatient({
          ...nuevoPacienteForm,
          notas: '',
          ultimaSesion: null,
          estado: 'active',
        }),
      );
      if (!isCurrent()) return false;

      setPacientes((currentPatients) => [...currentPatients, mapBackendPatientToUiPatient(createdPatient)]);
      setNuevoPacienteForm({ nombre: '', edad: '', motivo: '', riesgo: 'sin riesgo' });
      setMostrarModalNuevoPaciente(false);
      showSuccessFeedback('Paciente creado correctamente.');
    } catch (error) {
      if (!isCurrent()) return false;
      showErrorFeedback(error.message || 'No se pudo crear el paciente.');
    } finally {
      if (isCurrent()) {
        setGuardandoPaciente(false);
      }
    }
  };

  const guardarNotas = async () => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (!isPsychologist || !pacienteSeleccionado || guardandoNotas) {
      return;
    }

    const patientToUpdate = pacientes.find((patient) => patient.id === pacienteSeleccionado.id) || pacienteSeleccionado;

    const patientId = patientToUpdate.id;
    const submittedNotes = notasTemp;
    advancePatientRevision(patientId);
    setGuardandoNotas(true);

    try {
      const updatedApiPatient = await updatePatient(patientId, { notes: submittedNotes });
      if (!isCurrent()) return false;
      advancePatientRevision(patientId);
      syncPatientState(patientId, current => ({ ...current, notas: updatedApiPatient.notes || '' }));
      setNotasTemp(current => current === submittedNotes ? (updatedApiPatient.notes || '') : current);
      showSuccessFeedback('Expediente actualizado correctamente.');
    } catch (error) {
      if (!isCurrent()) return false;
      advancePatientRevision(patientId);
      showErrorFeedback(error.message || 'No se pudieron guardar las notas.');
    } finally {
      if (isCurrent()) {
        setGuardandoNotas(false);
      }
    }
  };

  const actualizarPerfilPaciente = async (changes) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (!isPsychologist || !pacienteSeleccionado || guardandoPerfilPaciente) {
      return false;
    }

    const patientToUpdate = pacientes.find((patient) => patient.id === pacienteSeleccionado.id) || pacienteSeleccionado;
    const patientId = patientToUpdate.id;
    const mapped = mapUiPatientToBackendPatient({ ...patientToUpdate, ...changes });
    const payload = { riskLevel: mapped.riskLevel, status: mapped.status, reasonForConsultation: mapped.reasonForConsultation };
    advancePatientRevision(patientId);
    setGuardandoPerfilPaciente(true);

    try {
      const updatedApiPatient = await updatePatient(patientId, payload);
      // HTTP success confirms persistence; false below means no effect on the current UI.
      if (!isCurrent()) return false;
      advancePatientRevision(patientId);
      const updatedPatient = mapBackendPatientToUiPatient(updatedApiPatient);
      syncPatientState(patientId, current => ({
        ...current, riesgo: updatedPatient.riesgo, estado: updatedPatient.estado, motivo: updatedPatient.motivo,
      }));
      showSuccessFeedback('Ficha del paciente actualizada.');
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      advancePatientRevision(patientId);
      showErrorFeedback(error.message || 'No se pudo actualizar la ficha del paciente.');
      return false;
    } finally {
      if (isCurrent()) {
        setGuardandoPerfilPaciente(false);
      }
    }
  };

  const isIdentitySessionCurrent = (() => {
    const token = getAuthToken();
    const epoch = sessionEpoch.current;
    return () => Boolean(token) && getAuthToken() === token && sessionEpoch.current === epoch;
  })();

  const handleIdentityUpdated = ({ firstName, lastName }) => {
    if (!isIdentitySessionCurrent() || currentUser?.role !== 'patient') return;
    advancePatientRevision(String(currentUser.patientId));
    const nombre = (firstName + ' ' + lastName).trim();
    setCurrentUser(current => current?.id === currentUser.id ? { ...current, firstName, lastName, fullName: nombre } : current);
    setPacientes(current => current.map(patient => patient.id === currentUser.patientId ? { ...patient, nombre } : patient));
    setPacienteSeleccionado(current => current?.id === currentUser.patientId ? { ...current, nombre } : current);
  };

  const toggleTask = async (taskId, fromPatientId) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    const patient = fromPatientId ? pacientes.find(item => item.id === fromPatientId) : pacienteSeleccionado;
    if (!patient || procesandoTareaId) {
      return;
    }

    const task = patient.tareas.find((currentTask) => currentTask.id === taskId);

    if (!task) {
      return;
    }

    const patientId = patient.id;
    advancePatientRevision(patientId);
    setProcesandoTareaId(taskId);

    try {
      const updatedTask = await updatePatientTask(patientId, taskId, {
        completed: !task.completada,
      });
      if (!isCurrent()) return false;

      const uiTask = mapBackendTaskToUiTask(updatedTask);
      advancePatientRevision(patientId);
      syncPatientState(patientId, patient => ({
        ...patient,
        tareas: patient.tareas.map(currentTask => currentTask.id === taskId ? { ...currentTask, completada: uiTask.completada } : currentTask),
      }));
      await refreshReminders();
      if (!isCurrent()) return false;
    } catch (error) {
      if (!isCurrent()) return false;
      if ([401, 403, 404].includes(error.status)) invalidateClinicalAccess();
      advancePatientRevision(patientId);
      showErrorFeedback(error.message || 'No se pudo actualizar la tarea.');
    } finally {
      if (isCurrent()) {
        setProcesandoTareaId(null);
      }
    }
  };

  const removeTask = async (taskId) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (!isPsychologist || !pacienteSeleccionado || procesandoTareaId) {
      return;
    }

    const patientId = pacienteSeleccionado.id;
    advancePatientRevision(patientId);
    setProcesandoTareaId(taskId);

    try {
      await deletePatientTask(patientId, taskId);
      if (!isCurrent()) return false;
      advancePatientRevision(patientId);

      syncPatientState(patientId, patient => ({
        ...patient, tareas: patient.tareas.filter(task => task.id !== taskId),
      }));
      await refreshReminders();
      if (!isCurrent()) return false;
    } catch (error) {
      if (!isCurrent()) return false;
      advancePatientRevision(patientId);
      showErrorFeedback(error.message || 'No se pudo retirar la tarea.');
    } finally {
      if (isCurrent()) {
        setProcesandoTareaId(null);
      }
    }
  };

  const createSession = async (payload, recordVersion) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (!isPsychologist || !pacienteSeleccionado || guardandoSesion) {
      return false;
    }

    const patientId = pacienteSeleccionado.id;
    const expectedVersion = recordVersion ?? clinicalRecordSync[patientId]?.version ?? 0;
    if (isClinicalRecordPending(patientId) || expectedVersion !== (clinicalRecordSyncRef.current.get(patientId)?.version || 0)) {
      setSessionActionError('El expediente necesita actualizarse o este borrador es anterior a otra nota guardada. Recarga el expediente y vuelve a abrir la nota antes de guardar.');
      return { status: 'blocked' };
    }
    advancePatientRevision(patientId);
    setGuardandoSesion(true);
    setSessionActionError('');

    let confirmed = false;
    try {
      await createPatientClinicalNote(patientId, payload);
      if (!isCurrent()) return false;
      advancePatientRevision(patientId);
      confirmed = true;
      markClinicalNoteConfirmed(patientId);
      let refreshed = await refreshSelectedPatient(patientId);
      if (!isCurrent()) return false;
      // One new GET after a revision conflict; never repeat the confirmed write.
      if (refreshed.status === 'conflict') {
        refreshed = await refreshSelectedPatient(patientId);
        if (!isCurrent()) return false;
      }
      if (refreshed.status === 'invalidated') return false;
      setSessionActionError('');
      if (refreshed.status === 'applied') showSuccessFeedback('Nota clinica creada correctamente.');
      else showWarningFeedback('La nota clínica se guardó. La actualización del expediente está pendiente; recarga la página para ver los últimos cambios.');
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      if (confirmed) {
        setSessionActionError('');
        showWarningFeedback('La nota clínica se guardó. No se pudo actualizar el expediente; recarga la página para ver los últimos cambios.');
        return true;
      }
      advancePatientRevision(patientId);
      const details = Array.isArray(error?.details) && error.details.length > 0 ? `\n\n${error.details.join('\n')}` : '';
      setSessionActionError((error.message || 'No se pudo crear la nota clinica.') + details);
      return false;
    } finally {
      if (isCurrent()) {
        setGuardandoSesion(false);
      }
    }
  };

  const updateSession = async (sessionId, payload, recordVersion) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (!isPsychologist || !pacienteSeleccionado || guardandoSesion) {
      return false;
    }

    const patientId = pacienteSeleccionado.id;
    const expectedVersion = recordVersion ?? clinicalRecordSync[patientId]?.version ?? 0;
    if (isClinicalRecordPending(patientId) || expectedVersion !== (clinicalRecordSyncRef.current.get(patientId)?.version || 0)) {
      setSessionActionError('El expediente necesita actualizarse o este borrador es anterior a otra nota guardada. Recarga el expediente y vuelve a abrir la nota antes de guardar.');
      return { status: 'blocked' };
    }
    advancePatientRevision(patientId);
    setGuardandoSesion(true);
    setSessionActionError('');

    let confirmed = false;
    try {
      await updatePatientClinicalNote(patientId, sessionId, payload);
      if (!isCurrent()) return false;
      advancePatientRevision(patientId);
      confirmed = true;
      markClinicalNoteConfirmed(patientId);
      let refreshed = await refreshSelectedPatient(patientId);
      if (!isCurrent()) return false;
      // One new GET after a revision conflict; never repeat the confirmed write.
      if (refreshed.status === 'conflict') {
        refreshed = await refreshSelectedPatient(patientId);
        if (!isCurrent()) return false;
      }
      if (refreshed.status === 'invalidated') return false;
      setSessionActionError('');
      if (refreshed.status === 'applied') showSuccessFeedback('Nota clinica actualizada correctamente.');
      else showWarningFeedback('La nota clínica se guardó. La actualización del expediente está pendiente; recarga la página para ver los últimos cambios.');
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      if (confirmed) {
        setSessionActionError('');
        showWarningFeedback('La nota clínica se guardó. No se pudo actualizar el expediente; recarga la página para ver los últimos cambios.');
        return true;
      }
      advancePatientRevision(patientId);
      const details = Array.isArray(error?.details) && error.details.length > 0 ? `\n\n${error.details.join('\n')}` : '';
      setSessionActionError((error.message || 'No se pudo actualizar la nota clinica.') + details);
      return false;
    } finally {
      if (isCurrent()) {
        setGuardandoSesion(false);
      }
    }
  };

  const handleCreateAppointment = async (appointmentForm) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (!isPsychologist || guardandoCita) {
      return false;
    }

    setGuardandoCita(true);
    setAppointmentActionError('');

    try {
      const createdAppointment = await createAppointment(mapUiAppointmentToBackendAppointment(appointmentForm));
      if (!isCurrent()) return false;
      const uiAppointment = mapBackendAppointmentToUiAppointment(createdAppointment);
      syncAppointmentsState((currentAppointments) => [...currentAppointments, uiAppointment]);
      await refreshAppointmentsAndWaitlist();
      if (!isCurrent()) return false;
      await refreshReminders();
      if (!isCurrent()) return false;
      showSuccessFeedback('Cita creada correctamente.');
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      setAppointmentActionError(error.message || 'No se pudo crear la cita.');
      return false;
    } finally {
      if (isCurrent()) {
        setGuardandoCita(false);
      }
    }
  };

  const handleUpdateAppointment = async (appointmentId, appointmentForm) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (!isPsychologist || guardandoCita) {
      return false;
    }

    setGuardandoCita(true);
    setProcesandoCitaId(appointmentId);
    setAppointmentActionError('');

    try {
      const updatedAppointment = await updateAppointment(appointmentId, mapUiAppointmentToBackendAppointment(appointmentForm));
      if (!isCurrent()) return false;
      const uiAppointment = mapBackendAppointmentToUiAppointment(updatedAppointment);
      syncAppointmentsState((currentAppointments) =>
        currentAppointments.map((appointment) => (appointment.id === appointmentId ? uiAppointment : appointment)),
      );
      await refreshAppointmentsAndWaitlist();
      if (!isCurrent()) return false;
      await refreshReminders();
      if (!isCurrent()) return false;
      showSuccessFeedback('Cita actualizada correctamente.');
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      setAppointmentActionError(error.message || 'No se pudo actualizar la cita.');
      return false;
    } finally {
      if (isCurrent()) {
        setGuardandoCita(false);
        setProcesandoCitaId(null);
      }
    }
  };

  const handleCancelFutureRecurringAppointments = async (appointmentId) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (!isPsychologist || procesandoCitaId) {
      return false;
    }

    setProcesandoCitaId(appointmentId);
    setAppointmentActionError('');

    try {
      await cancelFutureRecurringAppointments(appointmentId);
      if (!isCurrent()) return false;
      showSuccessFeedback('Citas canceladas; sus registros se conservan.');
      await refreshAppointmentsAndWaitlist();
      if (!isCurrent()) return false;
      await refreshReminders();
      if (!isCurrent()) return false;
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      setAppointmentActionError(error.message || 'No se pudieron cancelar las citas futuras de la recurrencia.');
      return false;
    } finally {
      if (isCurrent()) {
        setProcesandoCitaId(null);
      }
    }
  };

  const handleUpdateAppointmentStatus = async (appointment, nextStatus) => {
    if (!appointment) {
      return false;
    }

    return handleUpdateAppointment(appointment.id, {
      ...appointment,
      estado: nextStatus,
    });
  };

  const handleCreateAppointmentWaitlist = async (waitlistForm) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (!isPsychologist || guardandoListaEspera) {
      return false;
    }

    setGuardandoListaEspera(true);
    setWaitlistActionError('');

    try {
      await createAppointmentWaitlistEntry({
        patientId: waitlistForm.pacienteId,
        scheduledDate: waitlistForm.fecha,
        scheduledTime: waitlistForm.hora24,
        notes: waitlistForm.notas || '',
      });
      if (!isCurrent()) return false;
      await refreshAppointmentsAndWaitlist();
      if (!isCurrent()) return false;
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      setWaitlistActionError(error.message || 'No se pudo agregar a lista de espera.');
      return false;
    } finally {
      if (isCurrent()) {
        setGuardandoListaEspera(false);
      }
    }
  };

  const handleDeleteAppointmentWaitlist = async (waitlistEntryId) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (!isPsychologist || procesandoListaEsperaId) {
      return false;
    }

    setProcesandoListaEsperaId(waitlistEntryId);
    setWaitlistActionError('');

    try {
      await deleteAppointmentWaitlistEntry(waitlistEntryId);
      if (!isCurrent()) return false;
      await refreshAppointmentsAndWaitlist();
      if (!isCurrent()) return false;
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      setWaitlistActionError(error.message || 'No se pudo eliminar la solicitud de lista de espera.');
      return false;
    } finally {
      if (isCurrent()) {
        setProcesandoListaEsperaId(null);
      }
    }
  };

  const handleReorderAppointmentWaitlist = async (payload) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (!isPsychologist || guardandoListaEspera) {
      return false;
    }

    setGuardandoListaEspera(true);
    setWaitlistActionError('');

    try {
      await reorderAppointmentWaitlistEntries({
        scheduledDate: payload.fecha,
        scheduledTime: payload.hora24,
        entryIds: payload.entryIds,
      });
      if (!isCurrent()) return false;
      await refreshAppointmentsAndWaitlist();
      if (!isCurrent()) return false;
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      setWaitlistActionError(error.message || 'No se pudo reordenar la lista de espera.');
      return false;
    } finally {
      if (isCurrent()) {
        setGuardandoListaEspera(false);
      }
    }
  };

  const handleOpenSessionFromAppointment = async (appointment, patient) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (!isPsychologist || !appointment || !patient) {
      return false;
    }

    if (isClinicalRecordPending(patient.id)) {
      abrirNotas(patient);
      return false;
    }

    if (['cancelada', 'no asistio'].includes(appointment.estado)) {
      return false;
    }

    if (appointment.fecha > todayDate) {
      setAppointmentActionError('No puedes completar y registrar una cita futura.');
      return false;
    }

    if (appointment.estado !== 'completada') {
      const wasUpdated = await handleUpdateAppointment(appointment.id, {
        ...appointment,
        estado: 'completada',
      });
      if (!isCurrent()) return false;

      if (!wasUpdated) {
        return false;
      }
    }

    try {
      const refreshedPatient = await refreshSelectedPatient(patient.id);
      if (!isCurrent() || refreshedPatient.status !== 'applied') return false;
      abrirNotas(refreshedPatient.patient, { appointmentId: appointment.id, preferProvided: true });
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      setAppointmentActionError(error.message || 'No se pudo abrir el expediente actualizado. Vuelve a intentarlo.');
      return false;
    }
  };

  const handleUpdateAvailability = async (entries) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (!isPsychologist || savingAvailability) {
      return false;
    }

    setSavingAvailability(true);
    setAvailabilityActionError('');

    try {
      const updatedAvailability = await updateMyAvailability(entries);
      if (!isCurrent()) return false;
      setAvailability(updatedAvailability);
      setAvailabilityDraft(updatedAvailability);
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      setAvailabilityActionError(error.message || 'No se pudo actualizar la disponibilidad.');
      return false;
    } finally {
      if (isCurrent()) {
        setSavingAvailability(false);
      }
    }
  };

  const handleUpsertAvailabilityException = async (payload) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (!isPsychologist || savingAvailabilityException) {
      return false;
    }

    setSavingAvailabilityException(true);
    setAvailabilityExceptionActionError('');

    try {
      const savedException = await upsertMyAvailabilityException(payload);
      if (!isCurrent()) return false;
      setAvailabilityExceptions((currentExceptions) => {
        const withoutCurrentDate = currentExceptions.filter((exception) => exception.date !== savedException.date);
        return [...withoutCurrentDate, savedException].sort((left, right) => left.date.localeCompare(right.date));
      });
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      setAvailabilityExceptionActionError(error.message || 'No se pudo guardar la excepcion.');
      return false;
    } finally {
      if (isCurrent()) {
        setSavingAvailabilityException(false);
      }
    }
  };

  const handleDeleteAvailabilityException = async (date) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (!isPsychologist || savingAvailabilityException) {
      return false;
    }

    setSavingAvailabilityException(true);
    setAvailabilityExceptionActionError('');

    try {
      await deleteMyAvailabilityException(date);
      if (!isCurrent()) return false;
      setAvailabilityExceptions((currentExceptions) => currentExceptions.filter((exception) => exception.date !== date));
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      setAvailabilityExceptionActionError(error.message || 'No se pudo eliminar la excepcion.');
      return false;
    } finally {
      if (isCurrent()) {
        setSavingAvailabilityException(false);
      }
    }
  };

  const handleCreateAvailabilityExceptionRange = async (payload) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (!isPsychologist || savingAvailabilityException) {
      return false;
    }

    setSavingAvailabilityException(true);
    setAvailabilityExceptionActionError('');

    try {
      const createdExceptions = await createMyUnavailableAvailabilityRange(payload);
      if (!isCurrent()) return false;
      setAvailabilityExceptions((currentExceptions) => {
        const blockedDates = new Set(createdExceptions.map((exception) => exception.date));
        const preservedExceptions = currentExceptions.filter((exception) => !blockedDates.has(exception.date));
        return [...preservedExceptions, ...createdExceptions].sort((left, right) => left.date.localeCompare(right.date));
      });
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      setAvailabilityExceptionActionError(error.message || 'No se pudo bloquear el periodo.');
      return false;
    } finally {
      if (isCurrent()) {
        setSavingAvailabilityException(false);
      }
    }
  };

  const handleUpdateAvailabilityExceptionRange = async (payload) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (!isPsychologist || savingAvailabilityException) {
      return false;
    }

    setSavingAvailabilityException(true);
    setAvailabilityExceptionActionError('');

    try {
      const updatedExceptions = await updateMyUnavailableAvailabilityRange(payload);
      if (!isCurrent()) return false;
      setAvailabilityExceptions((currentExceptions) => {
        const currentRangeDates = new Set(buildDateRangeStrings(payload.currentStartDate, payload.currentEndDate));
        const preservedExceptions = currentExceptions.filter((exception) => !currentRangeDates.has(exception.date));
        return [...preservedExceptions, ...updatedExceptions].sort((left, right) => left.date.localeCompare(right.date));
      });
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      setAvailabilityExceptionActionError(error.message || 'No se pudo actualizar el periodo bloqueado.');
      return false;
    } finally {
      if (isCurrent()) {
        setSavingAvailabilityException(false);
      }
    }
  };

  const handleDeleteAvailabilityExceptionRange = async (payload) => {
    const isCurrent = beginClinicalOperation();
    if (!isCurrent()) return false;
    if (!isPsychologist || savingAvailabilityException) {
      return false;
    }

    setSavingAvailabilityException(true);
    setAvailabilityExceptionActionError('');

    try {
      const deletedRange = await deleteMyUnavailableAvailabilityRange(payload);
      if (!isCurrent()) return false;
      const deletedDates = new Set(deletedRange.deletedDates || []);
      setAvailabilityExceptions((currentExceptions) => currentExceptions.filter((exception) => !deletedDates.has(exception.date)));
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      setAvailabilityExceptionActionError(error.message || 'No se pudo desbloquear el periodo.');
      return false;
    } finally {
      if (isCurrent()) {
        setSavingAvailabilityException(false);
      }
    }
  };

  const appointmentScope = JSON.stringify([currentUser?.id, invitationSession]);
  const calendarSelection = calendarCare?.scope === appointmentScope ? calendarCare : null;
  const episodeCalendar = careOverview.consultations.windowed ? {
    scope: careOverview.calendarScope, revision: careOverview.calendarRevision, assignments: careOverview.admissions.data,
    consolidated: careOverview.consultations.agenda === true,
  } : null;
  const firstAppointments = unifiedScope && firstConsultationEnabled
    ? getFirstCalendarAppointments(careOverview.consultations.data, careOverview.admissions.data) : null;
  const firstAppointmentsUnknown = firstAppointments !== null && (!Array.isArray(careOverview.consultations.data) || careOverview.consultations.incomplete);
  const consolidatedAgenda = careOverview.consultations.agenda === true;
  const dashboardAgenda = consolidatedAgenda ? {
    rows: careOverview.consultations.data ?? [],
    incomplete: firstAppointmentsUnknown,
    scope: careOverview.calendarScope,
    revision: careOverview.calendarRevision,
  } : null;
  const refreshEpisodeAppointments = () => {
    careOverview.invalidateAppointments();
    if (episodeCalendar) {
      careOverview.invalidateContext();
      if (!consolidatedAgenda) return;
    }
    return careOverview.refreshAppointments(true);
  };
  const navigateFromMenu = (view, preserveAgendaContext = false) => {
    calendarNavigation.current?.abort();
    requestNavigation.clearDestination();
    setCalendarCare(null);
    if (view === 'appointments' && !preserveAgendaContext) {
      setAppointmentsViewContext(context => context.agendaDay ? { ...context, agendaDay: undefined } : context);
    }
    if (view === 'appointments' && firstAppointments !== null && !episodeCalendar) void careOverview.refreshAppointments();
    setVistaActiva(view);
  };
  const openCareFromCalendar = async (appointment, context) => {
    if (appointment.historicalOnly || !appointment.agreementId) return;
    const controller = new AbortController();
    const epoch = sessionEpoch.current;
    calendarNavigation.current?.abort();
    calendarNavigation.current = controller;
    try {
      const { data } = await apiRequest('/admissions/consultations/' + appointment.assignmentId, { signal: controller.signal });
      if (controller.signal.aborted || epoch !== sessionEpoch.current) return;
      const confirmedAgreement = data.agreementId ?? careOverview.admissions.data?.find(item =>
        item.id === data.id && item.episodeId === data.episodeId && item.version === data.admissionVersion)?.agreementId;
      if (data.status !== 'active' || data.id !== appointment.assignmentId || data.episodeId !== appointment.episodeId ||
        confirmedAgreement !== appointment.agreementId) {
        showErrorFeedback('Esta ficha de atención ya no está disponible desde Agenda.');
        refreshEpisodeAppointments();
        return;
      }
      setAppointmentsViewContext({ ...context, nonce: Date.now() });
      setCalendarCare({ agreementId: confirmedAgreement, episodeId: data.episodeId, scope: appointmentScope });
      setVistaActiva(isPsychologist ? 'my-patients' : 'my-care');
    } catch (failure) {
      if (controller.signal.aborted || epoch !== sessionEpoch.current || failure.status === 401) return;
      showErrorFeedback([403, 404].includes(failure.status)
        ? 'Esta ficha de atención ya no está disponible desde Agenda.'
        : 'No pudimos verificar la ficha de atención. Puedes volver a intentarlo.');
      if ([403, 404].includes(failure.status)) refreshEpisodeAppointments();
    }
  };
  const backToCalendar = () => navigateFromMenu('appointments', true);
  const openFromDirectory = patient => abrirNotas(patient, { origin: { scope: appointmentScope } });
  const backFromNotes = () => {
    if (isPsychologist && unifiedScope && notesOrigin?.scope === appointmentScope) {
      setVistaActiva('my-patients');
    } else {
      navigateFromMenu('dashboard');
    }
    setNotesOrigin(null);
  };

  const renderMainContent = () => {
    if(import.meta.env?.VITE_ADMISSION_ENABLED==='true' && vistaActiva==='admissions' && ['patient','psychologist'].includes(currentUser?.role))return <AdmissionsScreen key={currentUser.id} currentUser={currentUser}/>;
    if (bilateralEnabled && (
      (vistaActiva === 'my-patients' && currentUser?.role === 'psychologist') ||
      (vistaActiva === 'my-care' && invitationScope)
    )) {
      const clinicalUnknown = cargandoDatos || Boolean(errorCarga) || clinicalAccess.current.denied;
      const authorizedPatients = clinicalUnknown ? [] : pacientes;
      const ownPatient = patientCare && authorizedPatients.find(patient => patient.id === String(currentUser.patientId));
      const followUp = ownPatient
        ? <PatientFollowUp patient={ownPatient} title="Consultas y tareas" onRetryFollowUp={refreshPatientFollowUp}
            onToggleTask={id => toggleTask(id, ownPatient.id)} processingTaskId={procesandoTareaId} />
        : clinicalUnknown && <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="font-semibold text-slate-900">Consultas y tareas</h2>
            {cargandoDatos ? <p role="status">Consultando el seguimiento…</p> : <>
              <p role="alert">{errorCarga || 'No pudimos confirmar el acceso a tus consultas y tareas.'}</p>
              <button type="button" className="mt-3 font-semibold text-indigo-700" onClick={() => cargarDatos({ recheckAccess: true })}>Reintentar seguimiento</button>
            </>}
          </section>;
      const preview = episodeCalendar
        ? getFirstCalendarAppointments((careOverview.consultations.data ?? []).map(row => ({
          ...row, appointments: row.workspace?.nextAppointment ? [row.workspace.nextAppointment] : [],
        })), careOverview.admissions.data)
        : firstAppointments;
      const future = preview === null ? [] : [
        ...preview,
        ...(clinicalUnknown ? [] : appointments.map(item => ({ ...item, statusLabel: 'Pendiente' }))),
      ].filter(item => item.episodeAppointment?.upcoming ?? (item.estado === 'pendiente' && item.fecha >= todayDate))
        .sort((a, b) => (a.fecha + a.hora24).localeCompare(b.fecha + b.hora24));
      const upcoming = firstAppointments !== null && <section aria-label="Próximas citas" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-slate-900">{episodeCalendar ? 'Próxima cita por atención' : 'Próximas citas'}</h2>
          <button type="button" className="font-semibold text-indigo-700" onClick={() => abrirAgenda('', false, future[0]?.fecha)}>Ver Mis citas</button>
        </div>
        {(firstAppointmentsUnknown || clinicalUnknown) && <p role="status">Hay citas por confirmar.</p>}
        {future.map(item => <p key={(item.source ?? 'legacy') + ':' + item.id}>
          {item.source === 'episode' && `${item.title || 'Primera cita'} · ${item.professionalName} · `}{item.fecha} · {item.hora} · {item.statusLabel}
        </p>)}
        {!firstAppointmentsUnknown && !clinicalUnknown && !future.length && <p className="text-sm text-slate-600">No tienes citas próximas.</p>}
      </section>;
      return <BilateralInvitationsScreen key={JSON.stringify([currentUser.id, invitationSession, calendarSelection?.agreementId, calendarSelection?.episodeId, requestEntry, careProcess?.id])} currentUser={currentUser}
        receivedInvitations={patientCare ? receivedInvitations : null}
        directoryEnabled={directoryEnabled}
        navigate={navigateFromMenu} careOverview={careOverview} showAdmission={import.meta.env?.VITE_ADMISSION_ENABLED === 'true'}
        initialRequests={requestEntry > 0}
        initialInvitation={careProcess?.mode === 'invitacion' ? careProcess.id : undefined}
        initialAgreement={calendarSelection?.agreementId ?? (careProcess?.mode === 'acuerdo' ? careProcess.id : undefined)}
        initialEpisode={calendarSelection?.episodeId}
        onReturnCalendar={calendarSelection ? backToCalendar : undefined} followUp={followUp} upcoming={upcoming} consolidatedAgenda={consolidatedAgenda}
        clinical={{ patients: authorizedPatients, onOpenPatient: openFromDirectory,
          clinicalUnknown, clinicalError: errorCarga || (clinicalAccess.current.denied ? 'No pudimos confirmar el acceso a los expedientes.' : ''),
          onRefreshClinical: () => cargarDatos({ recheckAccess: true }) }} />;
    }
    if (patientCare && vistaActiva === 'account') return <div className="app-layout-reading">
      {returnProfessional && <a className="mb-4 inline-flex rounded-lg border border-indigo-200 bg-white px-4 py-2.5 font-semibold text-indigo-800"
        href={'/directorio/' + returnProfessional}>Volver al perfil profesional</a>}
      <IdentityPanel onIdentityUpdated={handleIdentityUpdated} />
      <button type="button" onClick={handleLogout} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-semibold text-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-700 md:hidden">
        Cerrar sesión
      </button>
    </div>;
    if(vistaActiva==='professional-profile' && currentUser?.role==='psychologist')return directoryEnabled
      ? <ProfessionalDirectorySettings name={currentUser.fullName}/>
      : <div className="app-layout-reading"><ProfessionalProfileScreen /></div>;
    if(vistaActiva==='professional-reviews' && ['admin','superadmin'].includes(currentUser?.role))return <ProfessionalReviewScreen/>;
    const composedCalendar = vistaActiva === 'appointments' && firstAppointments !== null;
    const legacyCalendarUnknown = composedCalendar && (cargandoDatos || Boolean(errorCarga) || clinicalAccess.current.denied);
    if (cargandoDatos && !composedCalendar) {
      return (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-8 text-center">
          <h2 className="text-xl font-bold text-gray-800">Sincronizando tu espacio de trabajo</h2>
          <p className="mt-2 text-sm text-gray-500">Estamos consultando pacientes, agenda y recordatorios para dejar el tablero al dia.</p>
        </div>
      );
    }

    if (errorCarga && !composedCalendar) {
      return (
        <div className="bg-white rounded-2xl border border-red-200 shadow-sm p-8 text-center">
          <h2 className="text-xl font-bold text-gray-800">No pudimos sincronizar la informacion</h2>
          <p className="mt-2 text-sm text-gray-500">{errorCarga}</p>
          <p className="mt-1 text-sm text-gray-500">Puedes reintentar sin perder tu sesion actual.</p>
          <button onClick={() => cargarDatos({ recheckAccess: true })} className="mt-4 px-4 py-2.5 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition font-medium">
            Reintentar
          </button>
        </div>
      );
    }

    if (vistaActiva === 'dashboard') {
      if (isBackoffice) {
        return (
          <BackofficeScreen
            section="overview"
            currentUser={currentUser}
            users={backofficeUsers}
            pendingPsychologists={pendingPsychologists}
            relationships={careRelationships}
            auditLogs={auditLogs}
            onReviewPsychologist={handleReviewPsychologist}
            onCreateCareRelationship={handleCreateCareRelationship}
            onUpdateCareRelationship={handleUpdateCareRelationship}
            reviewingPsychologistId={reviewingPsychologistId}
            processingRelationshipId={processingRelationshipId}
            actionError={backofficeActionError}
            onDismissActionError={() => setBackofficeActionError('')}
          />
        );
      }

      return (
        <DashboardScreen
          currentUser={currentUser}
          episodeAgenda={dashboardAgenda}
          onOpenCare={() => navigateFromMenu(isPsychologist ? 'my-patients' : 'my-care')}
          onOpenSpecificCare={openCareFromCalendar}
          onConfigureAgenda={() => abrirAgenda('', true)}
          onAppointmentChange={refreshEpisodeAppointments}
          legacyUnknown={legacyCalendarUnknown}
          bilateralInvitationsEnabled={patientCare}
          directoryEnabled={directoryEnabled}
          patients={pacientes}
          appointments={isPsychologist ? todayAppointments : appointments}
          reminders={reminders}
          careRelationships={careRelationships}
          relationshipInvitePreview={relationshipInvitePreview}
          onOpenPatient={abrirNotas}
          onNewPatient={() => setMostrarModalNuevoPaciente(true)}
          onViewAppointments={(date, anchorDate, agendaDay, openWaitlist) => abrirAgenda(typeof date === 'string' ? date : isPsychologist ? todayDate : '', false, anchorDate, agendaDay, openWaitlist)}
          onRetryFollowUp={refreshPatientFollowUp}
          onToggleTask={toggleTask}
          onRequestCareRelationship={handleRequestCareRelationship}
          onInviteCareRelationship={handleInviteCareRelationship}
          onRespondToCareRelationship={handleRespondToCareRelationship}
          onAcceptCareRelationshipByCode={handleAcceptCareRelationshipByCode}
          processingTaskId={procesandoTareaId}
          processingRelationshipId={processingRelationshipId}
          relationshipActionError={relationshipActionError}
          onDismissRelationshipError={() => setRelationshipActionError('')}
        />
      );
    }

    if (vistaActiva === 'appointments') {
      if (isBackoffice) {
        return (
          <BackofficeScreen
            section="pending"
            currentUser={currentUser}
            users={backofficeUsers}
            pendingPsychologists={pendingPsychologists}
            relationships={careRelationships}
            auditLogs={auditLogs}
            onReviewPsychologist={handleReviewPsychologist}
            onCreateCareRelationship={handleCreateCareRelationship}
            onUpdateCareRelationship={handleUpdateCareRelationship}
            reviewingPsychologistId={reviewingPsychologistId}
            processingRelationshipId={processingRelationshipId}
            actionError={backofficeActionError}
            onDismissActionError={() => setBackofficeActionError('')}
          />
        );
      }

      return (
        <AppointmentsScreen
          key={`appointments-${appointmentsViewContext.nonce || 'default'}-${currentUser?.id || 'anonymous'}`}
          viewContext={appointmentsViewContext}
          firstAppointments={firstAppointments} firstAppointmentsUnknown={firstAppointmentsUnknown}
          episodeCalendar={episodeCalendar}
          agendaSettings={consolidatedAgenda && isPsychologist ? {
            options: dashboardAgenda.rows.filter(row => row.canBook && row.patientName),
            waitlistZone: dashboardAgenda.rows.find(row => row.agendaBlockTwo && row.agendaTimeZone)?.agendaTimeZone,
            incomplete: firstAppointmentsUnknown,
          } : null}
          firstAppointmentsError={careOverview.consultations.error || (careOverview.consultations.incomplete ? 'Se alcanzó el límite de consulta.' : '')} onOpenFirstAppointment={openCareFromCalendar}
          onEpisodeAppointmentChange={refreshEpisodeAppointments}
          onOpenCareDirectory={firstAppointments !== null && isPsychologist ? () => navigateFromMenu('my-patients') : undefined}
          currentUser={currentUser}
          legacyCalendarUnknown={legacyCalendarUnknown} legacyCalendarError={errorCarga}
          onRetryLegacyCalendar={() => cargarDatos({ recheckAccess: true })}
          patients={legacyCalendarUnknown ? [] : pacientes}
          appointments={legacyCalendarUnknown ? [] : appointments}
          waitlistEntries={legacyCalendarUnknown ? [] : appointmentWaitlist}
          availability={legacyCalendarUnknown ? [] : availability}
          availabilityDraft={legacyCalendarUnknown ? [] : availabilityDraft}
          availabilityExceptions={legacyCalendarUnknown ? [] : availabilityExceptions}
          todayDate={todayDate}
          onOpenPatient={abrirNotas}
          onOpenAppointmentSession={handleOpenSessionFromAppointment}
          onCreateAppointment={handleCreateAppointment}
          onUpdateAppointment={handleUpdateAppointment}
          onCancelFutureRecurringAppointments={handleCancelFutureRecurringAppointments}
          onCreateAppointmentWaitlist={handleCreateAppointmentWaitlist}
          onDeleteAppointmentWaitlist={handleDeleteAppointmentWaitlist}
          onReorderAppointmentWaitlist={handleReorderAppointmentWaitlist}
          onUpdateAvailability={handleUpdateAvailability}
          onChangeAvailabilityDraft={setAvailabilityDraft}
          onUpsertAvailabilityException={handleUpsertAvailabilityException}
          onCreateAvailabilityExceptionRange={handleCreateAvailabilityExceptionRange}
          onUpdateAvailabilityExceptionRange={handleUpdateAvailabilityExceptionRange}
          onDeleteAvailabilityExceptionRange={handleDeleteAvailabilityExceptionRange}
          onDeleteAvailabilityException={handleDeleteAvailabilityException}
          isSavingAppointment={guardandoCita}
          processingAppointmentId={procesandoCitaId}
          appointmentActionError={appointmentActionError}
          onDismissAppointmentError={() => setAppointmentActionError('')}
          isSavingWaitlist={guardandoListaEspera}
          processingWaitlistId={procesandoListaEsperaId}
          waitlistActionError={waitlistActionError}
          onDismissWaitlistError={() => setWaitlistActionError('')}
          isSavingAvailability={savingAvailability}
          availabilityActionError={availabilityActionError}
          onDismissAvailabilityError={() => setAvailabilityActionError('')}
          isSavingAvailabilityException={savingAvailabilityException}
          availabilityExceptionActionError={availabilityExceptionActionError}
          onDismissAvailabilityExceptionError={() => setAvailabilityExceptionActionError('')}
        />
      );
    }

    if (vistaActiva === 'patients' || vistaActiva === 'legacy-patients') {
      if (isBackoffice) {
        return (
          <BackofficeScreen
            section="users"
            currentUser={currentUser}
            users={backofficeUsers}
            pendingPsychologists={pendingPsychologists}
            relationships={careRelationships}
            auditLogs={auditLogs}
            onReviewPsychologist={handleReviewPsychologist}
            onCreateCareRelationship={handleCreateCareRelationship}
            onUpdateCareRelationship={handleUpdateCareRelationship}
            reviewingPsychologistId={reviewingPsychologistId}
            processingRelationshipId={processingRelationshipId}
            actionError={backofficeActionError}
            onDismissActionError={() => setBackofficeActionError('')}
          />
        );
      }

      return <PatientsScreen currentUser={currentUser} patients={pacientes} onOpenPatient={abrirNotas} />;
    }

    if (vistaActiva === 'notas') {
      if (!pacienteSeleccionado) {
        return (
          <section role="status" aria-label="Sin expediente seleccionado" className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <h2 className="text-xl font-bold text-slate-900">Selecciona un expediente</h2>
            <p className="mt-2 text-sm text-slate-600">El expediente anterior ya no está seleccionado. Vuelve al tablero para elegir un paciente.</p>
            <button type="button" onClick={() => setVistaActiva('dashboard')} className="mt-4 rounded-xl bg-indigo-600 px-4 py-2.5 font-medium text-white hover:bg-indigo-700">
              Volver al tablero
            </button>
          </section>
        );
      }
      return (
        <NotesScreen
          key={`${pacienteSeleccionado?.id || 'notes-screen'}-${sessionDraftAppointmentId || 'none'}`}
          currentUser={currentUser}
          patient={pacienteSeleccionado}
          appointments={appointments}
          todayDate={todayDate}
          prefilledAppointmentId={sessionDraftAppointmentId}
          setVistaActiva={setVistaActiva}
          onBack={backFromNotes}
          onViewAppointments={abrirAgenda}
          onUpdatePatientProfile={actualizarPerfilPaciente}
          onOpenAppointmentSession={handleOpenSessionFromAppointment}
          onUpdateAppointmentStatus={handleUpdateAppointmentStatus}
          notesTemp={notasTemp}
          setNotesTemp={setNotasTemp}
          onSaveNotes={guardarNotas}
          onRetryFollowUp={refreshPatientFollowUp}
          onToggleTask={toggleTask}
          onDeleteTask={removeTask}
          clinicalRecordSync={clinicalRecordSync[pacienteSeleccionado.id] || null}
          onRefreshClinicalRecord={refreshClinicalRecord}
          onCreateSession={createSession}
          onUpdateSession={updateSession}
          sessionActionError={sessionActionError}
          onDismissSessionActionError={() => setSessionActionError('')}
          isSavingNotes={guardandoNotas}
          isSavingPatientProfile={guardandoPerfilPaciente}
          isSavingSession={guardandoSesion}
          processingTaskId={procesandoTareaId}
        />
      );
    }

    return null;
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
        <div className="rounded-3xl border border-slate-200 bg-white px-8 py-10 text-center shadow-lg">
          <PsicoPanelBrand className="mx-auto mb-5" />
          <h1 className="text-2xl font-black text-slate-900">Verificando sesion</h1>
          <p className="mt-2 text-sm text-slate-500">Comprobando acceso seguro a PsicoPanel.</p>
        </div>
      </div>
    );
  }

  if (!currentUser || !getAuthToken()) {
    return (
      <LoginScreen
        onLogin={handleLogin}
        onRegisterPatient={handleRegisterPatient}
        onRegisterPsychologist={handleRegisterPsychologist}
        isSubmitting={loggingIn}
        isRegistering={registeringAccount}
        onRequestPasswordReset={handleRequestPasswordReset}
        onConfirmPasswordReset={handleConfirmPasswordReset}
        isResetting={resettingPassword}
        error={loginError}
        registrationError={registrationError}
        registrationSuccess={registrationSuccess}
        passwordResetError={passwordResetError}
        passwordResetSuccess={passwordResetSuccess}
        passwordResetPreview={passwordResetPreview}
      />
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 flex font-sans text-gray-900 relative">
      {uiFeedback && (
        <div className="pointer-events-none fixed inset-x-4 top-4 z-[70] flex justify-center md:justify-end">
          <div className={`app-feedback pointer-events-auto w-full max-w-md rounded-2xl border px-4 py-3 shadow-xl ${
            uiFeedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : uiFeedback.type === 'warning'
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-red-200 bg-red-50 text-red-900'
          }`}>
            <div className="flex items-start justify-between gap-3">
              <p className="whitespace-pre-wrap text-sm leading-6">{uiFeedback.message}</p>
              <button
                type="button"
                onClick={() => setUiFeedback(null)}
                className="shrink-0 rounded-full border border-current/15 px-2 py-1 text-xs font-semibold transition hover:bg-white/50"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      <NewPatientModal
        isOpen={mostrarModalNuevoPaciente && isPsychologist}
        onClose={() => setMostrarModalNuevoPaciente(false)}
        form={nuevoPacienteForm}
        onChange={handleInputChange}
        onSubmit={guardarNuevoPaciente}
        isSubmitting={guardandoPaciente}
      />

      <Sidebar currentUser={currentUser} onLogout={handleLogout} vistaActiva={vistaActiva} setVistaActiva={navigateFromMenu} pendingCount={actionCount} countActions={Boolean(unifiedScope)} />
      <MobileNav currentUser={currentUser} onLogout={handleLogout} vistaActiva={vistaActiva} setVistaActiva={navigateFromMenu} pendingCount={actionCount} countActions={Boolean(unifiedScope)} />

      <main className="app-main flex h-screen w-full min-w-0 flex-1 flex-col overflow-auto bg-slate-50">
        <header className="shrink-0 border-b border-gray-200 bg-white px-4 py-3 md:hidden">
          <PsicoPanelBrand />
        </header>
        <div className="app-layout-wide app-layout-inset pb-24 pt-4 md:py-6">
          {currentUser?.role === 'patient' && !patientCare && <IdentityPanel onIdentityUpdated={handleIdentityUpdated} />}
          {vistaActiva === 'dashboard' && <PublicCareRequestNotice professional={isPsychologist}
            count={requestNavigation.count} onOpen={requestNavigation.openRequests}/>}
          {unifiedScope && vistaActiva === 'dashboard' && careOverview.count > 0 && (
            <section className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
              <h2 className="font-semibold text-slate-900">{careOverview.count} {careOverview.count === 1 ? 'tarea de atención pendiente' : 'tareas de atención pendientes'}</h2>
              <button type="button" onClick={() => setVistaActiva(isPsychologist ? 'my-patients' : 'my-care')}
                className="rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white">Ver pendientes</button>
            </section>
          )}
          {patientCare && vistaActiva === 'dashboard' && pendingCount > 0 && (
            <section aria-labelledby="pending-invitations-title" className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-indigo-200 bg-indigo-50 p-4 sm:p-5">
              <div className="space-y-1">
                <h2 id="pending-invitations-title" className="font-bold text-slate-900">
                  Tienes {pendingCount} {pendingCount === 1 ? 'invitación pendiente' : 'invitaciones pendientes'}
                </h2>
                <p className="text-sm text-slate-700">Revisa las condiciones de vinculación antes de decidir.</p>
              </div>
              <button type="button" onClick={() => setVistaActiva('my-care')}
                className="min-h-11 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700">
                {pendingCount === 1 ? 'Revisar invitación' : 'Revisar invitaciones'}
              </button>
            </section>
          )}
          <AgendaWritesProvider key={appointmentScope} onReconciled={refreshEpisodeAppointments}>
            {renderMainContent()}
          </AgendaWritesProvider>
        </div>
      </main>
    </div>
  );
}
