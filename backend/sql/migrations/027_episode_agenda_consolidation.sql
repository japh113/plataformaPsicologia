-- Agenda remains an explicitly provisioned capability of the fictional sandbox.
DO $$
BEGIN
  IF current_setting('psicopanel.migration_target',true) IS DISTINCT FROM '027'
    OR current_database() !~ '^psicopanel_episode_[a-z0-9_]+$'
    OR NOT (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) THEN
    RAISE EXCEPTION '027 requires explicit isolated provisioning';
  END IF;
END $$;

ALTER TABLE public.consultation_appointments
  DROP CONSTRAINT consultation_appointments_status_check,
  DROP CONSTRAINT consultation_appointments_schedule_timezone_check,
  ADD CONSTRAINT consultation_appointments_status_check
    CHECK (status IN ('pending','completed','cancelled','no_show')),
  ADD COLUMN schedule_revision integer NOT NULL DEFAULT 0 CHECK (schedule_revision>=0);

DROP INDEX public.consultation_current_first;
CREATE UNIQUE INDEX consultation_current_first ON public.consultation_appointments(episode_id)
  WHERE kind='first' AND status IN ('pending','completed');

CREATE TABLE public.consultation_agenda_zones (
  professional_id text PRIMARY KEY REFERENCES public.users(id),
  time_zone text NOT NULL
);
CREATE TABLE public.consultation_agenda_zone_events (
  actor_id text NOT NULL REFERENCES public.consultation_agenda_zones(professional_id),
  operation_id uuid NOT NULL,
  previous_zone text NOT NULL,
  new_zone text NOT NULL,
  changed_at timestamptz NOT NULL,
  PRIMARY KEY(actor_id,operation_id),
  CHECK(previous_zone<>new_zone)
);
CREATE TABLE public.consultation_agenda_events (
  appointment_id uuid NOT NULL,
  episode_id bigint NOT NULL,
  patient_id text COLLATE "C" NOT NULL,
  actor_id text NOT NULL,
  revision integer NOT NULL,
  event text NOT NULL CHECK (event IN ('rescheduled','no_show','classification_corrected')),
  previous_date date NOT NULL,
  previous_time time NOT NULL,
  previous_zone text NOT NULL,
  previous_start timestamptz NOT NULL,
  previous_status text NOT NULL,
  new_date date NOT NULL,
  new_time time NOT NULL,
  new_zone text NOT NULL,
  new_start timestamptz NOT NULL,
  new_status text NOT NULL,
  changed_at timestamptz NOT NULL,
  PRIMARY KEY(appointment_id,revision),
  FOREIGN KEY(appointment_id,episode_id,patient_id,actor_id)
    REFERENCES public.consultation_appointments(id,episode_id,patient_id,professional_id)
);

CREATE FUNCTION public.consultation_keep_agenda_event() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  RAISE EXCEPTION 'admission_immutable';
END $$;
CREATE TRIGGER consultation_agenda_events_retention
  BEFORE UPDATE OR DELETE OR TRUNCATE ON public.consultation_agenda_events
  FOR EACH STATEMENT EXECUTE FUNCTION public.consultation_keep_agenda_event();
CREATE TRIGGER consultation_agenda_zone_events_retention
  BEFORE UPDATE OR DELETE OR TRUNCATE ON public.consultation_agenda_zone_events
  FOR EACH STATEMENT EXECUTE FUNCTION public.consultation_keep_agenda_event();

