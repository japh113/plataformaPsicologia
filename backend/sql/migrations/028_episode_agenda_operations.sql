-- Provision only the new, isolated episode agenda capability.
DO $$
BEGIN
  IF current_setting('psicopanel.migration_target',true) IS DISTINCT FROM '028'
    OR current_database() !~ '^psicopanel_episode_[a-z0-9_]+$'
    OR NOT (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) THEN
    RAISE EXCEPTION '028 requires explicit isolated provisioning';
  END IF;
END $$;

CREATE TABLE public.consultation_series (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id bigint NOT NULL REFERENCES public.consultation_activations(episode_id),
  patient_id text COLLATE "C" NOT NULL,
  professional_id text NOT NULL,
  first_date date NOT NULL,
  through_date date NOT NULL,
  wall_time time NOT NULL,
  time_zone text NOT NULL,
  interval_weeks integer NOT NULL CHECK (interval_weeks BETWEEN 1 AND 52),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(id,episode_id,patient_id,professional_id),
  FOREIGN KEY(episode_id,patient_id,professional_id)
    REFERENCES public.clinical_episode_participants(episode_id,patient_id,psychologist_user_id)
);
ALTER TABLE public.consultation_appointments ADD COLUMN series_id uuid,
  ADD CHECK (series_id IS NULL OR kind='follow_up'),
  ADD FOREIGN KEY(series_id,episode_id,patient_id,professional_id)
    REFERENCES public.consultation_series(id,episode_id,patient_id,professional_id);
CREATE INDEX consultation_series_appointments ON public.consultation_appointments(series_id,starts_at,id)
  WHERE series_id IS NOT NULL;
CREATE TRIGGER consultation_series_retention
  BEFORE UPDATE OR DELETE OR TRUNCATE ON public.consultation_series
  FOR EACH STATEMENT EXECUTE FUNCTION public.consultation_keep_agenda_event();

ALTER TABLE public.admission_assignments ADD UNIQUE(id,episode_id,patient_id,psychologist_id);
CREATE TABLE public.consultation_waitlist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL,
  episode_id bigint NOT NULL REFERENCES public.consultation_activations(episode_id),
  patient_id text COLLATE "C" NOT NULL,
  professional_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('first','follow_up')),
  scheduled_date date NOT NULL,
  scheduled_time time NOT NULL,
  schedule_timezone text NOT NULL,
  starts_at timestamptz NOT NULL,
  priority bigint NOT NULL,
  revision integer NOT NULL DEFAULT 0 CHECK (revision>=0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','withdrawn','fulfilled','invalidated')),
  appointment_id uuid UNIQUE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((status='fulfilled')=(appointment_id IS NOT NULL)),
  FOREIGN KEY(assignment_id,episode_id,patient_id,professional_id)
    REFERENCES public.admission_assignments(id,episode_id,patient_id,psychologist_id),
  FOREIGN KEY(episode_id,patient_id,professional_id)
    REFERENCES public.clinical_episode_participants(episode_id,patient_id,psychologist_user_id),
  FOREIGN KEY(appointment_id,episode_id,patient_id,professional_id)
    REFERENCES public.consultation_appointments(id,episode_id,patient_id,professional_id)
);
CREATE UNIQUE INDEX consultation_waitlist_active_entry ON public.consultation_waitlist(episode_id,starts_at)
  WHERE status='active';
CREATE UNIQUE INDEX consultation_waitlist_active_order ON public.consultation_waitlist(professional_id,starts_at,priority)
  WHERE status='active';
CREATE INDEX consultation_waitlist_operational_window ON public.consultation_waitlist(assignment_id,scheduled_date,id)
  WHERE status IN ('active','invalidated');
CREATE TRIGGER consultation_waitlist_retention
  BEFORE DELETE OR TRUNCATE ON public.consultation_waitlist
  FOR EACH STATEMENT EXECUTE FUNCTION public.consultation_keep_agenda_event();

