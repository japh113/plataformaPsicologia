-- Extend the isolated first-consultation agenda in place. Historical evidence is
-- neither copied nor reinterpreted. Provision before loading fictional fixtures.
DO $$
DECLARE relation_name text; populated boolean;
BEGIN
  IF current_setting('psicopanel.migration_target',true) IS DISTINCT FROM '025'
      OR current_database() !~ '^psicopanel_episode_[a-z0-9_]+$'
      OR NOT (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) THEN
    RAISE EXCEPTION '025 requires explicit isolated provisioning';
  END IF;
  FOR relation_name IN SELECT tablename FROM pg_tables WHERE schemaname='public'
      AND tablename NOT IN ('psicopanel_schema_migrations','admission_templates','consultation_schedule_guard','bilateral_request_policy')
      ORDER BY tablename LOOP
    EXECUTE format('LOCK TABLE public.%I IN ACCESS EXCLUSIVE MODE',relation_name);
    EXECUTE format('SELECT EXISTS(SELECT FROM public.%I)',relation_name) INTO populated;
    IF populated THEN RAISE EXCEPTION '025 requires an empty isolated destination'; END IF;
  END LOOP;
END $$;

ALTER TABLE public.consultation_consents DROP CONSTRAINT consultation_consents_version_check,
  ADD CHECK (version IN ('fictional-first-consultation-v1','fictional-continuing-treatment-v1'));

DO $$
DECLARE constraint_name text;
BEGIN
  FOR constraint_name IN
    SELECT conname FROM pg_constraint
      WHERE conrelid='public.consultation_appointments'::regclass AND contype='u'
        AND pg_get_constraintdef(oid) NOT LIKE 'UNIQUE (id,%'
  LOOP
    EXECUTE format('ALTER TABLE public.consultation_appointments DROP CONSTRAINT %I',constraint_name);
  END LOOP;
END $$;

ALTER TABLE public.consultation_appointments
  DROP CONSTRAINT consultation_appointments_status_check,
  ADD COLUMN kind text NOT NULL CHECK (kind IN ('first','follow_up')),
  ADD COLUMN schedule_timezone text NOT NULL CHECK (schedule_timezone='America/Los_Angeles'),
  ADD COLUMN starts_at timestamptz NOT NULL,
  ADD COLUMN completed_by text REFERENCES public.users(id),
  ADD COLUMN cancelled_by text REFERENCES public.users(id),
  ADD COLUMN cancelled_at timestamptz,
  ADD COLUMN cancellation_reason text,
  ADD CHECK (status IN ('pending','completed','cancelled')),
  ADD CHECK ((status='completed')=(completed_by IS NOT NULL)),
  ADD CHECK (completed_at IS NULL OR (completed_by=professional_id AND completed_at>=starts_at)),
  ADD CHECK ((status='cancelled')=(num_nonnulls(cancelled_by,cancelled_at,cancellation_reason)=3)),
  ADD CHECK (status='cancelled' OR num_nonnulls(cancelled_by,cancelled_at,cancellation_reason)=0),
  ADD CHECK (cancelled_at IS NULL OR (cancelled_at<starts_at AND
    cancellation_reason IN ('requested','treatment_withdrawn','agreement_ended')));

CREATE UNIQUE INDEX consultation_current_first ON public.consultation_appointments(episode_id)
  WHERE kind='first' AND status<>'cancelled';
CREATE UNIQUE INDEX consultation_patient_instant ON public.consultation_appointments(patient_id,starts_at)
  WHERE status<>'cancelled';
CREATE UNIQUE INDEX consultation_professional_instant ON public.consultation_appointments(professional_id,starts_at)
  WHERE status<>'cancelled';
CREATE UNIQUE INDEX consultation_patient_professional_day ON public.consultation_appointments(patient_id,professional_id,scheduled_date)
  WHERE status<>'cancelled';
CREATE INDEX consultation_episode_schedule ON public.consultation_appointments(episode_id,starts_at,id);