CREATE FUNCTION public.consultation_valid_zone(zone text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT coalesce(zone ~ '^[A-Za-z_+-]+(/[A-Za-z0-9_+-]+)+$' OR zone='UTC',false)
    AND EXISTS (SELECT 1 FROM pg_timezone_names WHERE name=zone);
$$;

CREATE FUNCTION public.consultation_professional_zone(professional text) RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT coalesce((SELECT time_zone FROM public.consultation_agenda_zones WHERE professional_id=professional),
    'America/Los_Angeles');
$$;

-- Check the offsets on both sides of a civil transition. Round trips
-- identify the real interpretations of a wall time, including half-hour
-- changes and skipped dates.
CREATE FUNCTION public.consultation_wall_candidates(civil timestamp, zone text)
RETURNS TABLE(instant timestamptz, matches boolean)
LANGUAGE sql STABLE STRICT SET search_path=pg_catalog,public AS $$
  WITH anchor AS (SELECT civil AT TIME ZONE zone AS reference),
  candidates AS (
    SELECT DISTINCT (civil-((sample AT TIME ZONE zone)-(sample AT TIME ZONE 'UTC')))
      AT TIME ZONE 'UTC' AS interpreted
    FROM anchor CROSS JOIN LATERAL (VALUES (reference-interval '1 day'),(reference),(reference+interval '1 day')) offsets(sample)
  )
  SELECT interpreted,interpreted AT TIME ZONE zone=civil FROM candidates;
$$;

CREATE FUNCTION public.consultation_schedule_instant(day date, begins time, zone text) RETURNS timestamptz
LANGUAGE sql STABLE STRICT SET search_path=pg_catalog,public AS $$
  SELECT CASE WHEN count(*)=1 THEN min(instant) END
  FROM public.consultation_wall_candidates(day+begins,zone)
  WHERE matches AND begins<time '24:00' AND extract(minute FROM begins)=0 AND extract(second FROM begins)=0;
$$;

CREATE FUNCTION public.consultation_instant_covered(professional text, instant timestamptz, zone text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  -- The availability tables describe civil intervals. A session must fit
  -- entirely in one interval, including across a skipped wall hour.
  WITH wall AS (
    SELECT local_time AT TIME ZONE zone AS civil
    FROM (SELECT instant+minutes*interval '1 minute' AS local_time FROM generate_series(0,59) minutes
      UNION ALL SELECT instant+interval '60 minutes'-interval '1 microsecond') AS samples
  ), bounds AS (
    SELECT min(civil)::date AS day,min(civil)::time AS first_time,max(civil)::time AS last_time
    FROM wall HAVING min(civil)::date=max(civil)::date
  )
  SELECT EXISTS (
    SELECT 1 FROM bounds
    WHERE CASE WHEN EXISTS (SELECT 1 FROM public.psychologist_availability_exceptions
      WHERE psychologist_user_id=professional AND exception_date=day)
    THEN EXISTS (
      SELECT 1 FROM public.psychologist_availability_exceptions e
      JOIN public.psychologist_availability_exception_blocks b USING(psychologist_user_id,exception_date)
      WHERE e.psychologist_user_id=professional AND e.exception_date=day AND NOT e.is_unavailable
        AND b.start_time<=first_time AND b.end_time>last_time
    ) ELSE EXISTS (
      SELECT 1 FROM public.psychologist_availability_blocks b
      WHERE b.psychologist_user_id=professional AND b.weekday=extract(dow FROM day)
        AND b.start_time<=first_time AND b.end_time>last_time
    ) END
  );
$$;

CREATE FUNCTION public.consultation_legacy_conflict(legacy_patient text, legacy_day date, legacy_time time,
    patient text, professional text, proposed timestamptz) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT (legacy_patient=patient OR affiliation.owns_slot) AND (
      EXISTS (
        -- Legacy stores civil values only. Consider both sides of a fold,
        -- or both neighboring offsets for a historic gap, without writing an instant.
        WITH candidates AS (SELECT * FROM public.consultation_wall_candidates(
          legacy_day+legacy_time,'America/Los_Angeles'))
        SELECT 1 FROM candidates c WHERE (c.matches OR NOT EXISTS (SELECT 1 FROM candidates WHERE matches))
          AND (c.instant,interval '60 minutes') OVERLAPS (proposed,interval '60 minutes')
      )
      OR (legacy_patient=patient AND affiliation.owns_slot
        AND legacy_day=(proposed AT TIME ZONE 'America/Los_Angeles')::date))
  FROM (SELECT EXISTS (
    SELECT 1 FROM public.psychologist_patient_access a
    WHERE a.patient_id=legacy_patient AND a.psychologist_user_id=professional
  ) AS owns_slot) affiliation;
$$;

CREATE FUNCTION public.consultation_agenda_available(professional text, patient text, instant timestamptz,
    zone text, excluded uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT instant IS NOT NULL AND public.consultation_instant_covered(professional,instant,zone)
    AND NOT EXISTS (
      SELECT 1 FROM public.consultation_appointments a
      WHERE a.id IS DISTINCT FROM excluded AND a.status<>'cancelled'
        AND (a.patient_id=patient OR a.professional_id=professional)
        AND ((a.starts_at>instant-interval '60 minutes' AND a.starts_at<instant+interval '60 minutes')
          OR (a.patient_id=patient AND a.professional_id=professional AND
           (a.scheduled_date=(instant AT TIME ZONE zone)::date
            OR (a.starts_at AT TIME ZONE zone)::date=(instant AT TIME ZONE zone)::date)))
    ) AND NOT EXISTS (
      SELECT 1 FROM public.appointments l
      WHERE l.episode_id IS NULL AND l.status IN ('pending','completed') AND l.scheduled_date BETWEEN (instant AT TIME ZONE 'America/Los_Angeles')::date-1
        AND (instant AT TIME ZONE 'America/Los_Angeles')::date+1
        AND public.consultation_legacy_conflict(l.patient_id,l.scheduled_date,l.scheduled_time,patient,professional,instant)
    );
$$;

CREATE OR REPLACE FUNCTION public.consultation_legacy_collision() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF TG_OP='UPDATE' AND (NEW.patient_id,NEW.scheduled_date,NEW.scheduled_time,NEW.status)
    IS NOT DISTINCT FROM (OLD.patient_id,OLD.scheduled_date,OLD.scheduled_time,OLD.status) THEN
    RETURN NEW;
  END IF;
  IF (TG_OP='INSERT' OR (NEW.patient_id,NEW.scheduled_date,NEW.scheduled_time)
    IS DISTINCT FROM (OLD.patient_id,OLD.scheduled_date,OLD.scheduled_time))
    AND (NEW.scheduled_time>=time '24:00' OR extract(minute FROM NEW.scheduled_time)<>0
      OR extract(second FROM NEW.scheduled_time)<>0) THEN RAISE EXCEPTION 'consultation_full_hour'; END IF;
  IF NEW.status IN ('pending','completed') AND EXISTS (
    SELECT 1 FROM public.consultation_appointments a
    WHERE a.status<>'cancelled'
      AND a.starts_at BETWEEN ((NEW.scheduled_date-1)::timestamp AT TIME ZONE 'America/Los_Angeles')
        AND ((NEW.scheduled_date+2)::timestamp AT TIME ZONE 'America/Los_Angeles')
      AND public.consultation_legacy_conflict(NEW.patient_id,NEW.scheduled_date,NEW.scheduled_time,a.patient_id,a.professional_id,a.starts_at)
  ) THEN RAISE EXCEPTION 'consultation_slot_unavailable'; END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.consultation_preserve_coverage() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.consultation_appointments a
    WHERE a.professional_id IN (
      CASE WHEN TG_OP<>'INSERT' THEN OLD.psychologist_user_id END,
      CASE WHEN TG_OP<>'DELETE' THEN NEW.psychologist_user_id END
    ) AND a.status='pending' AND a.starts_at+interval '60 minutes'>clock_timestamp()
      AND NOT public.consultation_instant_covered(a.professional_id,a.starts_at,
        public.consultation_professional_zone(a.professional_id))
  ) THEN RAISE EXCEPTION 'consultation_slot_unavailable'; END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.consultation_preserve_appointment() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE stamp timestamptz:=clock_timestamp(); action text; moved boolean;
BEGIN
  IF current_user<>(SELECT proowner::regrole::text FROM pg_proc
    WHERE oid='public.admission_consultation(text,integer,text,jsonb)'::regprocedure)
    OR TG_OP='DELETE' THEN RAISE EXCEPTION 'admission_immutable'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.status<>'pending' OR NEW.schedule_revision<>0 OR
      NEW.starts_at IS DISTINCT FROM public.consultation_schedule_instant(NEW.scheduled_date,NEW.scheduled_time,NEW.schedule_timezone)
      THEN RAISE EXCEPTION 'admission_immutable'; END IF;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW)-ARRAY['status','completed_at','completed_by','cancelled_at','cancelled_by','cancellation_reason',
       'scheduled_date','scheduled_time','starts_at','schedule_timezone'])
    <> (to_jsonb(OLD)-ARRAY['status','completed_at','completed_by','cancelled_at','cancelled_by','cancellation_reason',
       'scheduled_date','scheduled_time','starts_at','schedule_timezone']) THEN RAISE EXCEPTION 'admission_immutable'; END IF;
  moved:=(NEW.starts_at,NEW.scheduled_date,NEW.scheduled_time,NEW.schedule_timezone)
    IS DISTINCT FROM (OLD.starts_at,OLD.scheduled_date,OLD.scheduled_time,OLD.schedule_timezone);
  IF moved THEN
    IF OLD.status<>'pending' OR NEW.status<>'pending' OR OLD.starts_at<=stamp OR NEW.starts_at<=stamp
      OR NEW.starts_at IS DISTINCT FROM public.consultation_schedule_instant(NEW.scheduled_date,NEW.scheduled_time,NEW.schedule_timezone)
      OR NOT public.consultation_agenda_available(NEW.professional_id,NEW.patient_id,NEW.starts_at,NEW.schedule_timezone,NEW.id)
      THEN RAISE EXCEPTION 'consultation_slot_unavailable'; END IF;
    action:='rescheduled';
  ELSIF OLD.status='pending' AND NEW.status='no_show' THEN
    action:='no_show';
  ELSIF (OLD.status,NEW.status) IN (('no_show','completed'),('completed','no_show')) THEN
    action:='classification_corrected';
  ELSIF OLD.status<>'pending' OR NEW.status NOT IN ('completed','cancelled') THEN
    RAISE EXCEPTION 'admission_immutable';
  END IF;
  IF action IN ('no_show','classification_corrected') AND (
    OLD.starts_at+interval '60 minutes'>stamp
    OR EXISTS (SELECT 1 FROM public.consultation_session_notes WHERE appointment_id=OLD.id)
    OR EXISTS (SELECT 1 FROM public.consultation_notes WHERE appointment_id=OLD.id)
    OR (OLD.kind='first' AND OLD.status='completed' AND EXISTS (
      SELECT 1 FROM public.consultation_appointments WHERE episode_id=OLD.episode_id
        AND kind='follow_up' AND status<>'cancelled'))
  ) THEN RAISE EXCEPTION 'consultation_classification_conflict'; END IF;
  NEW.schedule_revision:=OLD.schedule_revision+1;
  IF action IS NOT NULL THEN
    INSERT INTO public.consultation_agenda_events VALUES (
      OLD.id,OLD.episode_id,OLD.patient_id,OLD.professional_id,NEW.schedule_revision,action,
      OLD.scheduled_date,OLD.scheduled_time,OLD.schedule_timezone,OLD.starts_at,OLD.status,
      NEW.scheduled_date,NEW.scheduled_time,NEW.schedule_timezone,NEW.starts_at,NEW.status,stamp);
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.admission_agenda_zone(actor text, sv integer, expires double precision, p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE previous text; zone text:=p->>'timeZone'; stamp timestamptz; conflicts jsonb;
  command_id uuid; digest text; prior public.admission_operations%ROWTYPE; result jsonb;
BEGIN
  PERFORM 1 FROM public.users WHERE id=actor AND role='psychologist'
    AND is_active AND session_version=sv FOR NO KEY UPDATE;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM public.psychologist_profiles WHERE user_id=actor AND approval_status='active'
  ) THEN RAISE EXCEPTION 'admission_missing'; END IF;
  IF expires IS NULL OR expires<=extract(epoch FROM clock_timestamp()) THEN RAISE EXCEPTION 'admission_session'; END IF;
  previous:=public.consultation_professional_zone(actor);
  IF p='{}'::jsonb THEN RETURN jsonb_build_object('timeZone',previous); END IF;
  IF p->'confirmed' IS DISTINCT FROM 'true'::jsonb OR p->>'operationId' IS NULL OR p->>'expectedTimeZone' IS NULL
    THEN RAISE EXCEPTION 'admission_conflict'; END IF;
  IF NOT public.consultation_valid_zone(zone) THEN RAISE EXCEPTION 'consultation_invalid_zone'; END IF;
  command_id:=(p->>'operationId')::uuid;
  digest:=encode(sha256(convert_to(jsonb_build_array('agenda-zone',zone,p->>'expectedTimeZone')::text,'UTF8')),'hex');
  SELECT * INTO prior FROM public.admission_operations WHERE actor_id=actor AND operation_id=command_id;
  IF FOUND THEN
    IF prior.fingerprint IS DISTINCT FROM digest THEN RAISE EXCEPTION 'admission_conflict'; END IF;
    RETURN prior.result;
  END IF;
  IF previous IS DISTINCT FROM (p->>'expectedTimeZone') THEN RAISE EXCEPTION 'admission_conflict'; END IF;
  PERFORM public.consultation_acquire_schedule();
  stamp:=clock_timestamp();
  IF expires<=extract(epoch FROM stamp) THEN RAISE EXCEPTION 'admission_session'; END IF;
  IF previous<>zone THEN
    -- Send only references internally. The ordinary episode boundary filters
    -- the list before the service returns details to the professional.
    SELECT jsonb_agg(jsonb_build_object('id',candidate.assignment_id,'appointmentId',candidate.slot_id,'reason',candidate.reason))
    INTO conflicts FROM (
      SELECT a.id AS assignment_id,s.id AS slot_id,
        CASE WHEN public.consultation_instant_covered(actor,s.starts_at,zone)
          THEN 'daily-limit' ELSE 'coverage' END AS reason
      FROM public.consultation_appointments s JOIN public.admission_assignments a USING(episode_id)
      WHERE s.professional_id=actor AND s.status='pending' AND s.starts_at+interval '60 minutes'>stamp
        AND (NOT public.consultation_instant_covered(actor,s.starts_at,zone) OR EXISTS (
          SELECT 1 FROM public.consultation_appointments other
          WHERE other.id<>s.id AND other.patient_id=s.patient_id AND other.professional_id=actor
            AND other.status<>'cancelled' AND other.starts_at BETWEEN s.starts_at-interval '26 hours' AND s.starts_at+interval '26 hours'
            AND (other.starts_at AT TIME ZONE zone)::date=(s.starts_at AT TIME ZONE zone)::date))
      ORDER BY s.starts_at,s.id LIMIT 26
    ) candidate;
    IF conflicts IS NOT NULL THEN RETURN jsonb_build_object('blocked',true,'references',conflicts,'currentTimeZone',previous); END IF;
    INSERT INTO public.consultation_agenda_zones VALUES(actor,zone)
      ON CONFLICT(professional_id) DO UPDATE SET time_zone=excluded.time_zone;
    INSERT INTO public.consultation_agenda_zone_events VALUES(actor,command_id,previous,zone,stamp);
  END IF;
  result:=jsonb_build_object('saved',true,'timeZone',zone);
  INSERT INTO public.admission_operations(actor_id,operation_id,fingerprint,result) VALUES(actor,command_id,digest,result);
  RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.consultation_appointment_projection(
  slot public.consultation_appointments, patient_actor boolean, operational boolean, stamp timestamptz
) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT jsonb_build_object('id',slot.id,'date',slot.scheduled_date,'time',to_char(slot.scheduled_time,'HH24:MI'),
    'status',slot.status,'durationMinutes',slot.duration_minutes,'kind',slot.kind,
    'startsAt',slot.starts_at,'timeZone',slot.schedule_timezone,
    'upcoming',slot.status='pending' AND slot.starts_at>stamp,
    'canCancel',(patient_actor OR operational) AND slot.status='pending' AND slot.starts_at>stamp,
    'canComplete',NOT patient_actor AND operational AND slot.status='pending' AND slot.starts_at<=stamp,
    'needsResolution',NOT operational AND slot.status='pending' AND slot.starts_at>stamp)
    || CASE WHEN patient_actor AND slot.status='pending' AND slot.starts_at>stamp
      THEN jsonb_build_object('scheduleRevision',slot.schedule_revision) ELSE '{}'::jsonb END
    || CASE WHEN NOT patient_actor AND operational THEN jsonb_build_object(
      'scheduleRevision',slot.schedule_revision,'bookingTimeZone',public.consultation_professional_zone(slot.professional_id),
      'canReschedule',slot.status='pending' AND slot.starts_at>stamp,
      'canMarkNoShow',slot.status='pending' AND slot.starts_at+interval '60 minutes'<=stamp,
      'canCorrect',slot.status IN ('completed','no_show') AND slot.starts_at+interval '60 minutes'<=stamp
        AND NOT EXISTS (SELECT 1 FROM public.consultation_session_notes WHERE appointment_id=slot.id)
        AND NOT EXISTS (SELECT 1 FROM public.consultation_notes WHERE appointment_id=slot.id)
        AND (slot.kind<>'first' OR NOT EXISTS (
          SELECT 1 FROM public.consultation_appointments a WHERE a.episode_id=slot.episode_id AND a.id<>slot.id
          AND (slot.status='completed' AND a.kind='follow_up' AND a.status<>'cancelled'
            OR slot.status='no_show' AND a.kind='first' AND a.status IN ('pending','completed')))),
      'hasAgendaHistory',EXISTS(SELECT 1 FROM public.consultation_agenda_events WHERE appointment_id=slot.id))
    ELSE '{}'::jsonb END;