CREATE TABLE public.consultation_frequency_events (
  episode_id bigint NOT NULL REFERENCES public.consultation_activations(episode_id),
  patient_id text COLLATE "C" NOT NULL,
  author_id text NOT NULL,
  revision integer NOT NULL CHECK (revision>0),
  unit text,
  amount integer,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(episode_id,revision),
  FOREIGN KEY(episode_id,patient_id,author_id)
    REFERENCES public.clinical_episode_participants(episode_id,patient_id,psychologist_user_id),
  CHECK (CASE unit WHEN 'per_week' THEN amount IS NOT NULL AND amount BETWEEN 1 AND 7
    WHEN 'every_weeks' THEN amount IS NOT NULL AND amount>=2
    WHEN 'monthly' THEN amount IS NULL WHEN 'as_needed' THEN amount IS NULL
    ELSE unit IS NULL AND amount IS NULL END)
);
CREATE TRIGGER consultation_frequency_retention
  BEFORE UPDATE OR DELETE OR TRUNCATE ON public.consultation_frequency_events
  FOR EACH STATEMENT EXECUTE FUNCTION public.consultation_keep_agenda_event();

CREATE FUNCTION public.consultation_frequency(episode bigint, professional boolean) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT coalesce((
    SELECT jsonb_build_object('unit',f.unit,'amount',f.amount)
      || CASE WHEN professional THEN jsonb_build_object('revision',f.revision,'changedAt',f.changed_at)
        ELSE '{}'::jsonb END
    FROM public.consultation_frequency_events f WHERE f.episode_id=episode ORDER BY revision DESC LIMIT 1
  ), '{"unit":null,"amount":null}'::jsonb ||
    CASE WHEN professional THEN '{"revision":0}'::jsonb ELSE '{}'::jsonb END)
$$;

CREATE FUNCTION public.consultation_booking_kind(episode bigint, consent_version text) RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT CASE (SELECT s.status FROM public.consultation_appointments s
    WHERE s.episode_id=episode AND s.kind='first' AND s.status IN ('pending','completed'))
    WHEN 'completed' THEN CASE WHEN consent_version='fictional-continuing-treatment-v1' THEN 'follow_up' END
    WHEN 'pending' THEN NULL ELSE 'first' END
$$;