-- The sandbox shares the existing clinical calendar zone. Both occurrences
-- of a repeated wall hour and non-existent wall hours are rejected.
CREATE FUNCTION public.consultation_schedule_instant(day date, begins time) RETURNS timestamptz
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,public AS $$
DECLARE wall timestamp := day+begins;
        instant timestamptz := wall AT TIME ZONE 'America/Los_Angeles';
BEGIN
  IF begins>=time '24:00' OR extract(minute FROM begins)<>0 OR extract(second FROM begins)<>0 OR
    instant AT TIME ZONE 'America/Los_Angeles'<>wall OR
    (instant-interval '1 hour') AT TIME ZONE 'America/Los_Angeles'=wall OR
    (instant+interval '1 hour') AT TIME ZONE 'America/Los_Angeles'=wall THEN
    RAISE EXCEPTION 'consultation_invalid_time';
  END IF;
  RETURN instant;
END $$;

CREATE FUNCTION public.consultation_acquire_schedule() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  UPDATE public.consultation_schedule_guard SET tick=NOT tick WHERE lock_id;
$$;

CREATE OR REPLACE FUNCTION public.consultation_preserve_appointment() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF current_user<>(SELECT proowner::regrole::text FROM pg_proc
      WHERE oid='public.admission_consultation(text,integer,text,jsonb)'::regprocedure) OR
    TG_OP='DELETE' OR (TG_OP='INSERT' AND (NEW.status<>'pending' OR
      NEW.starts_at<>public.consultation_schedule_instant(NEW.scheduled_date,NEW.scheduled_time))) OR
    (TG_OP='UPDATE' AND (OLD.status<>'pending' OR NEW.status NOT IN ('completed','cancelled') OR
      (to_jsonb(NEW)-ARRAY['status','completed_at','completed_by','cancelled_at','cancelled_by','cancellation_reason'])<>
      (to_jsonb(OLD)-ARRAY['status','completed_at','completed_by','cancelled_at','cancelled_by','cancellation_reason']))) THEN
    RAISE EXCEPTION 'admission_immutable';
  END IF;
  RETURN NEW;
END $$;

-- Operations affecting occupancy follow the bilateral/admission locks with
-- the existing agenda guard. The legacy API only receives the narrow lock call.
CREATE FUNCTION public.consultation_resolve_withdrawal() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE consent record; stamp timestamptz;
BEGIN
  SELECT c.episode_id,c.account_id INTO consent
    FROM public.consultation_consents c JOIN public.consultation_activations x ON x.consent_id=c.id
    WHERE c.id=NEW.consent_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM public.consultation_acquire_schedule();
  stamp:=NEW.withdrawn_at;
  UPDATE public.consultation_appointments SET status='cancelled',cancelled_by=consent.account_id,
    cancelled_at=stamp,cancellation_reason='treatment_withdrawn'
    WHERE episode_id=consent.episode_id AND status='pending' AND starts_at>stamp;
  RETURN NULL;
END $$;

CREATE FUNCTION public.consultation_resolve_unlink() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE author text; stamp timestamptz;
BEGIN
  PERFORM public.consultation_acquire_schedule();
  stamp:=NEW.unlinked_at;
  IF NOT EXISTS (SELECT 1 FROM public.consultation_appointments s
      JOIN public.admission_assignments a USING(episode_id)
      WHERE a.agreement_id=NEW.id AND s.status='pending' AND s.starts_at>stamp) THEN
    RETURN NULL;
  END IF;
  -- The bilateral command appends the attributed event in the same transaction.
  SELECT actor_id INTO STRICT author FROM public.bilateral_events
    WHERE invitation_id IS NOT DISTINCT FROM NEW.invitation_id
      AND request_id IS NOT DISTINCT FROM NEW.request_id
      AND actor_id IN (NEW.account_id,NEW.psychologist_id)
      AND action='unlinked' AND created_at=NEW.unlinked_at;
  UPDATE public.consultation_appointments s SET status='cancelled',cancelled_by=author,
    cancelled_at=stamp,cancellation_reason='agreement_ended'
    FROM public.admission_assignments a
    WHERE a.agreement_id=NEW.id AND a.episode_id=s.episode_id AND s.status='pending' AND s.starts_at>stamp;
  RETURN NULL;
