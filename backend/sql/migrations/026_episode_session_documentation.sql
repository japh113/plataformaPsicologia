-- Provision explicitly in a fictional, isolated target. No historical rows are
-- converted. Existing originals keep their provenance and sole appointment.
DO $$
BEGIN
  IF current_setting('psicopanel.migration_target',true) IS DISTINCT FROM '026'
    OR current_database() !~ '^psicopanel_episode_[a-z0-9_]+$'
    OR NOT (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) THEN
    RAISE EXCEPTION '026 requires explicit isolated provisioning';
  END IF;
END $$;

-- Authorization can end independently of the clinical lifecycle. Only the
-- episode's own status determines whether this individual pair is reserved.
CREATE UNIQUE INDEX clinical_episodes_current_individual_pair_idx
  ON public.clinical_episodes(participant_one_id,psychologist_user_id)
  WHERE modality='individual' AND status IN ('active','paused');

CREATE FUNCTION public.admission_current_individual_episode(patient text,professional text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT EXISTS(SELECT 1 FROM public.clinical_episodes
    WHERE participant_one_id=patient AND psychologist_user_id=professional
      AND modality='individual' AND status IN ('active','paused'));
$$;

-- Both admission modes write these tables under admission_context's
-- transaction barrier. Replays return their receipts before reaching a write.
CREATE FUNCTION public.admission_guard_individual_preparation() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF EXISTS(SELECT 1 FROM public.clinical_episodes e WHERE e.id=NEW.episode_id AND e.modality='individual'
    AND public.admission_current_individual_episode(e.participant_one_id,e.psychologist_user_id)) THEN
    RAISE EXCEPTION 'admission_current_episode';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER admission_individual_preparation_current_guard BEFORE INSERT ON public.admission_preparations
  FOR EACH ROW EXECUTE FUNCTION public.admission_guard_individual_preparation();
CREATE TRIGGER admission_individual_assignment_current_guard BEFORE INSERT ON public.admission_assignments
  FOR EACH ROW EXECUTE FUNCTION public.admission_guard_individual_preparation();

CREATE OR REPLACE FUNCTION public.admission_care_context(actor text, sv integer, p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
  typed_role text;
  candidate uuid;
  found_count integer:=0;
  assignments jsonb:='[]'::jsonb;
  preparations jsonb;
  can_prepare boolean;
BEGIN
  SELECT role INTO typed_role FROM public.users WHERE id=actor AND is_active AND session_version=sv;
  IF NOT FOUND THEN RAISE EXCEPTION 'admission_session'; END IF;
  IF typed_role='psychologist' THEN
    preparations:=public.admission_command(actor,sv,'preparations',p);
    SELECT NOT public.admission_current_individual_episode(g.patient_id,g.psychologist_id)
      INTO STRICT can_prepare FROM public.bilateral_agreements g
      WHERE g.id=(p->>'agreementId')::uuid AND g.psychologist_id=actor;
  ELSIF typed_role='patient' THEN
    PERFORM id FROM public.users WHERE id=actor AND role='patient' AND is_active AND session_version=sv FOR NO KEY UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'admission_session'; END IF;
  ELSE
    RAISE EXCEPTION 'admission_missing';
  END IF;
  IF coalesce((p->>'sessionExpiresAt')::double precision,0)<=extract(epoch FROM clock_timestamp()) THEN
    RAISE EXCEPTION 'admission_session';
  END IF;
  FOR candidate IN
    SELECT a.id FROM public.admission_assignments a JOIN public.users u ON u.id=actor
    WHERE a.agreement_id=(p->>'agreementId')::uuid AND (
      (typed_role='patient' AND a.account_id=actor AND a.patient_id=u.patient_id)
      OR (typed_role='psychologist' AND a.psychologist_id=actor AND a.state<>'revoked')
    ) ORDER BY a.created_at DESC,a.id LIMIT 101
  LOOP
    found_count:=found_count+1;
    IF found_count>100 THEN RAISE EXCEPTION 'admission_context_limit'; END IF;
    BEGIN
      assignments:=assignments||jsonb_build_array(public.admission_command(actor,sv,'summary',p||jsonb_build_object('id',candidate)));
    EXCEPTION WHEN SQLSTATE 'P0001' THEN
      IF SQLERRM<>'admission_missing' THEN RAISE; END IF;
    END;
  END LOOP;
  IF (p->>'sessionExpiresAt')::double precision<=extract(epoch FROM clock_timestamp()) THEN
    RAISE EXCEPTION 'admission_session';
  END IF;
  RETURN jsonb_build_object('assignments',assignments)
    || CASE WHEN typed_role='psychologist' THEN jsonb_build_object('preparations',preparations,
      'canPrepare',can_prepare,'templates',public.admission_command(actor,sv,'templates',p)) ELSE '{}'::jsonb END;
END $$;

CREATE FUNCTION public.consultation_narrative_valid(fields jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,public AS $$
  SELECT CASE WHEN jsonb_typeof(fields)='object' THEN
    (SELECT count(*)=4 AND coalesce(bool_and(key IN ('evolution','interventions','observations','plan')
      AND jsonb_typeof(value)='string' AND length(value #>> '{}')<=4000),false)
     FROM jsonb_each(fields))
    ELSE false END;
$$;

CREATE TABLE public.consultation_session_notes (
  appointment_id uuid PRIMARY KEY,
  episode_id bigint NOT NULL,
  patient_id text COLLATE "C" NOT NULL,
  author_id text NOT NULL,
  audience text NOT NULL DEFAULT 'professional_private' CHECK(audience='professional_private'),
  template_version text NOT NULL DEFAULT 'session-narrative-v1' CHECK(template_version='session-narrative-v1'),
  revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
  fields jsonb NOT NULL CHECK(public.consultation_narrative_valid(fields)),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finalized_at timestamptz,
  FOREIGN KEY(appointment_id,episode_id,patient_id,author_id)
    REFERENCES public.consultation_appointments(id,episode_id,patient_id,professional_id),
  UNIQUE(appointment_id,author_id),
  CHECK(updated_at>=created_at AND (finalized_at IS NULL OR finalized_at=updated_at))
);

CREATE TABLE public.consultation_note_addenda (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id uuid NOT NULL,
  author_id text NOT NULL,
  reason text NOT NULL CHECK(length(reason) BETWEEN 1 AND 400 AND reason ~ '[^[:space:]]'),
  content text NOT NULL CHECK(length(content) BETWEEN 1 AND 4000 AND content ~ '[^[:space:]]'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY(appointment_id,author_id) REFERENCES public.consultation_session_notes(appointment_id,author_id)
);
CREATE INDEX consultation_addenda_by_note ON public.consultation_note_addenda(appointment_id,created_at,id);
CREATE INDEX consultation_pending_schedule ON public.consultation_appointments(episode_id,starts_at,id) WHERE status='pending';
CREATE INDEX consultation_sessions_realized ON public.consultation_appointments(episode_id,starts_at DESC,id DESC) WHERE status='completed';

CREATE FUNCTION public.consultation_protect_session_documentation() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF current_user<>(SELECT proowner::regrole::text FROM pg_proc
      WHERE oid='public.admission_consultation(text,integer,text,jsonb)'::regprocedure) THEN
    RAISE EXCEPTION 'admission_immutable';
  END IF;
  IF TG_TABLE_NAME='consultation_note_addenda' THEN
    IF NOT EXISTS (SELECT 1 FROM public.consultation_session_notes n WHERE n.appointment_id=NEW.appointment_id
      AND n.author_id=NEW.author_id AND n.finalized_at IS NOT NULL AND NEW.created_at>=n.finalized_at) THEN
      RAISE EXCEPTION 'admission_immutable';
    END IF;
  ELSIF TG_OP='INSERT' THEN
    IF NEW.revision<>1 OR NEW.finalized_at IS NOT NULL OR NOT EXISTS (
        SELECT 1 FROM public.consultation_appointments s WHERE s.id=NEW.appointment_id
          AND s.episode_id=NEW.episode_id AND s.patient_id=NEW.patient_id AND s.professional_id=NEW.author_id
          AND s.status='completed' AND s.starts_at<=clock_timestamp()) OR EXISTS (
        SELECT 1 FROM public.consultation_notes o WHERE o.appointment_id=NEW.appointment_id) THEN
      RAISE EXCEPTION 'admission_immutable';
    END IF;
  ELSIF OLD.finalized_at IS NOT NULL OR NEW.revision<>OLD.revision+1 OR NEW.updated_at<OLD.updated_at
      OR (to_jsonb(NEW)-ARRAY['revision','fields','updated_at','finalized_at']) IS DISTINCT FROM
         (to_jsonb(OLD)-ARRAY['revision','fields','updated_at','finalized_at'])
      OR (NEW.finalized_at IS NOT NULL AND (NEW.fields IS DISTINCT FROM OLD.fields OR NOT EXISTS (
        SELECT 1 FROM jsonb_each_text(OLD.fields) WHERE value ~ '[^[:space:]]'))) THEN
    RAISE EXCEPTION 'admission_immutable';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER consultation_session_note_guard BEFORE INSERT OR UPDATE ON public.consultation_session_notes
  FOR EACH ROW EXECUTE FUNCTION public.consultation_protect_session_documentation();
CREATE TRIGGER consultation_session_note_retention BEFORE DELETE OR TRUNCATE ON public.consultation_session_notes
  FOR EACH STATEMENT EXECUTE FUNCTION public.admission_immutable();
CREATE TRIGGER consultation_addendum_guard BEFORE INSERT ON public.consultation_note_addenda
  FOR EACH ROW EXECUTE FUNCTION public.consultation_protect_session_documentation();
CREATE TRIGGER consultation_addendum_retention BEFORE UPDATE OR DELETE OR TRUNCATE ON public.consultation_note_addenda
  FOR EACH STATEMENT EXECUTE FUNCTION public.admission_immutable();
CREATE TRIGGER consultation_previous_original_read_only BEFORE INSERT ON public.consultation_notes
  FOR EACH STATEMENT EXECUTE FUNCTION public.admission_immutable();

CREATE FUNCTION public.consultation_session_documentation(actor text,a public.admission_assignments,
    op text,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE
  slot public.consultation_appointments%ROWTYPE;
  note public.consultation_session_notes%ROWTYPE;
  original public.consultation_notes%ROWTYPE;
  prior public.admission_operations%ROWTYPE;
  command_id uuid;
  digest text;
  result jsonb;
  addendum_id uuid;
  expected integer;
  stamp timestamptz;
BEGIN
  SELECT * INTO slot FROM public.consultation_appointments s
    WHERE (s.id,s.episode_id,s.patient_id,s.professional_id)=((p->>'appointmentId')::uuid,a.episode_id,a.patient_id,actor)
      AND s.status='completed' AND s.starts_at<=clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'admission_missing'; END IF;
  SELECT * INTO note FROM public.consultation_session_notes n WHERE n.appointment_id=slot.id AND n.author_id=actor;
  SELECT * INTO original FROM public.consultation_notes o WHERE o.appointment_id=slot.id AND o.author_id=actor
    AND o.episode_id=a.episode_id AND o.patient_id=a.patient_id AND o.audience='professional_private';
  IF op='session-documentation' THEN
    IF original.appointment_id IS NOT NULL THEN
      RETURN jsonb_build_object('state','original','appointmentId',slot.id,'authorId',actor,
        'provenance',original.provenance_version,'content',original.content,'recordedAt',original.created_at);
    END IF;
    IF note.appointment_id IS NULL THEN
      RETURN jsonb_build_object('state','pending','appointmentId',slot.id,'revision',0);
    END IF;
    RETURN jsonb_build_object('state',CASE WHEN note.finalized_at IS NULL THEN 'draft' ELSE 'finalized' END,
      'appointmentId',slot.id,'authorId',actor,'fields',note.fields,'templateVersion',note.template_version,
      'revision',note.revision,'savedAt',note.updated_at,'finalizedAt',note.finalized_at,'addenda',(
        SELECT coalesce(jsonb_agg(jsonb_build_object('id',d.id,'authorId',d.author_id,'reason',d.reason,
          'content',d.content,'recordedAt',d.created_at) ORDER BY d.created_at,d.id),'[]'::jsonb)
        FROM public.consultation_note_addenda d WHERE d.appointment_id=slot.id AND d.author_id=actor));
  END IF;
  IF original.appointment_id IS NOT NULL OR p->'confirmed' IS DISTINCT FROM 'true'::jsonb THEN
    RAISE EXCEPTION 'consultation_document_conflict';
  END IF;

  command_id:=(p->>'operationId')::uuid;
  expected:=(p->>'expectedRevision')::integer;
  digest:=p->>'fingerprint';
  IF command_id IS NULL OR expected IS NULL OR expected<0 OR digest IS NULL OR digest !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'consultation_document_conflict';
  END IF;
  digest:=encode(sha256(convert_to(jsonb_build_array(digest,op,a.id,slot.id,expected,
    p->'fields',p->'reason',p->'content')::text,'UTF8')),'hex');
  SELECT * INTO prior FROM public.admission_operations o WHERE o.actor_id=actor AND o.operation_id=command_id;
  IF FOUND THEN
    IF prior.fingerprint IS DISTINCT FROM digest THEN RAISE EXCEPTION 'consultation_document_conflict'; END IF;
    RETURN prior.result;
  END IF;
  IF coalesce(note.revision,0)<>expected THEN RAISE EXCEPTION 'consultation_document_conflict'; END IF;
  stamp:=clock_timestamp();
  IF op='save-session-draft' THEN
    IF note.finalized_at IS NOT NULL OR NOT public.consultation_narrative_valid(p->'fields') IS TRUE THEN
      RAISE EXCEPTION 'consultation_document_conflict';
    END IF;
    IF note.appointment_id IS NULL THEN
      INSERT INTO public.consultation_session_notes(appointment_id,episode_id,patient_id,author_id,fields,created_at,updated_at)
        VALUES(slot.id,a.episode_id,a.patient_id,actor,p->'fields',stamp,stamp) RETURNING * INTO note;
    ELSE
      UPDATE public.consultation_session_notes SET fields=p->'fields',revision=revision+1,updated_at=stamp
        WHERE appointment_id=slot.id RETURNING * INTO note;
    END IF;
  ELSIF op='finalize-session-note' THEN
    IF note.appointment_id IS NULL OR note.finalized_at IS NOT NULL OR note.fields IS DISTINCT FROM p->'fields'
      OR NOT EXISTS (SELECT 1 FROM jsonb_each_text(note.fields) WHERE value ~ '[^[:space:]]') THEN
      RAISE EXCEPTION 'consultation_document_conflict';
    END IF;
    UPDATE public.consultation_session_notes SET finalized_at=stamp,updated_at=stamp,revision=revision+1
      WHERE appointment_id=slot.id RETURNING * INTO note;
  ELSIF op='add-session-addendum' THEN
    IF note.finalized_at IS NULL OR jsonb_typeof(p->'reason') IS DISTINCT FROM 'string'
      OR jsonb_typeof(p->'content') IS DISTINCT FROM 'string'
      OR coalesce(length(p->>'reason'),0) NOT BETWEEN 1 AND 400 OR (p->>'reason') !~ '[^[:space:]]'
      OR coalesce(length(p->>'content'),0) NOT BETWEEN 1 AND 4000 OR (p->>'content') !~ '[^[:space:]]' THEN
      RAISE EXCEPTION 'consultation_document_conflict';
    END IF;
    INSERT INTO public.consultation_note_addenda(appointment_id,author_id,reason,content,created_at)
      VALUES(slot.id,actor,p->>'reason',p->>'content',stamp) RETURNING id INTO addendum_id;
  ELSE
    RAISE EXCEPTION 'admission_missing';
  END IF;

  result:=jsonb_build_object('saved',true,'appointmentId',slot.id,'revision',note.revision,
    'savedAt',stamp,'finalizedAt',note.finalized_at,'addendumId',addendum_id);
  INSERT INTO public.admission_operations(actor_id,operation_id,fingerprint,result)
    VALUES(actor,command_id,digest,result);
  RETURN result;
END $$;

-- Narrow projection. The patient branch never touches either note table.
CREATE FUNCTION public.consultation_documentation_state(slot uuid,actor text) RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT coalesce(
    (SELECT CASE WHEN n.finalized_at IS NULL THEN 'draft' ELSE 'finalized' END
     FROM public.consultation_session_notes n WHERE n.appointment_id=slot AND n.author_id=actor),
    (SELECT 'original' FROM public.consultation_notes o WHERE o.appointment_id=slot AND o.author_id=actor),
    'pending');
$$;

CREATE FUNCTION public.consultation_workspace_summary(episode bigint,actor text,patient_actor boolean,stamp timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog,public AS $$
DECLARE next_slot jsonb; last_slot jsonb; pending_count bigint;
BEGIN
  SELECT public.consultation_appointment_projection(s,patient_actor,true,stamp) INTO next_slot
    FROM public.consultation_appointments s WHERE s.episode_id=episode AND s.status='pending' AND s.starts_at>stamp
    ORDER BY s.starts_at,s.id LIMIT 1;
  SELECT public.consultation_appointment_projection(s,patient_actor,true,stamp) INTO last_slot
    FROM public.consultation_appointments s WHERE s.episode_id=episode AND s.status='completed' AND s.starts_at<=stamp
    ORDER BY s.starts_at DESC,s.id DESC LIMIT 1;
  IF NOT patient_actor THEN
    SELECT count(*) INTO pending_count FROM public.consultation_appointments s
      WHERE s.episode_id=episode AND s.professional_id=actor AND s.status='completed' AND s.starts_at<=stamp
        AND public.consultation_documentation_state(s.id,actor) IN ('pending','draft');
  END IF;
  RETURN jsonb_build_object('nextAppointment',next_slot,'lastSession',last_slot)
    || CASE WHEN patient_actor THEN '{}'::jsonb ELSE jsonb_build_object('documentationPending',pending_count) END;
END $$;

CREATE FUNCTION public.consultation_history_page(episode bigint,actor text,patient_actor boolean,operational boolean,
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
      OR (filter_status IS NOT NULL AND filter_status NOT IN ('pending','completed','cancelled'))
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

CREATE FUNCTION public.consultation_calendar_window(episode bigint,patient_actor boolean,operational boolean,
    stamp timestamptz,p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,public AS $$
DECLARE start_day date:=(p->>'from')::date; end_day date:=(p->>'through')::date;
BEGIN
  IF start_day IS NULL OR end_day IS NULL OR end_day-start_day NOT BETWEEN 0 AND 62 THEN
    RAISE EXCEPTION 'admission_missing';
  END IF;
  RETURN (SELECT coalesce(jsonb_agg(public.consultation_appointment_projection(s,patient_actor,operational,stamp)
     - CASE WHEN patient_actor THEN ARRAY['needsResolution','canComplete'] ELSE ARRAY[]::text[] END ORDER BY s.starts_at,s.id),'[]'::jsonb) FROM public.consultation_appointments s
     WHERE s.episode_id=episode AND s.scheduled_date BETWEEN start_day AND end_day);
END $$;

-- Advance the existing transactional entry point to the workspace. The same
-- account, bilateral, episode and assignment locks protect appointment and
-- documentation commands. The episode lock also protects status transitions.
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
  interview_document jsonb;
  workspace jsonb;
BEGIN
  IF op NOT IN ('status','summary','interview','care-review','sufficiency','consent','withdraw','revoke-admission','activate','book','complete','cancel',
      'session-documentation','save-session-draft','finalize-session-note','add-session-addendum',
      'history-page','calendar-window') THEN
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
      'session-documentation','save-session-draft','finalize-session-note','add-session-addendum') AND actor_is_patient) THEN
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
  IF a.state='revoked' AND NOT actor_is_patient AND op IN ('status','summary','calendar-window') THEN
    stamp:=clock_timestamp();
    IF e.status<>'active' THEN RAISE EXCEPTION 'admission_missing'; END IF;
    SELECT jsonb_agg(jsonb_build_object(
        'id',s.id,'date',s.scheduled_date,'time',to_char(s.scheduled_time,'HH24:MI'),
        'status',s.status,'durationMinutes',s.duration_minutes,'kind',s.kind,'needsResolution',true
      ) ORDER BY s.starts_at,s.id) INTO appointments
      FROM public.consultation_appointments s
      WHERE s.episode_id=e.id AND s.status='pending' AND s.starts_at>stamp
        AND (op<>'calendar-window' OR s.scheduled_date BETWEEN (p->>'from')::date AND (p->>'through')::date);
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
        'status',e.status,'admissionVersion',a.version,
        'appointments',public.consultation_calendar_window(e.id,actor_is_patient,true,stamp,p))
        || CASE WHEN NOT actor_is_patient THEN jsonb_build_object('patientName',patient_label) ELSE '{}'::jsonb END;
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
  ELSIF op IN ('book','complete','cancel') THEN
    IF NOT live AND NOT (op='cancel' AND actor_is_patient) THEN RAISE EXCEPTION 'admission_missing'; END IF;

    command_id:=(p->>'operationId')::uuid;
    IF command_id IS NULL THEN RAISE EXCEPTION 'admission_conflict'; END IF;
    digest:=encode(sha256(convert_to(jsonb_build_array(op,a.id,p->'appointmentId',p->'date',p->'time')::text,'UTF8')),'hex');
    SELECT * INTO prior FROM public.admission_operations o WHERE o.actor_id=actor AND o.operation_id=command_id;
    IF FOUND AND prior.fingerprint IS DISTINCT FROM digest THEN RAISE EXCEPTION 'admission_conflict'; END IF;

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
      PERFORM public.consultation_acquire_schedule();
      SELECT * INTO slot FROM public.consultation_appointments WHERE id=(p->>'appointmentId')::uuid AND episode_id=e.id FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'admission_missing'; END IF;
      stamp:=clock_timestamp();
      IF op='cancel' THEN
        IF slot.status<>'pending' OR slot.starts_at<=stamp THEN RAISE EXCEPTION 'admission_conflict'; END IF;
        UPDATE public.consultation_appointments SET status='cancelled',cancelled_by=actor,cancelled_at=stamp,
          cancellation_reason='requested' WHERE id=slot.id;
      ELSE
        IF slot.status<>'pending' THEN RAISE EXCEPTION 'admission_conflict'; END IF;
        IF slot.starts_at>stamp THEN RAISE EXCEPTION 'consultation_future'; END IF;
        UPDATE public.consultation_appointments SET status='completed',completed_at=stamp,completed_by=actor WHERE id=slot.id;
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
    workspace:=public.consultation_workspace_summary(e.id,actor,actor_is_patient,stamp);
    SELECT * INTO slot FROM public.consultation_appointments
      WHERE episode_id=e.id AND consultation_appointments.kind='first' AND status<>'cancelled';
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
    || CASE WHEN live THEN jsonb_build_object('workspace',workspace) ELSE '{}'::jsonb END
    || CASE WHEN live AND p->'includeActivity'='true'::jsonb THEN jsonb_build_object(
      'episodeStartedAt',e.started_at,'episodeModality',e.modality,
      'upcoming',public.consultation_history_page(e.id,actor,actor_is_patient,true,stamp,'{"view":"upcoming","limit":3}'),
      'recent',public.consultation_history_page(e.id,actor,actor_is_patient,true,stamp,'{"view":"recent","limit":4}'))
      ELSE '{}'::jsonb END
    || CASE WHEN NOT actor_is_patient THEN jsonb_build_object('patientName',patient_label) ELSE '{}'::jsonb END;
END $$;

-- History retained for the patient account does not grant operational access
-- or use the professional history filter. Cancellation is revalidated by 025.
CREATE FUNCTION public.admission_consultation_patient_agenda(actor text,sv integer,expires double precision,p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE subject text; stamp timestamptz; result jsonb; selected public.admission_assignments%ROWTYPE;
BEGIN
  SELECT u.patient_id INTO subject FROM public.users u WHERE u.id=actor
    AND u.role='patient' AND u.is_active AND u.session_version=sv FOR NO KEY UPDATE;
  IF subject IS NULL OR p ? 'documentation' THEN RAISE EXCEPTION 'admission_missing'; END IF;
  stamp:=clock_timestamp();
  IF expires IS NULL OR expires<=extract(epoch FROM stamp) THEN RAISE EXCEPTION 'admission_session'; END IF;
  IF p ? 'id' THEN
    SELECT * INTO selected FROM public.admission_assignments a
      WHERE a.id=(p->>'id')::uuid AND a.account_id=actor AND a.patient_id=subject
        AND EXISTS (SELECT 1 FROM public.consultation_appointments s WHERE
          (s.episode_id,s.patient_id,s.professional_id)=(a.episode_id,a.patient_id,a.psychologist_id));
    IF NOT FOUND THEN RAISE EXCEPTION 'admission_missing'; END IF;
    result:=public.consultation_history_page(selected.episode_id,actor,true,false,stamp,p);
  ELSE
    SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'episodeId',a.episode_id::text,
      'professionalName',a.professional_name,'historicalOnly',true)
      || CASE WHEN p ? 'from' THEN jsonb_build_object('appointments',
        public.consultation_calendar_window(a.episode_id,true,false,stamp,p)) ELSE '{}'::jsonb END ORDER BY a.id),'[]'::jsonb)
    INTO result
    FROM public.admission_assignments a WHERE a.account_id=actor AND a.patient_id=subject
      AND EXISTS (SELECT 1 FROM public.consultation_appointments s WHERE
        (s.episode_id,s.patient_id,s.professional_id)=(a.episode_id,a.patient_id,a.psychologist_id)
        AND (NOT p ? 'from' OR s.scheduled_date BETWEEN (p->>'from')::date AND (p->>'through')::date));
  END IF;
  IF expires<=extract(epoch FROM clock_timestamp()) THEN RAISE EXCEPTION 'admission_session'; END IF;
  RETURN result;
END $$;

-- Collect context and execute a set of authorized episode reads in two passes,
-- to allow the application to attach verification digests without one DB trip
-- per patient. Pre-lock the candidate rows in the same table order as 014.
CREATE FUNCTION public.admission_consultation_batch(actor text,sv integer,expires double precision,op text,items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE refs uuid[]; item jsonb; data jsonb; results jsonb:='[]'::jsonb;
BEGIN
  IF op NOT IN ('context','status','calendar-window') OR jsonb_typeof(items) IS DISTINCT FROM 'array'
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
          data:=(data-ARRAY['consentTerms','consentHash','consentVersion','consentId','criteriaVersion','sufficiencyId','canBook'])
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
  FOREACH relation_name IN ARRAY ARRAY['consultation_session_notes','consultation_note_addenda'] LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC',relation_name);
    EXECUTE format('ALTER TABLE public.%I OWNER TO %I',relation_name,owner_name);
  END LOOP;
  FOREACH signature IN ARRAY ARRAY['admission_current_individual_episode(text,text)','admission_guard_individual_preparation()',
    'consultation_narrative_valid(jsonb)','consultation_protect_session_documentation()',
    'consultation_session_documentation(text,public.admission_assignments,text,jsonb)',
    'consultation_documentation_state(uuid,text)','consultation_workspace_summary(bigint,text,boolean,timestamptz)',
    'consultation_history_page(bigint,text,boolean,boolean,timestamptz,jsonb)',
    'consultation_calendar_window(bigint,boolean,boolean,timestamptz,jsonb)',
    'admission_consultation_patient_agenda(text,integer,double precision,jsonb)',
    'admission_consultation_batch(text,integer,double precision,text,jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC',signature);
    EXECUTE format('ALTER FUNCTION public.%s OWNER TO %I',signature,owner_name);
  END LOOP;
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.admission_consultation_patient_agenda(text,integer,double precision,jsonb) TO %I',login_name);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.admission_consultation_batch(text,integer,double precision,text,jsonb) TO %I',login_name);
END $$;