-- SQL 027 retains its original single-appointment signature. The same
-- availability rule also accepts the full proposed edit set for preview.
CREATE FUNCTION public.consultation_agenda_available_except(professional text, patient text, instant timestamptz,
    zone text, excluded uuid[]) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT instant IS NOT NULL AND public.consultation_instant_covered(professional,instant,zone)
    AND NOT EXISTS (
      SELECT 1 FROM public.consultation_appointments a
      WHERE a.id<>ALL(excluded) AND a.status<>'cancelled'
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

CREATE OR REPLACE FUNCTION public.consultation_agenda_available(professional text, patient text, instant timestamptz,
    zone text, excluded uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT public.consultation_agenda_available_except(professional,patient,instant,zone,array_remove(ARRAY[excluded],NULL))
$$;

CREATE FUNCTION public.consultation_series_plan(
  a public.admission_assignments, action text, p jsonb, stamp timestamptz
) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE day date; through_day date; begins time; step integer; count_slots integer; shift_days integer;
  zone text:=public.consultation_professional_zone(a.psychologist_id);
  anchor public.consultation_appointments%ROWTYPE;
  targets uuid[]:='{}'; entries jsonb; token text; blocked boolean; all_unchanged boolean;
BEGIN
  IF action<>'cancel' THEN
    IF p->>'date' IS NULL OR p->>'date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      OR p->>'time' IS NULL OR p->>'time' !~ '^([01][0-9]|2[0-3]):00$'
      OR p->>'timeZone' IS DISTINCT FROM zone THEN RAISE EXCEPTION 'admission_conflict'; END IF;
    day:=(p->>'date')::date;
    begins:=(p->>'time')::time;
  END IF;
  IF action='create' THEN
    IF p->>'through' IS NULL OR p->>'through' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      OR p->>'everyWeeks' IS NULL OR p->>'everyWeeks' !~ '^[1-9][0-9]?$'
      THEN RAISE EXCEPTION 'consultation_series_limit'; END IF;
    through_day:=(p->>'through')::date;
    step:=(p->>'everyWeeks')::integer*7;
    IF step>364 OR through_day<day OR through_day>(stamp AT TIME ZONE zone)::date+interval '12 months'
      OR day<(stamp AT TIME ZONE zone)::date THEN RAISE EXCEPTION 'consultation_series_limit'; END IF;
    count_slots:=(through_day-day)/step+1;
    IF count_slots>52 THEN RAISE EXCEPTION 'consultation_series_limit'; END IF;
  ELSE
    SELECT * INTO anchor FROM public.consultation_appointments s WHERE s.id=(p->>'appointmentId')::uuid
      AND s.episode_id=a.episode_id AND s.patient_id=a.patient_id AND s.professional_id=a.psychologist_id
      AND s.series_id IS NOT NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'admission_missing'; END IF;
    IF anchor.status<>'pending' OR anchor.starts_at<=stamp THEN RAISE EXCEPTION 'admission_conflict'; END IF;
    SELECT array_agg(s.id ORDER BY s.starts_at,s.id) INTO targets
    FROM public.consultation_appointments s WHERE s.series_id=anchor.series_id
      AND s.status='pending' AND s.starts_at>=anchor.starts_at
      AND (s.id=anchor.id OR p->>'scope'='future');
    shift_days:=day-anchor.scheduled_date;
  END IF;
  WITH source AS (
    SELECT NULL::uuid AS id,NULL::integer AS revision,NULL::date AS old_date,NULL::time AS old_time,
      NULL::text AS old_zone,NULL::timestamptz AS old_start,day+n*step AS proposed_day
    FROM generate_series(0,count_slots-1) n
    UNION ALL
    SELECT s.id,s.schedule_revision,s.scheduled_date,s.scheduled_time,s.schedule_timezone,s.starts_at,
      CASE WHEN action='cancel' THEN s.scheduled_date ELSE s.scheduled_date+shift_days END
    FROM public.consultation_appointments s WHERE s.id=ANY(targets)
  ), proposed AS MATERIALIZED (
    SELECT source.*,CASE WHEN action='cancel' THEN old_time ELSE begins END AS proposed_time,
      CASE WHEN action='cancel' THEN old_zone ELSE zone END AS proposed_zone,
      CASE WHEN action='cancel' THEN old_start
        ELSE public.consultation_schedule_instant(proposed_day,begins,zone) END AS instant
    FROM source
  ), review AS (
    SELECT proposed.*, coalesce(action='edit' AND old_start=instant AND old_zone=zone AND
      old_date=proposed_day AND old_time=proposed_time,false) AS unchanged, CASE
      WHEN action='cancel' THEN NULL
      WHEN instant IS NULL THEN 'invalidTime'
      WHEN instant<=stamp THEN 'past'
      WHEN action='edit' AND proposed_day>(stamp AT TIME ZONE zone)::date+interval '12 months' THEN 'horizon'
      WHEN NOT public.consultation_agenda_available_except(a.psychologist_id,a.patient_id,instant,zone,targets)
        OR EXISTS(SELECT 1 FROM proposed other WHERE other.id IS DISTINCT FROM proposed.id
          AND (other.proposed_day=proposed.proposed_day
            OR (other.instant>proposed.instant-interval '60 minutes' AND other.instant<proposed.instant+interval '60 minutes')))
        THEN 'unavailable' END AS conflict
    FROM proposed
  )
  SELECT jsonb_agg(jsonb_build_object('appointmentId',id,'revision',revision,'previousDate',old_date,
    'previousTime',to_char(old_time,'HH24:MI'),'previousTimeZone',old_zone,
    'date',proposed_day,'time',to_char(proposed_time,'HH24:MI'),'timeZone',proposed_zone,
    'startsAt',instant,'unchanged',unchanged,'conflict',conflict) ORDER BY coalesce(old_start,instant),proposed_day,id),
    bool_or(conflict IS NOT NULL),bool_and(unchanged)
  INTO entries,blocked,all_unchanged FROM review;
  IF NOT blocked AND NOT all_unchanged THEN
    token:=encode(sha256(convert_to(jsonb_build_array(a.id,a.version,action,
      p-ARRAY['id','emailDigest','phoneDigest','sessionExpiresAt','operationId','confirmed','proposalToken'],entries)::text,'UTF8')),'hex');
  END IF;
  RETURN jsonb_build_object('occurrences',entries,'count',jsonb_array_length(entries),'proposalToken',token,'unchanged',all_unchanged);
END $$;

CREATE FUNCTION public.consultation_series_command(
  actor text,a public.admission_assignments,op text,p jsonb,stamp timestamptz
) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE action text:=p->>'action'; plan jsonb; series uuid; item jsonb; affected jsonb:='[]';
  anchor_date date; shift_direction integer;
BEGIN
  IF action IS NULL OR action NOT IN ('create','edit','cancel')
    OR (action<>'create' AND (p->>'scope' IS NULL OR p->>'scope' NOT IN ('one','future')))
    THEN RAISE EXCEPTION 'admission_conflict'; END IF;
  plan:=public.consultation_series_plan(a,action,p,stamp);
  IF op='series-preview' THEN RETURN plan; END IF;
  IF plan->>'proposalToken' IS NULL OR plan->>'proposalToken' IS DISTINCT FROM p->>'proposalToken' THEN
    RETURN plan||jsonb_build_object('staleProposal',true);
  END IF;
  IF action='create' THEN
    INSERT INTO public.consultation_series(episode_id,patient_id,professional_id,first_date,through_date,
      wall_time,time_zone,interval_weeks)
    VALUES(a.episode_id,a.patient_id,actor,(p->>'date')::date,(p->>'through')::date,
      (p->>'time')::time,p->>'timeZone',(p->>'everyWeeks')::integer) RETURNING id INTO series;
    WITH inserted AS (
      INSERT INTO public.consultation_appointments(episode_id,patient_id,professional_id,kind,
        scheduled_date,scheduled_time,schedule_timezone,starts_at,series_id)
      SELECT a.episode_id,a.patient_id,actor,'follow_up',(i->>'date')::date,(i->>'time')::time,
        i->>'timeZone',(i->>'startsAt')::timestamptz,series
      FROM jsonb_array_elements(plan->'occurrences') i RETURNING id,starts_at
    )
    SELECT jsonb_agg(id ORDER BY starts_at) INTO affected FROM inserted;
  ELSE
    SELECT scheduled_date,series_id INTO anchor_date,series FROM public.consultation_appointments
      WHERE id=(p->>'appointmentId')::uuid;
    shift_direction:=CASE WHEN action='edit' AND (p->>'date')::date>anchor_date THEN -1 ELSE 1 END;
    -- Move later dates first when moving forward so self-overlapping target
    -- dates are freed by the previous update. Each update retains its UUID.
    FOR item IN SELECT i FROM jsonb_array_elements(plan->'occurrences') i
      ORDER BY ((i->>'previousDate')::date-date '2000-01-01')*shift_direction,i->>'appointmentId'
    LOOP
      IF item->'unchanged'='true'::jsonb THEN CONTINUE; END IF;
      IF action='edit' THEN
        UPDATE public.consultation_appointments SET scheduled_date=(item->>'date')::date,
          scheduled_time=(item->>'time')::time,schedule_timezone=item->>'timeZone',starts_at=(item->>'startsAt')::timestamptz
        WHERE id=(item->>'appointmentId')::uuid AND schedule_revision=(item->>'revision')::integer
          AND starts_at>clock_timestamp();
      ELSE
        UPDATE public.consultation_appointments SET status='cancelled',cancelled_by=actor,cancelled_at=stamp,
          cancellation_reason='requested'
        WHERE id=(item->>'appointmentId')::uuid AND schedule_revision=(item->>'revision')::integer
          AND starts_at>clock_timestamp();
      END IF;
      IF NOT FOUND THEN RAISE EXCEPTION 'admission_conflict'; END IF;
      affected:=affected||jsonb_build_array(item->'appointmentId');
    END LOOP;
  END IF;
  RETURN jsonb_build_object('saved',true,'seriesId',series,'appointmentIds',affected);
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'consultation_slot_unavailable';
END $$;

CREATE FUNCTION public.consultation_invalidate_waitlist() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE episode bigint;
BEGIN
  IF TG_TABLE_NAME='consultation_withdrawals' THEN
    SELECT x.episode_id INTO episode FROM public.consultation_activations x WHERE x.consent_id=NEW.consent_id;
  ELSIF TG_TABLE_NAME='clinical_episodes' THEN
    episode:=NEW.id;
  ELSE
    episode:=NEW.episode_id;
  END IF;
  IF EXISTS(SELECT 1 FROM public.consultation_waitlist w WHERE w.episode_id=episode AND w.status='active') THEN
    PERFORM public.consultation_acquire_schedule();
    UPDATE public.consultation_waitlist w SET status='invalidated',revision=revision+1,changed_at=clock_timestamp()
      WHERE w.episode_id=episode AND w.status='active';
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER consultation_waitlist_admission_revoked AFTER UPDATE ON public.admission_assignments
  FOR EACH ROW WHEN (OLD.state='accepted' AND NEW.state<>'accepted') EXECUTE FUNCTION public.consultation_invalidate_waitlist();
CREATE TRIGGER consultation_waitlist_episode_changed AFTER UPDATE ON public.clinical_episodes
  FOR EACH ROW WHEN (OLD.status='active' AND (NEW.status<>'active' OR NEW.finalized_at IS NOT NULL))
  EXECUTE FUNCTION public.consultation_invalidate_waitlist();
CREATE TRIGGER consultation_waitlist_treatment_withdrawn AFTER INSERT ON public.consultation_withdrawals
  FOR EACH ROW EXECUTE FUNCTION public.consultation_invalidate_waitlist();

CREATE FUNCTION public.consultation_waitlist_state(
  w public.consultation_waitlist, booking_kind text, zone text, stamp timestamptz
) RETURNS text LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT CASE WHEN w.status<>'active' THEN w.status
    WHEN w.starts_at<=stamp THEN 'elapsed'
    WHEN w.kind IS DISTINCT FROM booking_kind THEN 'preconditions'
    WHEN w.schedule_timezone<>zone THEN 'zone_changed'
    WHEN NOT public.consultation_instant_covered(w.professional_id,w.starts_at,zone) THEN 'uncovered'
    WHEN NOT public.consultation_agenda_available(w.professional_id,w.patient_id,w.starts_at,zone,NULL) THEN 'unavailable'
    ELSE 'eligible' END
$$;

CREATE FUNCTION public.consultation_waitlist_command(
  actor text,a public.admission_assignments,op text,p jsonb,stamp timestamptz,booking_kind text
) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE entry public.consultation_waitlist%ROWTYPE; zone text:=public.consultation_professional_zone(actor);
  day date; begins time; instant timestamptz; next_position bigint; booked jsonb;
BEGIN
  IF op='waitlist-window' THEN
    day:=(p->>'from')::date;
    IF day IS NULL OR p->>'through' IS DISTINCT FROM p->>'from' THEN RAISE EXCEPTION 'admission_conflict'; END IF;
    RETURN jsonb_build_object('id',a.id,'patientName',(SELECT btrim(u.first_name||' '||coalesce(u.last_name,''))
      FROM public.users u WHERE u.id=a.account_id AND u.patient_id=a.patient_id),
      'entries',coalesce((SELECT jsonb_agg(jsonb_build_object('id',w.id,'revision',w.revision,'kind',w.kind,
        'date',w.scheduled_date,'time',to_char(w.scheduled_time,'HH24:MI'),'timeZone',w.schedule_timezone,
        'startsAt',w.starts_at,'priority',w.priority::text,'status',w.status,
        'state',public.consultation_waitlist_state(w,booking_kind,zone,stamp)) ORDER BY w.starts_at,w.priority)
        FROM public.consultation_waitlist w WHERE w.assignment_id=a.id AND w.episode_id=a.episode_id
          AND w.professional_id=actor AND w.status IN ('active','invalidated') AND w.scheduled_date=day), '[]'::jsonb));
  END IF;
  IF op='waitlist-add' THEN
    IF p->>'timeZone' IS DISTINCT FROM zone OR p->>'date' IS NULL OR p->>'date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      OR p->>'time' IS NULL OR p->>'time' !~ '^([01][0-9]|2[0-3]):00$'
      OR booking_kind IS NULL OR p->>'kind' IS DISTINCT FROM booking_kind THEN RAISE EXCEPTION 'admission_conflict'; END IF;
    day:=(p->>'date')::date; begins:=(p->>'time')::time;
    instant:=public.consultation_schedule_instant(day,begins,zone);
    IF instant IS NULL THEN RAISE EXCEPTION 'consultation_invalid_time'; END IF;
    IF instant<=stamp OR NOT public.consultation_instant_covered(actor,instant,zone) THEN
      RAISE EXCEPTION 'consultation_slot_unavailable'; END IF;
    IF EXISTS(SELECT 1 FROM public.consultation_waitlist w
      WHERE w.episode_id=a.episode_id AND w.starts_at=instant AND w.status='active') THEN
      RAISE EXCEPTION 'consultation_waitlist_duplicate'; END IF;
  ELSE
    SELECT * INTO entry FROM public.consultation_waitlist w WHERE w.id=(p->>'entryId')::uuid
      AND w.assignment_id=a.id AND w.episode_id=a.episode_id AND w.professional_id=actor FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'admission_missing'; END IF;
    IF entry.status<>'active' OR p->'expectedRevision' IS DISTINCT FROM to_jsonb(entry.revision) THEN
      RAISE EXCEPTION 'admission_conflict'; END IF;
    instant:=entry.starts_at;
  END IF;
  IF op IN ('waitlist-add','waitlist-priority') THEN
    IF instant<=stamp OR p->>'position' IS NULL OR p->>'position' NOT IN ('first','last') THEN
      RAISE EXCEPTION 'admission_conflict'; END IF;
    SELECT CASE WHEN p->>'position'='first' THEN coalesce(min(w.priority),0)-1 ELSE coalesce(max(w.priority),0)+1 END
      INTO next_position FROM public.consultation_waitlist w
      WHERE w.professional_id=actor AND w.starts_at=instant AND w.status='active';
    IF op='waitlist-add' THEN
      INSERT INTO public.consultation_waitlist(assignment_id,episode_id,patient_id,professional_id,kind,
        scheduled_date,scheduled_time,schedule_timezone,starts_at,priority)
      VALUES(a.id,a.episode_id,a.patient_id,actor,booking_kind,day,begins,zone,instant,next_position) RETURNING * INTO entry;
    ELSE
      UPDATE public.consultation_waitlist SET priority=next_position,revision=revision+1,changed_at=stamp WHERE id=entry.id;
    END IF;
  ELSIF op='waitlist-withdraw' THEN
    UPDATE public.consultation_waitlist SET status='withdrawn',revision=revision+1,changed_at=stamp WHERE id=entry.id;
  ELSIF op='waitlist-assign' THEN
    IF public.consultation_waitlist_state(entry,booking_kind,zone,stamp)<>'eligible' THEN
      RAISE EXCEPTION 'consultation_slot_unavailable'; END IF;
    -- The exact booking kind and slot were checked under the existing guard.
    -- The appointment, fulfillment and receipt share this transaction.
    INSERT INTO public.consultation_appointments(episode_id,patient_id,professional_id,kind,
      scheduled_date,scheduled_time,schedule_timezone,starts_at)
    VALUES(a.episode_id,a.patient_id,actor,booking_kind,entry.scheduled_date,entry.scheduled_time,zone,instant)
    RETURNING jsonb_build_object('appointmentId',id) INTO booked;
    UPDATE public.consultation_waitlist SET status='fulfilled',appointment_id=(booked->>'appointmentId')::uuid,
      revision=revision+1,changed_at=stamp WHERE id=entry.id;
  END IF;
  RETURN jsonb_build_object('saved',true,'entryId',entry.id)||coalesce(booked,'{}');
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'consultation_slot_unavailable';
END $$;

CREATE FUNCTION public.consultation_block_two_command(
  actor text,a public.admission_assignments,consent_version text,op text,p jsonb
) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE command_id uuid:=(p->>'operationId')::uuid; prior public.admission_operations%ROWTYPE;
  digest text; result jsonb; stamp timestamptz; booking_kind text; frequency jsonb;
BEGIN
  IF op NOT IN ('series-preview','waitlist-window') THEN
    IF command_id IS NULL OR p->'confirmed' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION 'admission_conflict'; END IF;
    digest:=encode(sha256(convert_to(jsonb_build_array(op,a.id,
      p-ARRAY['id','emailDigest','phoneDigest','sessionExpiresAt','operationId','confirmed'])::text,'UTF8')),'hex');
    SELECT * INTO prior FROM public.admission_operations WHERE actor_id=actor AND operation_id=command_id;
    IF FOUND THEN
      IF prior.fingerprint IS DISTINCT FROM digest THEN RAISE EXCEPTION 'admission_conflict'; END IF;
      RETURN prior.result;
    END IF;
  END IF;
  IF op IN ('series-confirm','waitlist-add','waitlist-priority','waitlist-withdraw','waitlist-assign') THEN
    PERFORM public.consultation_acquire_schedule();
  END IF;
  stamp:=clock_timestamp();
  booking_kind:=public.consultation_booking_kind(a.episode_id,consent_version);
  IF op IN ('series-preview','series-confirm') THEN
    IF booking_kind IS DISTINCT FROM 'follow_up' THEN RAISE EXCEPTION 'admission_missing'; END IF;
    result:=public.consultation_series_command(actor,a,op,p,stamp);
    IF op='series-preview' OR result->'staleProposal'='true'::jsonb THEN RETURN result; END IF;
  ELSIF op='set-frequency' THEN
    frequency:=public.consultation_frequency(a.episode_id,true);
    IF p->'expectedRevision' IS DISTINCT FROM frequency->'revision' OR NOT (p ? 'unit' AND p ? 'amount') THEN
      RAISE EXCEPTION 'admission_conflict'; END IF;
    INSERT INTO public.consultation_frequency_events(episode_id,patient_id,author_id,revision,unit,amount,changed_at)
    VALUES(a.episode_id,a.patient_id,actor,(frequency->>'revision')::integer+1,p->>'unit',(p->>'amount')::integer,stamp);
    result:=jsonb_build_object('saved',true);
  ELSE
    result:=public.consultation_waitlist_command(actor,a,op,p,stamp,booking_kind);
    IF op='waitlist-window' THEN RETURN result; END IF;
  END IF;
  INSERT INTO public.admission_operations(actor_id,operation_id,fingerprint,result) VALUES(actor,command_id,digest,result);
  RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.consultation_appointment_projection(
  slot public.consultation_appointments, patient_actor boolean, operational boolean, stamp timestamptz
) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT jsonb_build_object('id',slot.id,'date',slot.scheduled_date,'time',to_char(slot.scheduled_time,'HH24:MI'),
    'status',slot.status,'durationMinutes',slot.duration_minutes,'kind',slot.kind,
    'startsAt',slot.starts_at,'timeZone',slot.schedule_timezone,
    'recurring',slot.series_id IS NOT NULL,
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
      'history-page','calendar-window','slots','agenda-history','zone-conflicts','reschedule','no-show','correct-attendance',
      'series-preview','series-confirm','waitlist-window','waitlist-add','waitlist-priority',
      'waitlist-withdraw','waitlist-assign','set-frequency') THEN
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
      'slots','agenda-history','zone-conflicts','reschedule','no-show','correct-attendance',
      'series-preview','series-confirm','waitlist-window','waitlist-add','waitlist-priority',
      'waitlist-withdraw','waitlist-assign','set-frequency') AND actor_is_patient) THEN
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
  IF op IN ('series-preview','series-confirm','waitlist-window','waitlist-add','waitlist-priority',
      'waitlist-withdraw','waitlist-assign','set-frequency') THEN
    IF NOT live OR actor_is_patient THEN RAISE EXCEPTION 'admission_missing'; END IF;
    result:=public.consultation_block_two_command(actor,a,consent.version,op,p);
    IF (p->>'sessionExpiresAt') IS NULL OR (p->>'sessionExpiresAt')::double precision<=extract(epoch FROM clock_timestamp())
      THEN RAISE EXCEPTION 'admission_session'; END IF;
    RETURN result;
  END IF;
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
        'status',e.status,'admissionVersion',a.version,'agreementId',a.agreement_id,'agendaBlockTwo',true,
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
    || CASE WHEN live THEN jsonb_build_object('workspace',workspace,'agreementId',a.agreement_id,
      'frequency',public.consultation_frequency(e.id,NOT actor_is_patient),'agendaBlockTwo',true) ELSE '{}'::jsonb END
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
  IF op NOT IN ('context','status','calendar-window','zone-conflicts','waitlist-window') OR jsonb_typeof(items) IS DISTINCT FROM 'array'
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
BEGIN
  SELECT proowner::regrole::text INTO STRICT owner_name FROM pg_proc
    WHERE oid='public.admission_consultation(text,integer,text,jsonb)'::regprocedure;
  FOREACH relation_name IN ARRAY ARRAY['consultation_series','consultation_waitlist','consultation_frequency_events'] LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC',relation_name);
    EXECUTE format('ALTER TABLE public.%I OWNER TO %I',relation_name,owner_name);
  END LOOP;
  FOREACH signature IN ARRAY ARRAY[
    'consultation_frequency(bigint,boolean)','consultation_booking_kind(bigint,text)',
    'consultation_agenda_available_except(text,text,timestamptz,text,uuid[])',
    'consultation_series_plan(public.admission_assignments,text,jsonb,timestamptz)',
    'consultation_series_command(text,public.admission_assignments,text,jsonb,timestamptz)',
    'consultation_invalidate_waitlist()',
    'consultation_waitlist_state(public.consultation_waitlist,text,text,timestamptz)',
    'consultation_waitlist_command(text,public.admission_assignments,text,jsonb,timestamptz,text)',
    'consultation_block_two_command(text,public.admission_assignments,text,text,jsonb)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC',signature);
    EXECUTE format('ALTER FUNCTION public.%s OWNER TO %I',signature,owner_name);
  END LOOP;
END $$;