END $$;

CREATE TRIGGER consultation_withdrawal_schedule AFTER INSERT ON public.consultation_withdrawals
  FOR EACH ROW EXECUTE FUNCTION public.consultation_resolve_withdrawal();
CREATE CONSTRAINT TRIGGER consultation_unlink_schedule AFTER UPDATE ON public.bilateral_agreements
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  WHEN (OLD.state='completed' AND NEW.state='unlinked') EXECUTE FUNCTION public.consultation_resolve_unlink();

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
      OR extract(second FROM NEW.scheduled_time)<>0) THEN
    RAISE EXCEPTION 'consultation_full_hour';
  END IF;
  IF NEW.status IN ('pending','completed') AND EXISTS (
    SELECT 1 FROM public.consultation_appointments a
    WHERE a.status<>'cancelled' AND a.scheduled_date=NEW.scheduled_date AND (
      (a.patient_id=NEW.patient_id AND (a.scheduled_date+a.scheduled_time,a.scheduled_date+a.scheduled_time+interval '60 minutes')
        OVERLAPS (NEW.scheduled_date+NEW.scheduled_time,NEW.scheduled_date+NEW.scheduled_time+interval '60 minutes'))
      OR EXISTS (
        SELECT 1 FROM public.psychologist_patient_access spa
        WHERE spa.patient_id=NEW.patient_id AND spa.psychologist_user_id=a.professional_id
          AND (a.patient_id=NEW.patient_id OR
            (a.scheduled_date+a.scheduled_time,a.scheduled_date+a.scheduled_time+interval '60 minutes')
            OVERLAPS (NEW.scheduled_date+NEW.scheduled_time,NEW.scheduled_date+NEW.scheduled_time+interval '60 minutes'))
      )
    )
  ) THEN RAISE EXCEPTION 'consultation_slot_unavailable'; END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.consultation_appointment_projection(
  slot public.consultation_appointments, patient_actor boolean, operational boolean, stamp timestamptz
) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT jsonb_build_object('id',slot.id,'date',slot.scheduled_date,'time',to_char(slot.scheduled_time,'HH24:MI'),
    'status',slot.status,'durationMinutes',slot.duration_minutes,'kind',slot.kind,
    'startsAt',slot.starts_at,'timeZone',slot.schedule_timezone,
    'upcoming',slot.status='pending' AND slot.starts_at>stamp,
    'canCancel',(patient_actor OR operational) AND slot.status='pending' AND slot.starts_at>stamp,
    'canComplete',NOT patient_actor AND operational AND slot.status='pending' AND slot.starts_at<=stamp,
    'needsResolution',NOT operational AND slot.status='pending' AND slot.starts_at>stamp);
$$;

-- A separate account-owned reader returns booking metadata only, including
-- when there is no longer a live agreement or a professional is suspended.
CREATE FUNCTION public.admission_appointment_history(actor text, sv integer, expires double precision) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE subject text; result jsonb; stamp timestamptz;
BEGIN
  SELECT u.patient_id INTO subject FROM public.users u
    WHERE u.id=actor AND u.role='patient' AND u.is_active AND u.session_version=sv FOR NO KEY UPDATE;
  IF subject IS NULL THEN RAISE EXCEPTION 'admission_missing'; END IF;
  stamp:=clock_timestamp();
  IF expires IS NULL OR expires<=extract(epoch FROM stamp) THEN RAISE EXCEPTION 'admission_session'; END IF;
  SELECT coalesce(jsonb_agg(history ORDER BY history->>'id'),'[]'::jsonb) INTO result
  FROM (
    SELECT jsonb_build_object('id',a.id,'episodeId',a.episode_id::text,'professionalName',a.professional_name,
      'appointments',jsonb_agg(public.consultation_appointment_projection(s,true,false,stamp)
        -'needsResolution'-'canComplete' ORDER BY s.starts_at,s.id)) AS history
    FROM public.admission_assignments a
    JOIN public.consultation_appointments s ON (s.episode_id,s.patient_id,s.professional_id)=(a.episode_id,a.patient_id,a.psychologist_id)
    WHERE a.account_id=actor AND a.patient_id=subject
    GROUP BY a.id
  ) own;
  IF expires<=extract(epoch FROM clock_timestamp()) THEN RAISE EXCEPTION 'admission_session'; END IF;
  RETURN result;