$$;

CREATE FUNCTION public.consultation_agenda_command(
  actor text,a public.admission_assignments,consent_version text,op text,p jsonb
) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE slot public.consultation_appointments%ROWTYPE; prior public.admission_operations%ROWTYPE;
  day date; begins time; zone text; instant timestamptz; stamp timestamptz;
  command_id uuid:=(p->>'operationId')::uuid; digest text; result jsonb; kind text;
BEGIN
  IF command_id IS NULL THEN RAISE EXCEPTION 'admission_conflict'; END IF;
  digest:=encode(sha256(convert_to((CASE WHEN op IN ('book','complete') AND NOT p ? 'timeZone'
    THEN jsonb_build_array(op,a.id,p->'appointmentId',p->'date',p->'time')
    ELSE jsonb_build_array(op,a.id,p->'appointmentId',p->'date',p->'time',p->'timeZone',p->'expectedRevision',p->'status') END)::text,'UTF8')),'hex');
  SELECT * INTO prior FROM public.admission_operations o WHERE o.actor_id=actor AND o.operation_id=command_id;
  IF FOUND THEN
    IF prior.fingerprint IS DISTINCT FROM digest THEN RAISE EXCEPTION 'admission_conflict'; END IF;
    RETURN prior.result;
  END IF;
  PERFORM public.consultation_acquire_schedule();
  stamp:=clock_timestamp();
  IF op<>'book' THEN
    SELECT * INTO slot FROM public.consultation_appointments
    WHERE id=(p->>'appointmentId')::uuid AND episode_id=a.episode_id
      AND patient_id=a.patient_id AND professional_id=a.psychologist_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'admission_missing'; END IF;
    IF op IN ('cancel','reschedule','no-show','correct-attendance')
      AND (p->'expectedRevision') IS DISTINCT FROM to_jsonb(slot.schedule_revision)
    THEN
      IF op='cancel' AND jsonb_typeof(p->'expectedRevision')='number' THEN
        RETURN jsonb_build_object('staleCancellation',true,'appointmentId',slot.id,
          'date',slot.scheduled_date,'time',to_char(slot.scheduled_time,'HH24:MI'),
          'timeZone',slot.schedule_timezone,'status',slot.status,'scheduleRevision',slot.schedule_revision);
      END IF;
      RAISE EXCEPTION 'admission_conflict';
    END IF;
  END IF;
  IF op IN ('book','reschedule') THEN
    IF p->>'date' IS NULL OR p->>'date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      OR p->>'time' IS NULL OR p->>'time' !~ '^([01][0-9]|2[0-3]):00$' THEN RAISE EXCEPTION 'admission_conflict'; END IF;
    day:=(p->>'date')::date; begins:=(p->>'time')::time;
    zone:=public.consultation_professional_zone(a.psychologist_id);
    IF (p ? 'timeZone' OR op='reschedule') AND p->>'timeZone' IS DISTINCT FROM zone THEN RAISE EXCEPTION 'admission_conflict'; END IF;
    instant:=public.consultation_schedule_instant(day,begins,zone);
    IF instant IS NULL THEN RAISE EXCEPTION 'consultation_invalid_time'; END IF;
    IF (op='reschedule' AND (slot.status<>'pending' OR slot.starts_at<=stamp
      OR (slot.starts_at,slot.schedule_timezone)=(instant,zone)))
      OR instant<=stamp THEN RAISE EXCEPTION 'admission_conflict'; END IF;
    IF NOT public.consultation_agenda_available(a.psychologist_id,a.patient_id,instant,zone,slot.id)
      THEN RAISE EXCEPTION 'consultation_slot_unavailable'; END IF;
  END IF;
  BEGIN
    CASE op
      WHEN 'book' THEN
        SELECT s.* INTO slot FROM public.consultation_appointments s
        WHERE s.episode_id=a.episode_id AND s.kind='first' AND s.status IN ('pending','completed');
        IF slot.status IS NULL THEN kind:='first';
        ELSIF slot.status='completed' AND consent_version='fictional-continuing-treatment-v1' AND instant>stamp THEN kind:='follow_up';
        ELSE RAISE EXCEPTION 'admission_conflict'; END IF;
        INSERT INTO public.consultation_appointments(episode_id,patient_id,professional_id,scheduled_date,scheduled_time,
          kind,schedule_timezone,starts_at) VALUES(a.episode_id,a.patient_id,actor,day,begins,kind,zone,instant)
          RETURNING * INTO slot;
      WHEN 'reschedule' THEN
        UPDATE public.consultation_appointments SET scheduled_date=day,scheduled_time=begins,
          schedule_timezone=zone,starts_at=instant WHERE id=slot.id RETURNING * INTO slot;
      WHEN 'cancel' THEN
        IF slot.status<>'pending' OR slot.starts_at<=stamp THEN RAISE EXCEPTION 'admission_conflict'; END IF;
        UPDATE public.consultation_appointments SET status='cancelled',cancelled_by=actor,cancelled_at=stamp,
          cancellation_reason='requested' WHERE id=slot.id RETURNING * INTO slot;
      WHEN 'complete' THEN
        IF slot.status<>'pending' THEN RAISE EXCEPTION 'admission_conflict'; END IF;
        IF slot.starts_at>stamp THEN RAISE EXCEPTION 'consultation_future'; END IF;
        UPDATE public.consultation_appointments SET status='completed',completed_at=stamp,completed_by=actor WHERE id=slot.id;
      WHEN 'no-show' THEN
        IF slot.status<>'pending' THEN RAISE EXCEPTION 'consultation_classification_conflict'; END IF;
        UPDATE public.consultation_appointments SET status='no_show' WHERE id=slot.id RETURNING * INTO slot;
      WHEN 'correct-attendance' THEN
        IF NOT ((slot.status,p->>'status') IN (('completed','no_show'),('no_show','completed')))
          THEN RAISE EXCEPTION 'consultation_classification_conflict'; END IF;
        UPDATE public.consultation_appointments SET status=p->>'status',
          completed_at=CASE WHEN p->>'status'='completed' THEN stamp END,
          completed_by=CASE WHEN p->>'status'='completed' THEN actor END WHERE id=slot.id RETURNING * INTO slot;
      ELSE RAISE EXCEPTION 'admission_missing';
    END CASE;
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'consultation_slot_unavailable';
  END;
  result:=jsonb_build_object('saved',true,'appointmentId',slot.id);
  IF op IN ('cancel','reschedule','no-show','correct-attendance') THEN
    result:=result||jsonb_build_object('startsAt',slot.starts_at,'timeZone',slot.schedule_timezone,'status',slot.status,
      'scheduleRevision',slot.schedule_revision);
  END IF;
  INSERT INTO public.admission_operations(actor_id,operation_id,fingerprint,result) VALUES(actor,command_id,digest,result);
  RETURN result;