END $$;

CREATE FUNCTION public.admission_consultation_candidates(actor text, sv integer, expires double precision) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE ordinary jsonb; result jsonb;
BEGIN
  ordinary:=public.admission_candidates(actor,sv,expires);
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id=actor AND role='psychologist') THEN
    RETURN ordinary;
  END IF;
  -- These references still pass the exact, current consultation authorization
  -- individually. A suspension or an ended link never becomes a clinical read.
  SELECT coalesce(jsonb_agg(id ORDER BY id),'[]'::jsonb) INTO result
  FROM (
    SELECT value::uuid AS id FROM jsonb_array_elements_text(ordinary)
    UNION
    SELECT a.id FROM public.admission_assignments a
      JOIN public.clinical_episodes e ON e.id=a.episode_id AND e.status='active'
      WHERE a.psychologist_id=actor AND a.state='revoked' AND EXISTS (
        SELECT 1 FROM public.consultation_appointments s
        WHERE s.episode_id=e.id AND s.status='pending' AND s.starts_at>clock_timestamp()
      )
    ORDER BY id LIMIT 100
  ) candidates;
  RETURN result;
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
  day date;
  begins time;
  terms text;
  terms_version text := 'fictional-continuing-treatment-v1';
  appointments jsonb;
  patient_label text;
  instant timestamptz;
  kind text;
  prior public.admission_operations%ROWTYPE;
  command_id uuid;
  digest text;
  result jsonb;
  criteria_revision constant text := 'fictional-sufficiency-v1';
  stamp timestamptz;
  private_note jsonb;
BEGIN
  IF op NOT IN ('status','summary','interview','care-review','sufficiency','consent','withdraw','revoke-admission','activate','book','complete','cancel','note') THEN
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
    OR (op IN ('interview','care-review','sufficiency','activate','book','complete','note') AND actor_is_patient) THEN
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
    AND participant_two_id IS NULL AND finalized_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'admission_missing'; END IF;

  -- The professional has passed the current identity, eligibility and agreement
  -- checks above. Revocation only leaves the unresolved future slots visible.
  IF a.state='revoked' AND NOT actor_is_patient AND op IN ('status','summary') THEN
    stamp:=clock_timestamp();
    IF e.status<>'active' THEN RAISE EXCEPTION 'admission_missing'; END IF;
    SELECT jsonb_agg(jsonb_build_object(
        'id',s.id,'date',s.scheduled_date,'time',to_char(s.scheduled_time,'HH24:MI'),
        'status',s.status,'durationMinutes',s.duration_minutes,'kind',s.kind,'needsResolution',true
      ) ORDER BY s.starts_at,s.id) INTO appointments
      FROM public.consultation_appointments s
      WHERE s.episode_id=e.id AND s.status='pending' AND s.starts_at>stamp;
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
  IF op='interview' THEN
    IF NOT live OR proof.id IS NULL OR proof.assignment_version<>a.version OR NOT EXISTS (
      SELECT 1 FROM public.admission_consents c WHERE c.assignment_id=a.id AND c.actor_id=a.account_id
        AND c.consent_hash=a.consent_hash AND c.consent_version=a.consent_version
    ) THEN RAISE EXCEPTION 'admission_missing'; END IF;
    IF proof.directed_revision IS NOT NULL THEN
      SELECT jsonb_build_object('answers',d.declarations,'recordedAt',d.recorded_at,'authorName',a.professional_name)
      INTO private_note FROM public.admission_directed_versions d
      WHERE d.assignment_id=a.id AND d.episode_id=e.id AND d.revision=proof.directed_revision
        AND d.revision=a.latest_document AND a.directed_review='validated' AND d.template_id=a.template_id
        AND d.patient_id=a.patient_id AND d.author_id=actor;
    ELSE
      SELECT jsonb_build_object('answers',d.answers,'recordedAt',d.submitted_at,'authorName',btrim(u.first_name||' '||coalesce(u.last_name,'')))
      INTO private_note FROM public.admission_submissions d JOIN public.users u ON u.id=d.author_id
      WHERE d.assignment_id=a.id AND d.episode_id=e.id AND d.number=proof.submission
        AND d.number=a.latest_submission AND a.review_state='validated' AND d.template_id=a.template_id
        AND d.patient_id=a.patient_id AND d.author_id=a.account_id;
    END IF;
    IF private_note IS NULL THEN RAISE EXCEPTION 'admission_missing'; END IF;
    IF (p->>'sessionExpiresAt')::double precision<=extract(epoch FROM clock_timestamp()) THEN
      RAISE EXCEPTION 'admission_session';
    END IF;
    RETURN private_note || jsonb_build_object('template',(SELECT definition FROM public.admission_templates WHERE id=a.template_id));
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
    IF e.status<>'prepared' OR NOT accepted OR p->>'consentId' IS DISTINCT FROM consent.id::text THEN
      RAISE EXCEPTION 'admission_conflict';
    END IF;
    stamp:=clock_timestamp();
    INSERT INTO public.consultation_activations VALUES(e.id,consent.id,stamp);
    UPDATE public.clinical_episodes SET status='active',started_at=stamp WHERE id=e.id AND status='prepared';
    IF NOT FOUND THEN RAISE EXCEPTION 'admission_conflict'; END IF;
  ELSIF op IN ('book','complete','cancel','note') THEN
    IF NOT live AND NOT (op='cancel' AND actor_is_patient) THEN RAISE EXCEPTION 'admission_missing'; END IF;

    IF op IN ('book','complete','cancel') THEN
      command_id:=(p->>'operationId')::uuid;
      IF command_id IS NULL THEN RAISE EXCEPTION 'admission_conflict'; END IF;
      digest:=encode(sha256(convert_to(jsonb_build_array(op,a.id,p->'appointmentId',p->'date',p->'time')::text,'UTF8')),'hex');
      SELECT * INTO prior FROM public.admission_operations o WHERE o.actor_id=actor AND o.operation_id=command_id;
      IF FOUND AND prior.fingerprint IS DISTINCT FROM digest THEN RAISE EXCEPTION 'admission_conflict'; END IF;
    END IF;

    IF prior.operation_id IS NOT NULL THEN
      result:=prior.result;
    ELSIF op='book' THEN
      IF p->>'date' IS NULL OR p->>'date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        OR p->>'time' IS NULL OR p->>'time' !~ '^([01][0-9]|2[0-3]):00$' THEN RAISE EXCEPTION 'admission_conflict'; END IF;
      day:=(p->>'date')::date; begins:=(p->>'time')::time;
      instant:=public.consultation_schedule_instant(day,begins);
      PERFORM public.consultation_acquire_schedule();
      stamp:=clock_timestamp();
      SELECT * INTO slot FROM public.consultation_appointments
        WHERE episode_id=e.id AND consultation_appointments.kind='first' AND status<>'cancelled';
      IF slot.id IS NULL THEN kind:='first';
      ELSIF slot.status='completed' AND consent.version='fictional-continuing-treatment-v1' AND instant>stamp THEN
        kind:='follow_up';
      ELSE RAISE EXCEPTION 'admission_conflict';
      END IF;
      IF NOT public.consultation_slot_covered(actor,day,begins) OR EXISTS (
        SELECT 1 FROM public.appointments legacy
        WHERE legacy.episode_id IS NULL AND legacy.scheduled_date=day AND legacy.status IN ('pending','completed')
          AND ((legacy.patient_id=a.patient_id AND
              (legacy.scheduled_date+legacy.scheduled_time,legacy.scheduled_date+legacy.scheduled_time+interval '60 minutes')
                OVERLAPS (day+begins,day+begins+interval '60 minutes'))
            OR EXISTS (SELECT 1 FROM public.psychologist_patient_access spa
              WHERE spa.patient_id=legacy.patient_id AND spa.psychologist_user_id=actor
              AND (legacy.patient_id=a.patient_id OR
                (legacy.scheduled_date+legacy.scheduled_time,legacy.scheduled_date+legacy.scheduled_time+interval '60 minutes')
                  OVERLAPS (day+begins,day+begins+interval '60 minutes'))))
      ) THEN RAISE EXCEPTION 'consultation_slot_unavailable'; END IF;
      BEGIN
        INSERT INTO public.consultation_appointments(episode_id,patient_id,professional_id,scheduled_date,scheduled_time,
          kind,schedule_timezone,starts_at)
          VALUES(e.id,a.patient_id,actor,day,begins,kind,'America/Los_Angeles',instant) RETURNING * INTO slot;
      EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'consultation_slot_unavailable';
      END;
      result:=jsonb_build_object('saved',true,'appointmentId',slot.id);
    ELSE
      IF op IN ('cancel','complete') THEN PERFORM public.consultation_acquire_schedule(); END IF;
      SELECT * INTO slot FROM public.consultation_appointments WHERE id=(p->>'appointmentId')::uuid AND episode_id=e.id FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'admission_missing'; END IF;
      stamp:=clock_timestamp();
      IF op='cancel' THEN
        IF slot.status<>'pending' OR slot.starts_at<=stamp THEN RAISE EXCEPTION 'admission_conflict'; END IF;
        UPDATE public.consultation_appointments SET status='cancelled',cancelled_by=actor,cancelled_at=stamp,
          cancellation_reason='requested' WHERE id=slot.id;
      ELSIF op='complete' THEN
        IF slot.status<>'pending' THEN RAISE EXCEPTION 'admission_conflict'; END IF;
        IF slot.starts_at>stamp THEN RAISE EXCEPTION 'consultation_future'; END IF;
        UPDATE public.consultation_appointments SET status='completed',completed_at=stamp,completed_by=actor WHERE id=slot.id;
      ELSE
        IF slot.kind<>'first' OR slot.status<>'completed' OR jsonb_typeof(p->'content') IS DISTINCT FROM 'string'
          OR length(btrim(p->>'content')) NOT BETWEEN 1 AND 10000 THEN RAISE EXCEPTION 'admission_conflict'; END IF;
        INSERT INTO public.consultation_notes(appointment_id,episode_id,patient_id,author_id,content)
          VALUES(slot.id,e.id,a.patient_id,actor,btrim(p->>'content')) ON CONFLICT DO NOTHING;
        IF NOT FOUND THEN RAISE EXCEPTION 'admission_conflict'; END IF;
      END IF;
      result:=jsonb_build_object('saved',true,'appointmentId',slot.id);
    END IF;

    IF command_id IS NOT NULL AND prior.operation_id IS NULL THEN
      INSERT INTO public.admission_operations(actor_id,operation_id,fingerprint,result)
        VALUES(actor,command_id,digest,result);
    END IF;
  END IF;
  IF (p->>'sessionExpiresAt') IS NULL OR (p->>'sessionExpiresAt')::double precision<=extract(epoch FROM clock_timestamp()) THEN
    RAISE EXCEPTION 'admission_session';
  END IF;
  IF op NOT IN ('status','summary') THEN RETURN coalesce(result,jsonb_build_object('saved',true)); END IF;

  stamp:=clock_timestamp();
  IF live THEN
    SELECT coalesce(jsonb_agg(public.consultation_appointment_projection(s,actor_is_patient,live,stamp)
        ORDER BY s.starts_at,s.id),'[]'::jsonb) INTO appointments
      FROM public.consultation_appointments s WHERE s.episode_id=e.id;
    IF NOT actor_is_patient THEN
      SELECT btrim(u.first_name||' '||coalesce(u.last_name,'')) INTO patient_label
        FROM public.users u WHERE u.id=a.account_id AND u.patient_id=a.patient_id;
    END IF;
  END IF;
  IF live THEN
    SELECT * INTO slot FROM public.consultation_appointments
      WHERE episode_id=e.id AND consultation_appointments.kind='first' AND status<>'cancelled';
    IF op='status' AND NOT actor_is_patient AND slot.id IS NOT NULL THEN
      SELECT jsonb_build_object('content',n.content,'recordedAt',n.created_at) INTO private_note
      FROM public.consultation_notes n WHERE n.appointment_id=slot.id AND n.episode_id=e.id AND n.author_id=actor
        AND n.patient_id=a.patient_id AND n.audience='professional_private';
    END IF;
  END IF;
  IF op='summary' THEN
    RETURN jsonb_build_object('id',a.id,'episodeId',e.id::text,'professionalName',a.professional_name,
      'status',CASE WHEN e.status='active' AND NOT live THEN 'withdrawn' ELSE e.status END,
      'documentVersion',doc,'sufficiencyConfirmed',proof.id IS NOT NULL,'consentAccepted',accepted,
      'consentWithdrawn',consent.id IS NOT NULL AND NOT accepted,'appointments',coalesce(appointments,'[]'::jsonb),
      'appointment',CASE WHEN slot.id IS NOT NULL THEN jsonb_build_object('date',slot.scheduled_date,
        'time',to_char(slot.scheduled_time,'HH24:MI'),'status',slot.status,'durationMinutes',slot.duration_minutes) END);
  END IF;
  RETURN jsonb_build_object('id',a.id,'episodeId',e.id::text,'professionalName',a.professional_name,
    'status',CASE WHEN e.status='active' AND NOT live THEN 'withdrawn' ELSE e.status END,
    'admissionVersion',a.version,'documentVersion',doc,'sufficiencyId',proof.id,
    'criteriaVersion',criteria_revision,'consentId',consent.id,'consentAccepted',accepted,
    'consentVersion',terms_version,'consentTerms',terms,'consentHash',encode(sha256(convert_to(terms,'UTF8')),'hex'),
    'appointment',CASE WHEN slot.id IS NOT NULL THEN public.consultation_appointment_projection(slot,actor_is_patient,live,stamp) END,
    'appointments',coalesce(appointments,'[]'::jsonb),
    'canBook',live AND NOT actor_is_patient AND
       (slot.id IS NULL OR (slot.status='completed' AND consent.version='fictional-continuing-treatment-v1')))
    || CASE WHEN op='status' AND NOT actor_is_patient
       THEN jsonb_build_object('note',private_note,'patientName',patient_label) ELSE '{}'::jsonb END;