END $$;

CREATE FUNCTION public.consultation_open_slots(a public.admission_assignments,slot public.consultation_appointments,
  consent_version text,day date,stamp timestamptz) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  WITH reference AS (SELECT public.consultation_professional_zone(a.psychologist_id) AS zone),
  candidates AS (
    SELECT make_time(hour,0,0) AS begins,zone FROM reference CROSS JOIN generate_series(0,23) AS hours(hour)
    WHERE (slot.id IS NOT NULL AND slot.status='pending' AND slot.starts_at>stamp)
       OR (slot.id IS NULL AND NOT EXISTS (
          SELECT 1 FROM public.consultation_appointments s
          WHERE s.episode_id=a.episode_id AND s.kind='first' AND s.status IN ('pending','completed')
            AND (s.status='pending' OR consent_version<>'fictional-continuing-treatment-v1')))
  ), resolved AS (
    SELECT begins,zone,public.consultation_schedule_instant(day,begins,zone) AS instant FROM candidates
  )
  SELECT jsonb_build_object('timeZone',zone,'times',coalesce((
    SELECT jsonb_agg(to_char(begins,'HH24:MI') ORDER BY begins) FROM resolved r
    WHERE r.instant>stamp AND (slot.starts_at IS DISTINCT FROM r.instant OR slot.schedule_timezone IS DISTINCT FROM r.zone)
      AND public.consultation_agenda_available(a.psychologist_id,a.patient_id,r.instant,r.zone,slot.id)
  ),'[]'::jsonb)) FROM reference;
$$;