END $$;

DO $$
DECLARE owner_name text; signature text;
        admission_login text := current_setting('psicopanel.admission_client',true);
        legacy_login text := current_setting('psicopanel.consultation_legacy_client',true);
BEGIN
  SELECT proowner::regrole::text INTO STRICT owner_name FROM pg_proc
    WHERE oid='public.admission_consultation(text,integer,text,jsonb)'::regprocedure;
  FOREACH signature IN ARRAY ARRAY['consultation_schedule_instant(date,time)','consultation_acquire_schedule()',
    'consultation_resolve_withdrawal()','consultation_resolve_unlink()',
    'consultation_appointment_projection(public.consultation_appointments,boolean,boolean,timestamptz)',
    'admission_appointment_history(text,integer,double precision)',
    'admission_consultation_candidates(text,integer,double precision)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC',signature);
    EXECUTE format('ALTER FUNCTION public.%s OWNER TO %I',signature,owner_name);
  END LOOP;
  EXECUTE format('GRANT SELECT (invitation_id,request_id,actor_id,action,created_at) ON public.bilateral_events TO %I',owner_name);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.admission_appointment_history(text,integer,double precision) TO %I',admission_login);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.admission_consultation_candidates(text,integer,double precision) TO %I',admission_login);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.consultation_acquire_schedule() TO %I',legacy_login);
END $$;