CREATE OR REPLACE FUNCTION public.consultation_history_page(episode bigint,actor text,patient_actor boolean,operational boolean,
    stamp timestamptz,p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,public AS $$
DECLARE
  filter_status text:=p->>'status';
  view_kind text:=coalesce(p->>'view','history');
  filter_documentation text:=p->>'documentation';
  first_day date:=(p->>'from')::date;
  last_day date:=(p->>'through')::date;
  cursor_at timestamptz:=(p->>'beforeStart')::timestamptz;
  cursor_id uuid:=(p->>'beforeId')::uuid;
  page_size integer:=least(25,greatest(1,coalesce((p->>'limit')::integer,15)));
  appointments jsonb;
  next_cursor jsonb;
BEGIN
  IF (patient_actor AND filter_documentation IS NOT NULL) OR view_kind NOT IN ('history','recent','upcoming')
      OR (view_kind<>'history' AND (filter_status IS NOT NULL OR filter_documentation IS NOT NULL))
      OR ((cursor_id IS NULL)<>(cursor_at IS NULL))
      OR (filter_status IS NOT NULL AND filter_status NOT IN ('pending','completed','cancelled','no_show'))
      OR (filter_documentation IS NOT NULL AND filter_documentation NOT IN ('pending','draft','original','finalized'))
      OR first_day>last_day THEN RAISE EXCEPTION 'admission_missing'; END IF;
  WITH selected AS MATERIALIZED (
    SELECT s.*,row_number() OVER (ORDER BY
      CASE WHEN view_kind='upcoming' THEN s.starts_at END,
      CASE WHEN view_kind='upcoming' THEN s.id END,s.starts_at DESC,s.id DESC) AS seq
    FROM public.consultation_appointments s
    WHERE s.episode_id=episode
      AND (first_day IS NULL OR s.scheduled_date>=first_day) AND (last_day IS NULL OR s.scheduled_date<=last_day)
      AND (filter_status IS NULL OR s.status=filter_status)
      AND (view_kind='history' OR (view_kind='recent' AND s.starts_at<=stamp) OR
        (view_kind='upcoming' AND s.status='pending' AND s.starts_at>stamp))
      AND (cursor_id IS NULL OR CASE WHEN view_kind='upcoming' THEN (s.starts_at,s.id)>(cursor_at,cursor_id)
        ELSE (s.starts_at,s.id)<(cursor_at,cursor_id) END)
      AND CASE WHEN filter_documentation IS NULL THEN true ELSE
        s.status='completed' AND s.starts_at<=stamp AND public.consultation_documentation_state(s.id,actor)=filter_documentation END
    ORDER BY seq LIMIT page_size+1
  ), projected AS (
    SELECT s.seq,s.id,s.starts_at,(public.consultation_appointment_projection(a,patient_actor,operational,stamp)
      - CASE WHEN patient_actor THEN ARRAY['needsResolution','canComplete'] ELSE ARRAY[]::text[] END)
      || CASE WHEN NOT patient_actor AND operational AND a.status='completed' AND a.starts_at<=stamp
        THEN jsonb_build_object('documentation',public.consultation_documentation_state(s.id,actor))
        ELSE '{}'::jsonb END AS item
    FROM selected s JOIN public.consultation_appointments a USING(id) WHERE s.seq<=page_size
  )
  SELECT coalesce(jsonb_agg(item ORDER BY seq),'[]'::jsonb),
    (SELECT jsonb_build_object('beforeStart',starts_at,'beforeId',id) FROM projected
      WHERE seq=page_size AND EXISTS (SELECT 1 FROM selected WHERE seq=page_size+1))
  INTO appointments,next_cursor FROM projected;
  RETURN jsonb_build_object('appointments',appointments,'nextCursor',next_cursor);
END $$;

CREATE OR REPLACE FUNCTION public.admission_consultation(actor text, sv integer, op text, p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
  a public.admission_assignments%ROWTYPE;
  e public.clinical_episodes%ROWTYPE;
  proof public.consultation_sufficiency%ROWTYPE;
  consent public.consultation_consents%ROWTYPE;
  slot public.consultation_appointments%ROWTYPE;
  ctx jsonb;
  actor_is_patient boolean;
  accepted boolean;
  live boolean;
  doc integer;
  mode text;
  selected_template_version text;
  terms text;
  terms_version text := 'fictional-continuing-treatment-v1';
  appointments jsonb;
  patient_label text;
  result jsonb;
  criteria_revision constant text := 'fictional-sufficiency-v1';
  stamp timestamptz;
  interview_document jsonb;
  workspace jsonb;
BEGIN
  IF op NOT IN ('status','summary','interview','care-review','sufficiency','consent','withdraw','revoke-admission','activate','book','complete','cancel',
      'session-documentation','save-session-draft','finalize-session-note','add-session-addendum',
      'history-page','calendar-window','slots','agenda-history','zone-conflicts','reschedule','no-show','correct-attendance') THEN
    RAISE EXCEPTION 'admission_missing';
  END IF;
  -- Derive withdrawal authority from the current patient account even during
  -- a professional restriction. Other operations use the full 014 barrier.
  ctx:=public.admission_context(actor,sv,CASE WHEN op IN ('withdraw','cancel') THEN 'detail' ELSE 'consultation' END,p);
  SELECT * INTO a FROM public.admission_assignments WHERE id=(p->>'id')::uuid FOR UPDATE;
  IF NOT FOUND OR ctx->>'account' IS DISTINCT FROM a.account_id OR ctx->>'patient' IS DISTINCT FROM a.patient_id
    OR ctx->>'psychologist' IS DISTINCT FROM a.psychologist_id THEN RAISE EXCEPTION 'admission_missing'; END IF;
  actor_is_patient:=ctx->>'role'='patient';
  IF (op IN ('consent','withdraw') AND NOT actor_is_patient)
    OR (op IN ('interview','care-review','sufficiency','activate','book','complete',
      'session-documentation','save-session-draft','finalize-session-note','add-session-addendum',
      'slots','agenda-history','zone-conflicts','reschedule','no-show','correct-attendance') AND actor_is_patient) THEN
    RAISE EXCEPTION 'admission_missing';
  END IF;
  IF op<>'withdraw' AND NOT (op='cancel' AND actor_is_patient) AND (
    NOT EXISTS (SELECT 1 FROM public.contact_verification_state v WHERE v.user_id=a.account_id
      AND v.channel='email' AND v.contact_digest=p->>'emailDigest')
    OR NOT EXISTS (SELECT 1 FROM public.contact_verification_state v WHERE v.user_id=a.account_id
      AND v.channel='sms' AND v.contact_digest=p->>'phoneDigest')
  ) THEN RAISE EXCEPTION 'admission_missing'; END IF;
  SELECT * INTO e FROM public.clinical_episodes WHERE id=a.episode_id AND modality='individual'
    AND participant_one_id=a.patient_id AND psychologist_user_id=a.psychologist_id
    AND participant_two_id IS NULL AND finalized_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'admission_missing'; END IF;

  -- The professional has passed the current identity, eligibility and agreement
  -- checks above. Revocation only leaves the unresolved future slots visible.
  IF a.state='revoked' AND NOT actor_is_patient AND op IN ('status','summary','calendar-window','zone-conflicts') THEN
    stamp:=clock_timestamp();
    IF e.status<>'active' THEN RAISE EXCEPTION 'admission_missing'; END IF;
    SELECT jsonb_agg(jsonb_build_object(
        'id',s.id,'date',s.scheduled_date,'time',to_char(s.scheduled_time,'HH24:MI'),
        'status',s.status,'durationMinutes',s.duration_minutes,'kind',s.kind,'needsResolution',true,
        'startsAt',s.starts_at,'timeZone',s.schedule_timezone
      ) ORDER BY s.starts_at,s.id) INTO appointments
      FROM public.consultation_appointments s
      WHERE s.episode_id=e.id AND s.status='pending' AND s.starts_at>stamp
        AND (op<>'calendar-window' OR s.scheduled_date BETWEEN (p->>'from')::date AND (p->>'through')::date)
        AND (op<>'zone-conflicts' OR (p->'appointmentIds') ? s.id::text);
    IF appointments IS NULL THEN RAISE EXCEPTION 'admission_missing'; END IF;
    IF (p->>'sessionExpiresAt')::double precision<=extract(epoch FROM clock_timestamp()) THEN
      RAISE EXCEPTION 'admission_session';
    END IF;
    RETURN jsonb_build_object('id',a.id,'episodeId',e.id::text,'admissionVersion',a.version,
      'status','withdrawn','resolutionOnly',true,'appointments',appointments);
  END IF;

  IF op='care-review' THEN
    RETURN public.admission_care_command(actor,sv,op,p);
  END IF;
  IF e.status='active' THEN
    SELECT c.* INTO consent FROM public.consultation_activations x
    JOIN public.consultation_consents c ON c.id=x.consent_id
    WHERE x.episode_id=e.id AND c.assignment_id=a.id;
    SELECT * INTO proof FROM public.consultation_sufficiency WHERE id=consent.sufficiency_id;
  ELSE
    SELECT t.definition->>'version' INTO selected_template_version FROM public.admission_templates t WHERE t.id=a.template_id;
    IF a.state='accepted' AND selected_template_version='1'
      AND EXISTS(SELECT 1 FROM public.admission_consents c WHERE c.assignment_id=a.id AND c.actor_id=a.account_id
        AND c.consent_hash=a.consent_hash AND c.consent_version=a.consent_version) THEN
      IF a.consent_version='fictional-directed-v1' AND a.directed_review='validated' AND EXISTS (
        SELECT 1 FROM public.admission_directed_validations v
        JOIN public.admission_directed_versions d ON d.assignment_id=v.assignment_id AND d.revision=v.document_revision
        WHERE d.episode_id=e.id AND d.template_id=a.template_id AND d.patient_id=a.patient_id
          AND d.author_id=a.psychologist_id AND public.admission_responses_valid(a.template_id,d.declarations,true) AND v.assignment_id=a.id AND v.document_revision=a.latest_document AND v.actor_id=a.psychologist_id
      ) THEN
        doc:=a.latest_document; mode:='directed';
      ELSIF a.consent_version='fictional-admission-v2' AND a.review_state='validated' AND EXISTS (
        SELECT 1 FROM public.admission_validations v
        JOIN public.admission_submissions d ON d.assignment_id=v.assignment_id AND d.number=v.submission
        WHERE d.episode_id=e.id AND d.template_id=a.template_id AND d.author_id=a.account_id
          AND public.admission_responses_valid(a.template_id,d.answers,true) AND v.assignment_id=a.id AND v.submission=a.latest_submission AND v.actor_id=a.psychologist_id
          AND v.episode_id=e.id AND v.patient_id=a.patient_id AND v.template_id=a.template_id
      ) THEN
        doc:=a.latest_submission; mode:='self';
      END IF;
    END IF;
    IF doc IS NOT NULL THEN
      SELECT * INTO proof FROM public.consultation_sufficiency s WHERE s.assignment_id=a.id
        AND s.template_id=a.template_id AND s.template_version=selected_template_version::integer
        AND s.assignment_version=a.version
        AND (mode='directed' AND s.directed_revision=doc OR mode='self' AND s.submission=doc);
      SELECT * INTO consent FROM public.consultation_consents c WHERE c.sufficiency_id=proof.id;
    END IF;
  END IF;
  accepted:=consent.id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.consultation_withdrawals w WHERE w.consent_id=consent.id
  );
  live:=e.status='active' AND accepted AND a.state='accepted';
  IF op IN ('slots','agenda-history','zone-conflicts') THEN
    IF NOT live THEN RAISE EXCEPTION 'admission_missing'; END IF;
    stamp:=clock_timestamp();
    IF op='zone-conflicts' THEN
      SELECT jsonb_build_object('appointments',coalesce(jsonb_agg(jsonb_build_object(
        'id',s.id,'date',s.scheduled_date,'time',to_char(s.scheduled_time,'HH24:MI'),'timeZone',s.schedule_timezone,
        'startsAt',s.starts_at) ORDER BY s.starts_at,s.id),'[]'::jsonb))
      INTO result FROM public.consultation_appointments s WHERE s.episode_id=e.id AND s.status='pending'
        AND (p->'appointmentIds') ? s.id::text;
    ELSE
      IF p ? 'appointmentId' THEN
        SELECT * INTO slot FROM public.consultation_appointments WHERE id=(p->>'appointmentId')::uuid
          AND episode_id=e.id AND patient_id=a.patient_id AND professional_id=actor;
        IF NOT FOUND THEN RAISE EXCEPTION 'admission_missing'; END IF;
      END IF;
      IF op='agenda-history' THEN
        SELECT jsonb_build_object('events',coalesce(jsonb_agg(to_jsonb(event_row) ORDER BY event_row.revision DESC),'[]'::jsonb))
        INTO result FROM (
          SELECT event,revision,previous_date AS "previousDate",to_char(previous_time,'HH24:MI') AS "previousTime",
            previous_zone AS "previousTimeZone",previous_start AS "previousStartsAt",previous_status AS "previousStatus",
            new_date AS "date",to_char(new_time,'HH24:MI') AS "time",new_zone AS "timeZone",
            new_start AS "startsAt",new_status AS "status",changed_at AS "changedAt",actor_id=actor AS "byYou"
          FROM public.consultation_agenda_events WHERE appointment_id=slot.id ORDER BY revision DESC LIMIT 25
        ) event_row;
      ELSE
        result:=public.consultation_open_slots(a,slot,consent.version,(p->>'date')::date,stamp);
      END IF;
    END IF;
    IF (p->>'sessionExpiresAt') IS NULL OR (p->>'sessionExpiresAt')::double precision<=extract(epoch FROM clock_timestamp())
      THEN RAISE EXCEPTION 'admission_session'; END IF;
    RETURN result;
  END IF;
  IF op='interview' THEN
    IF NOT live OR proof.id IS NULL OR proof.assignment_version<>a.version OR NOT EXISTS (
      SELECT 1 FROM public.admission_consents c WHERE c.assignment_id=a.id AND c.actor_id=a.account_id
        AND c.consent_hash=a.consent_hash AND c.consent_version=a.consent_version
    ) THEN RAISE EXCEPTION 'admission_missing'; END IF;
    IF proof.directed_revision IS NOT NULL THEN
      SELECT jsonb_build_object('answers',d.declarations,'recordedAt',d.recorded_at,'authorName',a.professional_name)
      INTO interview_document FROM public.admission_directed_versions d
      WHERE d.assignment_id=a.id AND d.episode_id=e.id AND d.revision=proof.directed_revision
        AND d.revision=a.latest_document AND a.directed_review='validated' AND d.template_id=a.template_id
        AND d.patient_id=a.patient_id AND d.author_id=actor;
    ELSE
      SELECT jsonb_build_object('answers',d.answers,'recordedAt',d.submitted_at,'authorName',btrim(u.first_name||' '||coalesce(u.last_name,'')))
      INTO interview_document FROM public.admission_submissions d JOIN public.users u ON u.id=d.author_id
      WHERE d.assignment_id=a.id AND d.episode_id=e.id AND d.number=proof.submission
        AND d.number=a.latest_submission AND a.review_state='validated' AND d.template_id=a.template_id
        AND d.patient_id=a.patient_id AND d.author_id=a.account_id;
    END IF;
    IF interview_document IS NULL THEN RAISE EXCEPTION 'admission_missing'; END IF;
    IF (p->>'sessionExpiresAt')::double precision<=extract(epoch FROM clock_timestamp()) THEN
      RAISE EXCEPTION 'admission_session';
    END IF;
    RETURN interview_document || jsonb_build_object('template',(SELECT definition FROM public.admission_templates WHERE id=a.template_id));
  END IF;
  IF op IN ('session-documentation','save-session-draft','finalize-session-note','add-session-addendum','history-page','calendar-window') THEN
    IF NOT live THEN RAISE EXCEPTION 'admission_missing'; END IF;
    stamp:=clock_timestamp();
    IF op='history-page' THEN
      result:=public.consultation_history_page(e.id,actor,actor_is_patient,true,stamp,p);
    ELSIF op='calendar-window' THEN
      SELECT btrim(u.first_name||' '||coalesce(u.last_name,'')) INTO patient_label
        FROM public.users u WHERE u.id=a.account_id AND u.patient_id=a.patient_id;
      result:=jsonb_build_object('id',a.id,'episodeId',e.id::text,'professionalName',a.professional_name,
        'status',e.status,'admissionVersion',a.version,'agreementId',a.agreement_id,
        'appointments',public.consultation_calendar_window(e.id,actor_is_patient,true,stamp,p))
        || CASE WHEN NOT actor_is_patient THEN jsonb_build_object('patientName',patient_label,
      'agendaTimeZone',public.consultation_professional_zone(a.psychologist_id)) ELSE '{}'::jsonb END;
    ELSE
      result:=public.consultation_session_documentation(actor,a,op,p);
    END IF;
    IF (p->>'sessionExpiresAt')::double precision<=extract(epoch FROM clock_timestamp()) THEN
      RAISE EXCEPTION 'admission_session';
    END IF;
    RETURN result;
  END IF;
  IF consent.id IS NOT NULL THEN
    terms_version:=consent.version;
    terms:=consent.terms;
  ELSE
    terms:='Ensayo ficticio individual. Autorizo iniciar y continuar el tratamiento con '
      ||a.professional_name||' dentro de este episodio. Incluye la primera consulta y las sesiones posteriores de 60 minutos, '
      ||'así como su documentación profesional privada. Puedo retirar el consentimiento; se conservan la historia y su procedencia.';
  END IF;
  IF op NOT IN ('status','summary') AND p->'confirmed' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION 'admission_conflict'; END IF;
  IF op='sufficiency' THEN
    IF e.status<>'prepared' OR doc IS NULL OR p->>'assignmentVersion' IS DISTINCT FROM a.version::text
      OR p->>'documentVersion' IS DISTINCT FROM doc::text OR p->>'criteriaVersion' IS DISTINCT FROM criteria_revision THEN
      RAISE EXCEPTION 'admission_conflict';
    END IF;
    INSERT INTO public.consultation_sufficiency(assignment_id,episode_id,patient_id,author_id,template_id,
      criteria_version,template_version,assignment_version,submission,directed_revision)
      VALUES(a.id,e.id,a.patient_id,actor,a.template_id,criteria_revision,selected_template_version::integer,a.version,CASE WHEN mode='self' THEN doc END,
        CASE WHEN mode='directed' THEN doc END) ON CONFLICT DO NOTHING;
  ELSIF op='consent' THEN
    IF e.status<>'prepared' OR proof.id IS NULL OR p->>'sufficiencyId' IS DISTINCT FROM proof.id::text
      OR p->>'consentVersion' IS DISTINCT FROM terms_version
      OR p->>'consentHash' IS DISTINCT FROM encode(sha256(convert_to(terms,'UTF8')),'hex') THEN
      RAISE EXCEPTION 'admission_conflict';
    END IF;
    IF consent.id IS NOT NULL AND NOT accepted THEN RAISE EXCEPTION 'admission_conflict'; END IF;
    INSERT INTO public.consultation_consents(sufficiency_id,assignment_id,episode_id,account_id,professional_id,version,terms,terms_hash)
      VALUES(proof.id,a.id,e.id,actor,a.psychologist_id,terms_version,terms,encode(sha256(convert_to(terms,'UTF8')),'hex'))
      ON CONFLICT DO NOTHING;
  ELSIF op='withdraw' THEN
    -- Scope withdrawal to the exact consent even if the admission has changed.
    INSERT INTO public.consultation_withdrawals(consent_id)
      SELECT c.id FROM public.consultation_consents c
      WHERE c.assignment_id=a.id AND c.account_id=actor AND c.id::text=p->>'consentId'
      ON CONFLICT DO NOTHING;
    IF NOT FOUND AND NOT EXISTS (
      SELECT 1 FROM public.consultation_withdrawals w JOIN public.consultation_consents c ON c.id=w.consent_id
      WHERE c.assignment_id=a.id AND c.account_id=actor AND c.id::text=p->>'consentId'
    ) THEN RAISE EXCEPTION 'admission_missing'; END IF;
  ELSIF op='revoke-admission' THEN
    IF e.status<>'active' OR a.state<>'accepted' OR p->>'assignmentVersion' IS DISTINCT FROM a.version::text THEN
      RAISE EXCEPTION 'admission_conflict';
    END IF;
    UPDATE public.admission_assignments SET state='revoked',revoked_at=clock_timestamp(),version=version+1 WHERE id=a.id;
  ELSIF op='activate' THEN
    IF NOT accepted OR p->>'consentId' IS DISTINCT FROM consent.id::text THEN
      RAISE EXCEPTION 'admission_conflict';
    END IF;
    IF e.status='prepared' THEN
      IF public.admission_current_individual_episode(e.participant_one_id,e.psychologist_user_id) THEN
        RAISE EXCEPTION 'admission_current_episode';
      END IF;
      stamp:=clock_timestamp();
      INSERT INTO public.consultation_activations VALUES(e.id,consent.id,stamp);
      UPDATE public.clinical_episodes SET status='active',started_at=stamp WHERE id=e.id AND status='prepared';
      IF NOT FOUND THEN RAISE EXCEPTION 'admission_conflict'; END IF;
    ELSIF NOT live THEN
      RAISE EXCEPTION 'admission_conflict';
    END IF;
  ELSIF op IN ('book','complete','cancel','reschedule','no-show','correct-attendance') THEN
    IF NOT live AND NOT (op='cancel' AND actor_is_patient) THEN RAISE EXCEPTION 'admission_missing'; END IF;
    result:=public.consultation_agenda_command(actor,a,consent.version,op,p);
  END IF;
  IF (p->>'sessionExpiresAt') IS NULL OR (p->>'sessionExpiresAt')::double precision<=extract(epoch FROM clock_timestamp()) THEN
    RAISE EXCEPTION 'admission_session';
  END IF;
  IF op NOT IN ('status','summary') THEN RETURN coalesce(result,jsonb_build_object('saved',true)); END IF;

  stamp:=clock_timestamp();
  IF live THEN
    workspace:=public.consultation_workspace_summary(e.id,actor,actor_is_patient,stamp);
    SELECT * INTO slot FROM public.consultation_appointments
      WHERE episode_id=e.id AND consultation_appointments.kind='first' AND status IN ('pending','completed');
    IF NOT actor_is_patient THEN
      SELECT btrim(u.first_name||' '||coalesce(u.last_name,'')) INTO patient_label
        FROM public.users u WHERE u.id=a.account_id AND u.patient_id=a.patient_id;
    END IF;
  END IF;
  IF op='summary' THEN
    RETURN jsonb_build_object('id',a.id,'episodeId',e.id::text,'professionalName',a.professional_name,
      'status',CASE WHEN e.status='active' AND NOT live THEN 'withdrawn' ELSE e.status END,
      'documentVersion',doc,'sufficiencyConfirmed',proof.id IS NOT NULL,'consentAccepted',accepted,
      'consentWithdrawn',consent.id IS NOT NULL AND NOT accepted,
      'appointment',CASE WHEN slot.id IS NOT NULL THEN jsonb_build_object('date',slot.scheduled_date,
        'time',to_char(slot.scheduled_time,'HH24:MI'),'status',slot.status,'durationMinutes',slot.duration_minutes) END)
      || CASE WHEN live THEN jsonb_build_object('workspace',workspace) ELSE '{}'::jsonb END;
  END IF;
  RETURN jsonb_build_object('id',a.id,'episodeId',e.id::text,'professionalName',a.professional_name,
    'status',CASE WHEN e.status='active' AND NOT live THEN 'withdrawn' ELSE e.status END,
    'admissionVersion',a.version,'documentVersion',doc,'sufficiencyId',proof.id,
    'criteriaVersion',criteria_revision,'consentId',consent.id,'consentAccepted',accepted,
    'consentVersion',terms_version,'consentTerms',terms,'consentHash',encode(sha256(convert_to(terms,'UTF8')),'hex'),
    'appointment',CASE WHEN slot.id IS NOT NULL THEN public.consultation_appointment_projection(slot,actor_is_patient,live,stamp) END,
    'windowed',true,
    'canBook',live AND NOT actor_is_patient AND
       (slot.id IS NULL OR (slot.status='completed' AND consent.version='fictional-continuing-treatment-v1')))
    || CASE WHEN NOT actor_is_patient AND e.status='prepared' THEN jsonb_build_object(
      'canActivate',NOT public.admission_current_individual_episode(e.participant_one_id,e.psychologist_user_id))
      ELSE '{}'::jsonb END
    || CASE WHEN live THEN jsonb_build_object('workspace',workspace,'agreementId',a.agreement_id) ELSE '{}'::jsonb END
    || CASE WHEN live AND p->'includeActivity'='true'::jsonb THEN jsonb_build_object(
      'episodeStartedAt',e.started_at,'episodeModality',e.modality,
      'upcoming',public.consultation_history_page(e.id,actor,actor_is_patient,true,stamp,'{"view":"upcoming","limit":3}'),
      'recent',public.consultation_history_page(e.id,actor,actor_is_patient,true,stamp,'{"view":"recent","limit":4}'))
      ELSE '{}'::jsonb END
    || CASE WHEN NOT actor_is_patient THEN jsonb_build_object('patientName',patient_label,
      'agendaTimeZone',public.consultation_professional_zone(a.psychologist_id)) ELSE '{}'::jsonb END;
END $$;

CREATE OR REPLACE FUNCTION public.admission_consultation_batch(actor text,sv integer,expires double precision,op text,items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE refs uuid[]; item jsonb; data jsonb; results jsonb:='[]'::jsonb;
BEGIN
  IF op NOT IN ('context','status','calendar-window','zone-conflicts') OR jsonb_typeof(items) IS DISTINCT FROM 'array'
    OR jsonb_array_length(items)>100 OR expires IS NULL THEN RAISE EXCEPTION 'admission_missing'; END IF;
  SELECT array_agg(DISTINCT a.id ORDER BY a.id) INTO refs
    FROM public.admission_assignments a
    WHERE a.id IN (SELECT (i->>'id')::uuid FROM jsonb_array_elements(items) i)
      AND actor IN (a.account_id,a.psychologist_id);
  PERFORM id FROM public.users WHERE id=actor OR id IN (
    SELECT unnest(ARRAY[account_id,psychologist_id]) FROM public.admission_assignments WHERE id=ANY(refs))
    ORDER BY id FOR NO KEY UPDATE;
  PERFORM user_id FROM public.psychologist_profiles WHERE user_id IN (
    SELECT psychologist_id FROM public.admission_assignments WHERE id=ANY(refs))
    ORDER BY user_id FOR NO KEY UPDATE;
  PERFORM id FROM public.patients WHERE id IN (
    SELECT patient_id FROM public.admission_assignments WHERE id=ANY(refs))
    ORDER BY id FOR NO KEY UPDATE;
  FOR item IN SELECT i FROM jsonb_array_elements(items) i WHERE (i->>'id')::uuid=ANY(refs) LOOP
    BEGIN
      item:=item||jsonb_build_object('sessionExpiresAt',expires);
      IF op='context' THEN
        data:=public.admission_context(actor,sv,'consultation',item)||jsonb_build_object('id',item->>'id');
      ELSE
        data:=public.admission_consultation(actor,sv,op,item);
        IF op='status' AND data->'resolutionOnly' IS DISTINCT FROM 'true'::jsonb THEN
          data:=(data-ARRAY['consentTerms','consentHash','consentVersion','consentId','criteriaVersion','sufficiencyId'])
            || jsonb_build_object('sufficiencyConfirmed',jsonb_typeof(data->'sufficiencyId')='string',
              'consentWithdrawn',jsonb_typeof(data->'consentId')='string' AND data->'consentAccepted'='false'::jsonb);
          IF data ? 'patientName' THEN
            data:=data||jsonb_build_object('hasAppointment',jsonb_typeof(data->'appointment')='object',
              'appointmentSlot',data->'appointment');
          END IF;
        END IF;
      END IF;
      results:=results||jsonb_build_array(data);
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM<>'admission_missing' THEN RAISE; END IF;
    END;
  END LOOP;
  IF expires<=extract(epoch FROM clock_timestamp()) THEN RAISE EXCEPTION 'admission_session'; END IF;
  RETURN results;
END $$;

DO $$
DECLARE owner_name text; signature text; relation_name text;
  login_name text:=current_setting('psicopanel.admission_client',true);
BEGIN
  SELECT proowner::regrole::text INTO STRICT owner_name FROM pg_proc
    WHERE oid='public.admission_consultation(text,integer,text,jsonb)'::regprocedure;
  FOREACH relation_name IN ARRAY ARRAY['consultation_agenda_zones','consultation_agenda_zone_events',
    'consultation_agenda_events'] LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC',relation_name);
    EXECUTE format('ALTER TABLE public.%I OWNER TO %I',relation_name,owner_name);
  END LOOP;
  FOREACH signature IN ARRAY ARRAY[
    'consultation_keep_agenda_event()','consultation_valid_zone(text)','consultation_professional_zone(text)',
    'consultation_wall_candidates(timestamp,text)','consultation_schedule_instant(date,time,text)',
    'consultation_instant_covered(text,timestamptz,text)',
    'consultation_legacy_conflict(text,date,time,text,text,timestamptz)',
    'consultation_agenda_available(text,text,timestamptz,text,uuid)',
    'consultation_open_slots(public.admission_assignments,public.consultation_appointments,text,date,timestamptz)',
    'consultation_agenda_command(text,public.admission_assignments,text,text,jsonb)',
    'admission_agenda_zone(text,integer,double precision,jsonb)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC',signature);
    EXECUTE format('ALTER FUNCTION public.%s OWNER TO %I',signature,owner_name);
  END LOOP;
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.admission_agenda_zone(text,integer,double precision,jsonb) TO %I',login_name);
END $$;
