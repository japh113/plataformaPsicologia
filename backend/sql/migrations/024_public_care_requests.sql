-- Public requests use the existing preclinical agreement and isolated bilateral owner.
DO $$
DECLARE relation_name text; populated boolean;
BEGIN
  IF current_setting('psicopanel.migration_target',true) IS DISTINCT FROM '024'
      OR current_database() !~ '^psicopanel_episode_[a-z0-9_]+$'
      OR NOT (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) THEN
    RAISE EXCEPTION '024 requires explicit isolated provisioning';
  END IF;
  FOR relation_name IN SELECT tablename FROM pg_tables WHERE schemaname='public'
      AND tablename NOT IN ('psicopanel_schema_migrations','admission_templates','consultation_schedule_guard')
      ORDER BY tablename LOOP
    EXECUTE format('LOCK TABLE public.%I IN ACCESS EXCLUSIVE MODE',relation_name);
    EXECUTE format('SELECT EXISTS(SELECT FROM public.%I)',relation_name) INTO populated;
    IF populated THEN RAISE EXCEPTION '024 requires an empty isolated destination'; END IF;
  END LOOP;
END $$;

CREATE TABLE public.bilateral_care_requests (
  id uuid PRIMARY KEY,
  psychologist_id text NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  account_id text NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  patient_id text NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  purpose text NOT NULL CHECK (purpose='individual_linkage'),
  state text NOT NULL CHECK (state IN ('requested','awaiting_confirmation','completed','declined','cancelled','withdrawn','invalidated','expired')),
  version integer NOT NULL DEFAULT 1 CHECK (version>0),
  created_at timestamptz NOT NULL,
  professional_deadline timestamptz NOT NULL CHECK (professional_deadline=created_at+interval '168 hours'),
  accredited_until timestamptz NOT NULL,
  accepted_at timestamptz CHECK (accepted_at>=created_at AND accepted_at<professional_deadline),
  patient_deadline timestamptz,
  terminal_at timestamptz,
  professional_name text NOT NULL,
  conditions_version text,
  conditions_text text,
  conditions_hash text CHECK (conditions_hash ~ '^[0-9a-f]{64}$'),
  CHECK ((state IN ('requested','awaiting_confirmation'))=(terminal_at IS NULL)),
  CHECK (state<>'completed' OR (terminal_at>=accepted_at AND terminal_at<least(patient_deadline,accredited_until))),
  CHECK (state NOT IN ('awaiting_confirmation','completed','withdrawn') OR accepted_at IS NOT NULL),
  CHECK (state NOT IN ('requested','declined') OR accepted_at IS NULL),
  CHECK (patient_deadline IS NOT DISTINCT FROM least(accepted_at+interval '168 hours',
    CASE WHEN accepted_at IS NOT NULL THEN created_at+interval '336 hours' END)),
  CHECK ((accepted_at IS NOT NULL)=(num_nonnulls(conditions_version,conditions_text,conditions_hash)=3)),
  CHECK (num_nonnulls(conditions_version,conditions_text,conditions_hash) IN (0,3)),
  UNIQUE (id,psychologist_id,account_id,patient_id,purpose)
);
CREATE FUNCTION public.bilateral_preserve_completed_request() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF OLD.state='completed' AND NEW IS DISTINCT FROM OLD THEN
    RAISE EXCEPTION 'Completed public request evidence is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER bilateral_preserve_completed_request BEFORE UPDATE ON public.bilateral_care_requests
  FOR EACH ROW EXECUTE FUNCTION public.bilateral_preserve_completed_request();

CREATE UNIQUE INDEX bilateral_one_live_request_per_patient
  ON public.bilateral_care_requests(patient_id) WHERE terminal_at IS NULL;
CREATE INDEX bilateral_request_sender ON public.bilateral_care_requests(account_id,created_at DESC);
CREATE INDEX bilateral_request_recipient ON public.bilateral_care_requests(psychologist_id,created_at DESC);
CREATE INDEX bilateral_request_pending_deadline ON public.bilateral_care_requests
  (least(coalesce(patient_deadline,professional_deadline),accredited_until)) WHERE terminal_at IS NULL;
CREATE INDEX bilateral_request_pair ON public.bilateral_care_requests
  (psychologist_id,patient_id,purpose,created_at DESC);
CREATE INDEX bilateral_request_terminal ON public.bilateral_care_requests(terminal_at) WHERE terminal_at IS NOT NULL;

CREATE TABLE public.bilateral_request_messages (
  request_id uuid PRIMARY KEY REFERENCES public.bilateral_care_requests(id) ON DELETE CASCADE,
  envelope jsonb NOT NULL CHECK (octet_length(envelope::text)<=2300)
);
CREATE TABLE public.bilateral_request_operations (
  actor_id text NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  operation_id uuid NOT NULL,
  fingerprint text NOT NULL CHECK (fingerprint ~ '^[a-f0-9]{64}$'),
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (actor_id,operation_id)
);
-- One policy per sandbox database, shared by all API and worker processes.
CREATE TABLE public.bilateral_request_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  short_limit integer NOT NULL DEFAULT 5 CHECK (short_limit BETWEEN 1 AND 5),
  daily_limit integer NOT NULL DEFAULT 10 CHECK (daily_limit BETWEEN 1 AND 10),
  same_professional_hours integer NOT NULL DEFAULT 24 CHECK (same_professional_hours BETWEEN 24 AND 168),
  rejection_hours integer NOT NULL DEFAULT 168 CHECK (rejection_hours BETWEEN 168 AND 720),
  inbox_limit integer NOT NULL DEFAULT 50 CHECK (inbox_limit BETWEEN 1 AND 50)
);
INSERT INTO public.bilateral_request_policy DEFAULT VALUES;

CREATE TABLE public.bilateral_request_budget (
  patient_id text NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL
);
CREATE INDEX bilateral_request_budget_window ON public.bilateral_request_budget(patient_id,created_at);
CREATE INDEX bilateral_request_budget_cleanup ON public.bilateral_request_budget(created_at);

ALTER TABLE public.bilateral_agreements
  ALTER COLUMN invitation_id DROP NOT NULL,
  ADD COLUMN request_id uuid UNIQUE,
  ADD CONSTRAINT bilateral_agreement_exact_origin CHECK (num_nonnulls(invitation_id,request_id)=1),
  ADD CONSTRAINT bilateral_agreement_request_origin FOREIGN KEY (request_id,psychologist_id,account_id,patient_id,purpose)
    REFERENCES public.bilateral_care_requests(id,psychologist_id,account_id,patient_id,purpose) ON DELETE RESTRICT;
ALTER TABLE public.bilateral_invitations
  ADD CONSTRAINT bilateral_invitation_participants UNIQUE (id,psychologist_id,account_id,patient_id,purpose);
ALTER TABLE public.bilateral_agreements
  ADD CONSTRAINT bilateral_agreement_invitation_origin FOREIGN KEY (invitation_id,psychologist_id,account_id,patient_id,purpose)
    REFERENCES public.bilateral_invitations(id,psychologist_id,account_id,patient_id,purpose) ON DELETE RESTRICT;
ALTER TABLE public.bilateral_events
  ADD COLUMN request_id uuid REFERENCES public.bilateral_care_requests(id) ON DELETE RESTRICT,
  ADD CONSTRAINT bilateral_event_single_origin CHECK (num_nonnulls(invitation_id,request_id)<=1);

CREATE VIEW public.bilateral_agreement_origins AS
  SELECT id,psychologist_id,account_id,patient_id,purpose,'invitation'::text AS kind,
    professional_name,conditions_version,conditions_text,conditions_hash
  FROM public.bilateral_invitations WHERE state='accepted'
  UNION ALL
  SELECT id,psychologist_id,account_id,patient_id,purpose,'request'::text,
    professional_name,conditions_version,conditions_text,conditions_hash
  FROM public.bilateral_care_requests WHERE state='completed';

CREATE FUNCTION public.bilateral_agreement_origin_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF TG_OP='UPDATE' THEN
    IF ROW(OLD.id,OLD.invitation_id,OLD.request_id,OLD.psychologist_id,OLD.account_id,OLD.patient_id,OLD.purpose,OLD.completed_at)
      IS DISTINCT FROM ROW(NEW.id,NEW.invitation_id,NEW.request_id,NEW.psychologist_id,NEW.account_id,NEW.patient_id,NEW.purpose,NEW.completed_at) THEN
      RAISE EXCEPTION 'Bilateral agreement origin is immutable' USING ERRCODE='23514';
    END IF;
  ELSIF NOT EXISTS (SELECT 1 FROM public.bilateral_agreement_origins o
      WHERE (o.kind,o.id)=(CASE WHEN NEW.request_id IS NOT NULL THEN 'request' ELSE 'invitation' END,
        coalesce(NEW.request_id,NEW.invitation_id))) THEN
    RAISE EXCEPTION 'Bilateral agreement requires a completed origin' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER bilateral_agreement_origin_guard BEFORE INSERT OR UPDATE ON public.bilateral_agreements
  FOR EACH ROW EXECUTE FUNCTION public.bilateral_agreement_origin_guard();

-- First SQL-023 onboarding explicitly provisions the ordinary capability. A
-- pre-existing override wins. Rehabilitation and renewals never provision it.
CREATE FUNCTION public.bilateral_provision_onboarding() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(73013,1);
  INSERT INTO public.bilateral_restrictions(psychologist_id,state,justification)
    VALUES (NEW.user_id,'enabled','Primera incorporación profesional acreditada (SQL 023)')
    ON CONFLICT (psychologist_id) DO NOTHING;
  RETURN NULL;
END $$;
CREATE TRIGGER bilateral_provision_onboarding AFTER UPDATE ON public.psychologist_profiles
  FOR EACH ROW WHEN (OLD.manual_onboarded_at IS NULL AND NEW.manual_onboarded_at IS NOT NULL
    AND NEW.manual_accreditation_required AND NEW.approval_status='active')
  EXECUTE FUNCTION public.bilateral_provision_onboarding();

-- This reader returns only the current accreditation deadline. The caller
-- must enforce approval and any explicit bilateral restriction separately.
CREATE FUNCTION public.bilateral_accreditation_deadline(professional text) RETURNS timestamptz
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT v.valid_until::timestamp AT TIME ZONE 'UTC'
  FROM public.professional_publication_profiles p JOIN public.professional_credential_validity v
    ON (v.owner_user_id,v.credential_version)=(p.owner_user_id,p.approved_credential_version)
  WHERE p.owner_user_id=professional AND public.has_current_manual_accreditation(professional)
$$;

-- For anonymous D3 projection only. The ordinary pool cannot inspect
-- bilateral restrictions, requests, messages or technical capabilities.
CREATE FUNCTION public.bilateral_can_receive_public(professional text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT EXISTS (SELECT 1 FROM public.bilateral_restrictions
    WHERE psychologist_id=professional AND state='enabled')
$$;

CREATE FUNCTION public.bilateral_invitation_status(professional text) RETURNS text
LANGUAGE sql VOLATILE SET search_path=pg_catalog,public AS $$
  SELECT CASE WHEN r.state='enabled' AND pp.manual_accreditation_required
      AND public.bilateral_accreditation_deadline(professional) IS NULL THEN 'disabled' ELSE r.state END
  FROM public.bilateral_restrictions r JOIN public.psychologist_profiles pp ON pp.user_id=r.psychologist_id
  WHERE r.psychologist_id=professional
$$;

CREATE FUNCTION public.bilateral_request_effective_state(
  r public.bilateral_care_requests, stamp timestamptz
) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,public AS $$
  SELECT CASE WHEN r.terminal_at IS NOT NULL THEN r.state
    WHEN coalesce(r.patient_deadline,r.professional_deadline)<=least(stamp,r.accredited_until) THEN 'expired'
    WHEN r.accredited_until<=stamp THEN 'invalidated'
    ELSE r.state END
$$;

CREATE FUNCTION public.bilateral_expire_requests(stamp timestamptz) RETURNS void
LANGUAGE sql SET search_path=pg_catalog,public AS $$
  UPDATE public.bilateral_care_requests r SET state=public.bilateral_request_effective_state(r,stamp),
    version=r.version+1,terminal_at=least(coalesce(r.patient_deadline,r.professional_deadline),r.accredited_until)
  WHERE terminal_at IS NULL AND least(coalesce(r.patient_deadline,r.professional_deadline),r.accredited_until)<=stamp
$$;

CREATE FUNCTION public.bilateral_invalidate_requests() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE subject text; patient text; professional text; paired boolean:=false; stamp timestamptz; validity_owner text; validity_end timestamptz;
BEGIN
  PERFORM pg_advisory_xact_lock(73013,1);
  stamp:=clock_timestamp();
  IF TG_TABLE_NAME='users' THEN
    IF ROW(NEW.email,NEW.patient_id,NEW.role,NEW.is_active,NEW.first_name,NEW.last_name)
       IS NOT DISTINCT FROM ROW(OLD.email,OLD.patient_id,OLD.role,OLD.is_active,OLD.first_name,OLD.last_name) THEN RETURN NULL; END IF;
    IF OLD.role='psychologist' THEN professional:=OLD.id; END IF;
    IF OLD.role='patient' THEN subject:=OLD.id; END IF;
  ELSIF TG_TABLE_NAME='patients' THEN
    IF ROW(NEW.phone,NEW.global_birth_date,NEW.first_name,NEW.last_name)
       IS NOT DISTINCT FROM ROW(OLD.phone,OLD.global_birth_date,OLD.first_name,OLD.last_name) THEN RETURN NULL; END IF;
    patient:=OLD.id;
  ELSIF TG_TABLE_NAME='contact_verification_state' THEN
    IF TG_OP='UPDATE' AND ROW(OLD.user_id,OLD.channel,OLD.contact_digest) IS NOT DISTINCT FROM
      ROW(NEW.user_id,NEW.channel,NEW.contact_digest) THEN RETURN NULL; END IF;
    subject:=OLD.user_id;
  ELSIF TG_TABLE_NAME='psychologist_profiles' THEN
    IF TG_OP='DELETE' OR (OLD.approval_status IS DISTINCT FROM NEW.approval_status
      AND NEW.approval_status NOT IN ('active','suspended')) THEN professional:=OLD.user_id; END IF;
  ELSIF TG_TABLE_NAME='bilateral_restrictions' THEN
    IF TG_OP='UPDATE' AND OLD.psychologist_id IS DISTINCT FROM NEW.psychologist_id THEN
      RAISE EXCEPTION 'Bilateral restriction owner is immutable' USING ERRCODE='23514';
    END IF;
    IF TG_OP='DELETE' THEN professional:=OLD.psychologist_id;
    ELSIF NEW.state='disabled' THEN professional:=NEW.psychologist_id; END IF;
  ELSIF TG_TABLE_NAME='bilateral_blocks' THEN
    subject:=NEW.account_id; professional:=NEW.psychologist_id; paired:=true;
  ELSE
    validity_owner:=CASE WHEN TG_OP='DELETE' THEN OLD.owner_user_id ELSE NEW.owner_user_id END;
    validity_end:=public.bilateral_accreditation_deadline(validity_owner);
    IF validity_end IS NULL THEN professional:=validity_owner;
    ELSE
      UPDATE public.bilateral_care_requests SET accredited_until=validity_end
        WHERE psychologist_id=validity_owner AND terminal_at IS NULL AND accredited_until>validity_end;
    END IF;
  END IF;
  IF subject IS NOT NULL OR patient IS NOT NULL OR professional IS NOT NULL THEN
    UPDATE public.bilateral_care_requests r SET
      state=CASE WHEN least(coalesce(r.patient_deadline,r.professional_deadline),r.accredited_until)<=stamp
        THEN public.bilateral_request_effective_state(r,stamp) ELSE 'invalidated' END,
      version=r.version+1,
      terminal_at=least(stamp,coalesce(r.patient_deadline,r.professional_deadline),r.accredited_until)
    WHERE r.terminal_at IS NULL AND (CASE WHEN paired THEN r.account_id=subject AND r.psychologist_id=professional
      ELSE r.account_id=subject OR r.patient_id=patient OR r.psychologist_id=professional END);
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER bilateral_request_account AFTER UPDATE OF email,patient_id,role,is_active,first_name,last_name ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.bilateral_invalidate_requests();
CREATE TRIGGER bilateral_request_identity AFTER UPDATE OF phone,global_birth_date,first_name,last_name ON public.patients
  FOR EACH ROW EXECUTE FUNCTION public.bilateral_invalidate_requests();
CREATE TRIGGER bilateral_request_verification AFTER UPDATE OR DELETE ON public.contact_verification_state
  FOR EACH ROW EXECUTE FUNCTION public.bilateral_invalidate_requests();
CREATE TRIGGER bilateral_request_approval AFTER UPDATE OF approval_status OR DELETE ON public.psychologist_profiles
  FOR EACH ROW EXECUTE FUNCTION public.bilateral_invalidate_requests();
CREATE TRIGGER bilateral_request_restriction AFTER INSERT OR UPDATE OR DELETE ON public.bilateral_restrictions
  FOR EACH ROW EXECUTE FUNCTION public.bilateral_invalidate_requests();
CREATE TRIGGER bilateral_request_block AFTER INSERT OR UPDATE ON public.bilateral_blocks
  FOR EACH ROW EXECUTE FUNCTION public.bilateral_invalidate_requests();
-- Check the final credential combination. Renewal temporarily replaces claim,
-- validity and approved pointer in the same transaction, in that order.
CREATE CONSTRAINT TRIGGER bilateral_request_accreditation_publication AFTER UPDATE OF approved_credential_version
  ON public.professional_publication_profiles DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (OLD.approved_credential_version IS DISTINCT FROM NEW.approved_credential_version)
  EXECUTE FUNCTION public.bilateral_invalidate_requests();
CREATE CONSTRAINT TRIGGER bilateral_request_accreditation_validity AFTER UPDATE OR DELETE
  ON public.professional_credential_validity DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.bilateral_invalidate_requests();
CREATE CONSTRAINT TRIGGER bilateral_request_accreditation_claim AFTER UPDATE OR DELETE
  ON public.professional_manual_license_claims DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.bilateral_invalidate_requests();

-- Called in a fresh transaction after a renewal commits. A late observation
-- cannot revive requests whose original accreditation window has already ended.
CREATE FUNCTION public.bilateral_observe_accreditation(professional text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE until_at timestamptz; stamp timestamptz;
BEGIN
  PERFORM id FROM public.users WHERE id=professional FOR NO KEY UPDATE;
  PERFORM user_id FROM public.psychologist_profiles WHERE user_id=professional FOR NO KEY UPDATE;
  PERFORM owner_user_id FROM public.professional_publication_profiles WHERE owner_user_id=professional FOR NO KEY UPDATE;
  PERFORM pg_advisory_xact_lock(73013,1);
  until_at:=public.bilateral_accreditation_deadline(professional);
  stamp:=clock_timestamp();
  UPDATE public.bilateral_care_requests SET accredited_until=until_at
    WHERE psychologist_id=professional AND terminal_at IS NULL AND accredited_until>stamp AND accredited_until<until_at
      AND coalesce(patient_deadline,professional_deadline)>stamp;
END $$;

CREATE FUNCTION public.bilateral_request_context(actor text, sv integer, expires double precision, op text, target uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE a record; snapshot_name text; psy text; pac text; person record; stamp timestamptz;
BEGIN
  IF op='create' THEN
    -- This immutable association also resolves private profiles. The command
    -- checks current publication and reception after taking the ordered locks.
    SELECT owner_user_id INTO psy FROM public.professional_publication_profiles WHERE public_id=target;
    pac:=actor;
  ELSIF op NOT IN ('list','summary') THEN
    SELECT psychologist_id,account_id,professional_name INTO psy,pac,snapshot_name FROM public.bilateral_care_requests
      WHERE id=target AND actor IN (account_id,psychologist_id);
  END IF;
  PERFORM id FROM public.users WHERE id=ANY(ARRAY[actor,psy,pac]) ORDER BY id FOR NO KEY UPDATE;
  SELECT id,role,session_version,is_active INTO a FROM public.users WHERE id=actor;
  IF a.id IS NULL OR NOT a.is_active OR a.session_version IS DISTINCT FROM sv THEN RAISE EXCEPTION 'bilateral_session'; END IF;
  IF a.role NOT IN ('patient','psychologist') OR op='create' AND a.role<>'patient' THEN RAISE EXCEPTION 'bilateral_forbidden'; END IF;
  IF a.role='psychologist' AND psy IS NULL THEN psy:=actor; END IF;
  IF a.role='patient' AND pac IS NULL THEN pac:=actor; END IF;
  PERFORM user_id FROM public.psychologist_profiles WHERE user_id=psy FOR NO KEY UPDATE;
  PERFORM owner_user_id FROM public.professional_publication_profiles WHERE owner_user_id=psy FOR NO KEY UPDATE;
  SELECT u.patient_id,u.email,u.role,u.is_active,p.phone,to_char(p.global_birth_date,'YYYY-MM-DD') AS birth_date
    INTO person FROM public.users u JOIN public.patients p ON p.id=u.patient_id WHERE u.id=pac FOR NO KEY UPDATE OF p;
  PERFORM pg_advisory_xact_lock(73013,1);
  stamp:=clock_timestamp();
  IF expires IS NULL OR expires<=extract(epoch FROM stamp) THEN RAISE EXCEPTION 'bilateral_session'; END IF;
  RETURN jsonb_build_object('role',a.role,'professional',psy,'account',pac,'patient',person.patient_id,
    'patientRole',person.role,'active',person.is_active,'email',person.email,'phone',person.phone,'birthDate',person.birth_date,
    'requestProfessionalName',snapshot_name);
END $$;

CREATE FUNCTION public.bilateral_request_command(
  actor text, sv integer, expires double precision, op text, p jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE c jsonb; r public.bilateral_care_requests%ROWTYPE; previous record; terms record;
  policy public.bilateral_request_policy%ROWTYPE;
  target uuid:=(p->>'id')::uuid; operation uuid:=(p->>'operationId')::uuid; existing uuid;
  psy text; pac text; patient text; existing_count integer; approval text; restriction text; role_name text;
  result jsonb; linked jsonb; stamp timestamptz; expiry timestamptz; accreditation timestamptz; eligible boolean;
BEGIN
  IF op NOT IN ('create','list','summary','accept','decline','cancel','withdraw','confirm') THEN RAISE EXCEPTION 'bilateral_forbidden'; END IF;
  c:=public.bilateral_request_context(actor,sv,expires,op,target);
  psy:=c->>'professional'; pac:=c->>'account'; patient:=c->>'patient'; role_name:=c->>'role';
  SELECT approval_status INTO approval FROM public.psychologist_profiles WHERE user_id=psy;
  SELECT state INTO restriction FROM public.bilateral_restrictions WHERE psychologist_id=psy;
  IF role_name='psychologist' AND approval IS DISTINCT FROM 'active' THEN RAISE EXCEPTION 'bilateral_forbidden'; END IF;
  -- This can also observe uninterrupted renewal from a participant transaction.
  IF psy IS NOT NULL THEN PERFORM public.bilateral_observe_accreditation(psy); END IF;
  stamp:=clock_timestamp();
  IF expires<=extract(epoch FROM stamp) THEN RAISE EXCEPTION 'bilateral_session'; END IF;
  PERFORM public.bilateral_expire_requests(stamp);
  IF op='summary' THEN
    SELECT count(*) INTO existing_count FROM public.bilateral_care_requests q
    WHERE q.terminal_at IS NULL AND (
        role_name='patient' AND q.account_id=actor AND q.state='awaiting_confirmation'
        OR role_name='psychologist' AND q.psychologist_id=actor AND q.state='requested')
      AND least(q.accredited_until,coalesce(q.patient_deadline,q.professional_deadline))>clock_timestamp()
      AND public.bilateral_accreditation_deadline(q.psychologist_id) IS NOT NULL
      AND EXISTS (SELECT 1 FROM public.psychologist_profiles pp WHERE pp.user_id=q.psychologist_id AND pp.approval_status='active')
      AND EXISTS (SELECT 1 FROM public.bilateral_restrictions b WHERE b.psychologist_id=q.psychologist_id AND b.state='enabled');
    RETURN jsonb_build_object('count',existing_count);
  END IF;
  IF op='list' THEN
    -- The context holds (73013,1) through COMMIT. Cancellation, cleanup and the
    -- source revocators take that same transaction lock before committing.
    IF role_name='psychologist' THEN linked:=public.bilateral_linked_patients(actor,sv,expires); END IF;
    SELECT coalesce(jsonb_agg(to_jsonb(items) ORDER BY items."createdAt" DESC),'[]'::jsonb) INTO result
    FROM (
      SELECT q.id,q.version,q.state AS status,q.professional_name AS "professionalName",q.created_at AS "createdAt",
        coalesce(q.patient_deadline,q.professional_deadline) AS "expiresAt",g.id AS "agreementId",
        visibility.active AS "actionsAvailable",
        CASE WHEN role_name='psychologist' AND visibility.active THEN
          nullif(btrim(concat_ws(' ',i.first_name,i.last_name)),'')
          WHEN role_name='psychologist' AND g.id IS NOT NULL THEN
            (SELECT l->>'displayName' FROM jsonb_array_elements(linked) l WHERE l->>'agreementId'=g.id::text)
          END AS "patientName",
        CASE WHEN visibility.active OR (role_name='patient' AND permission.live) THEN m.envelope END AS envelope,
        CASE WHEN visibility.active OR (role_name='patient' AND permission.live) THEN coverage.until_at END AS "messageAccreditedUntil",
        CASE WHEN q.state='awaiting_confirmation' AND visibility.active THEN q.conditions_version END AS "conditionsVersion",
        CASE WHEN q.state='awaiting_confirmation' AND visibility.active THEN q.conditions_hash END AS "conditionsHash",
        CASE WHEN q.state='awaiting_confirmation' AND visibility.active THEN q.conditions_text END AS "conditionsText"
      FROM public.bilateral_care_requests q
      JOIN public.users subject ON subject.id=q.account_id AND subject.patient_id=q.patient_id AND subject.is_active AND subject.role='patient'
      JOIN public.patients i ON i.id=q.patient_id
      LEFT JOIN public.bilateral_agreements g ON g.request_id=q.id AND g.state='completed'
      LEFT JOIN public.bilateral_request_messages m ON m.request_id=q.id
      LEFT JOIN public.psychologist_profiles pp ON pp.user_id=q.psychologist_id
      LEFT JOIN public.bilateral_restrictions b ON b.psychologist_id=q.psychologist_id
      CROSS JOIN LATERAL (SELECT CASE WHEN q.terminal_at IS NULL THEN
        public.bilateral_accreditation_deadline(q.psychologist_id) END AS until_at) current_accreditation
      CROSS JOIN LATERAL (SELECT least(q.accredited_until,current_accreditation.until_at) AS until_at) coverage
      CROSS JOIN LATERAL (SELECT coalesce(q.terminal_at IS NULL
        AND current_accreditation.until_at IS NOT NULL
        AND least(coverage.until_at,coalesce(q.patient_deadline,q.professional_deadline))>clock_timestamp()
        AND pp.approval_status IN ('active','suspended') AND b.state IN ('enabled','suspended')
        AND NOT EXISTS (SELECT 1 FROM public.bilateral_blocks b WHERE b.account_id=q.account_id AND b.psychologist_id=q.psychologist_id)
        AND EXISTS (SELECT 1 FROM public.contact_verification_state s WHERE s.user_id=q.account_id AND s.channel='email')
        AND EXISTS (SELECT 1 FROM public.contact_verification_state s WHERE s.user_id=q.account_id AND s.channel='sms'),false) AS live) permission
      CROSS JOIN LATERAL (SELECT permission.live AND pp.approval_status='active' AND b.state='enabled' AS active) visibility
      WHERE (role_name='patient' AND q.account_id=actor OR role_name='psychologist' AND q.psychologist_id=actor)
      ORDER BY (q.terminal_at IS NULL) DESC,q.created_at DESC LIMIT 100
    ) items;
    RETURN result;
  END IF;

  IF operation IS NULL OR p->>'fingerprint' IS NULL THEN RAISE EXCEPTION 'bilateral_forbidden'; END IF;
  IF op<>'create' THEN
    IF target IS NULL OR NOT EXISTS (SELECT 1 FROM public.bilateral_care_requests
      WHERE id=target AND (actor=account_id AND op IN ('cancel','confirm') OR actor=psychologist_id AND op IN ('accept','decline','withdraw'))) THEN
      RAISE EXCEPTION 'bilateral_missing';
    END IF;
  END IF;
  SELECT * INTO previous FROM public.bilateral_request_operations WHERE actor_id=actor AND operation_id=operation;
  IF FOUND THEN
    IF previous.fingerprint<>p->>'fingerprint' THEN RAISE EXCEPTION 'bilateral_conflict'; END IF;
    RETURN previous.result;
  END IF;
  eligible:=coalesce(c->>'patientRole'='patient' AND (c->>'active')::boolean
    AND (c->>'birthDate')::date<=((stamp AT TIME ZONE 'America/Mexico_City')::date-interval '18 years')::date
    AND p->'adult'='true'::jsonb AND p->>'email'=lower(btrim(c->>'email')) AND p->>'phone'=c->>'phone'
    AND EXISTS (SELECT 1 FROM public.contact_verification_state s WHERE s.user_id=pac AND s.channel='email' AND s.contact_digest=p->>'emailDigest')
    AND EXISTS (SELECT 1 FROM public.contact_verification_state s WHERE s.user_id=pac AND s.channel='sms' AND s.contact_digest=p->>'phoneDigest'),false);
  accreditation:=public.bilateral_accreditation_deadline(psy);

  IF op='create' THEN
    -- Durable attempts are charged even when the target/capacity check denies
    -- creation. Idempotent retries return before making a new charge.
    SELECT * INTO STRICT policy FROM public.bilateral_request_policy;
    IF NOT eligible THEN RETURN '{"status":"verification_required"}'::jsonb; END IF;
    IF (SELECT count(*) FROM public.bilateral_request_budget WHERE patient_id=patient AND created_at>stamp-interval '10 minutes')>=policy.short_limit
      OR (SELECT count(*) FROM public.bilateral_request_budget WHERE patient_id=patient AND created_at>stamp-interval '24 hours')>=policy.daily_limit THEN
      RETURN '{"status":"attempt_limit"}'::jsonb;
    END IF;
    INSERT INTO public.bilateral_request_budget VALUES(patient,stamp);
    IF psy IS NULL OR approval IS DISTINCT FROM 'active' OR restriction IS DISTINCT FROM 'enabled' OR accreditation IS NULL
      OR NOT EXISTS (SELECT 1 FROM public.professional_publication_profiles pp WHERE pp.public_id=target AND pp.owner_user_id=psy
          AND pp.is_public AND pp.accepts_new_patients AND pp.modality IS NOT NULL
          AND EXISTS (SELECT 1 FROM jsonb_to_recordset(p->'places') place(city text,state text)
            WHERE (place.city,place.state)=(pp.city,pp.state)))
      OR EXISTS (SELECT 1 FROM public.bilateral_blocks WHERE account_id=pac AND psychologist_id=psy) THEN
      result:='{"status":"unavailable"}';
    ELSE
      SELECT id INTO existing FROM public.bilateral_agreements WHERE psychologist_id=psy AND account_id=pac AND patient_id=patient
         AND purpose='individual_linkage' AND state='completed';
      IF FOUND THEN result:=jsonb_build_object('status','existing_agreement','id',existing);
      ELSE
        SELECT id INTO existing FROM public.bilateral_invitations WHERE psychologist_id=psy AND account_id=pac AND patient_id=patient
          AND purpose='individual_linkage' AND state='pending' AND expires_at>stamp;
        IF FOUND THEN result:=jsonb_build_object('status','existing_invitation','id',existing);
        ELSE
          SELECT id,account_id INTO previous FROM public.bilateral_care_requests WHERE patient_id=patient AND terminal_at IS NULL;
          IF FOUND THEN result:=jsonb_build_object('status','existing_request','id',CASE WHEN previous.account_id=pac THEN previous.id END);
          ELSIF EXISTS (SELECT 1 FROM public.bilateral_care_requests WHERE psychologist_id=psy AND patient_id=patient AND purpose='individual_linkage'
              AND (created_at>stamp-policy.same_professional_hours*interval '1 hour'
                OR state='declined' AND terminal_at>stamp-policy.rejection_hours*interval '1 hour'))
            OR EXISTS (SELECT 1 FROM public.bilateral_invitations WHERE psychologist_id=psy AND account_id=pac AND patient_id=patient
              AND purpose='individual_linkage' AND state='declined' AND terminal_at>stamp-policy.rejection_hours*interval '1 hour')
            OR (SELECT count(*) FROM public.bilateral_care_requests WHERE psychologist_id=psy AND terminal_at IS NULL)>=policy.inbox_limit THEN
            result:='{"status":"unavailable"}';
          ELSE
            INSERT INTO public.bilateral_care_requests(id,psychologist_id,account_id,patient_id,purpose,state,
              created_at,professional_deadline,accredited_until,professional_name)
            SELECT (p->>'requestId')::uuid,psy,pac,patient,'individual_linkage','requested',stamp,
              stamp+interval '168 hours',accreditation,s.professional_name
            FROM public.professional_publication_profiles pp JOIN public.professional_credential_versions s
              ON (s.owner_user_id,s.version)=(pp.owner_user_id,pp.approved_credential_version) WHERE pp.owner_user_id=psy;
            IF jsonb_typeof(p->'envelope')='object' THEN
              INSERT INTO public.bilateral_request_messages VALUES ((p->>'requestId')::uuid,p->'envelope');
            END IF;
            result:=jsonb_build_object('status','requested','id',p->>'requestId');
          END IF;
        END IF;
      END IF;
    END IF;
  ELSE
    SELECT * INTO r FROM public.bilateral_care_requests WHERE id=target FOR UPDATE;
    stamp:=clock_timestamp();
    IF expires<=extract(epoch FROM stamp) THEN RAISE EXCEPTION 'bilateral_session'; END IF;
    IF p->'confirmed' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION 'bilateral_forbidden'; END IF;
    IF public.bilateral_request_effective_state(r,stamp) NOT IN ('requested','awaiting_confirmation')
       OR r.version IS DISTINCT FROM (p->>'expectedVersion')::integer THEN RETURN '{"status":"conflict"}'; END IF;
    IF NOT eligible OR accreditation IS NULL OR accreditation<=stamp
      OR EXISTS (SELECT 1 FROM public.bilateral_blocks WHERE account_id=pac AND psychologist_id=psy)
      OR restriction IS NULL OR restriction='disabled' OR approval IS NULL OR approval NOT IN ('active','suspended') THEN
      UPDATE public.bilateral_care_requests SET state='invalidated',terminal_at=stamp,version=version+1 WHERE id=target;
      result:='{"status":"unavailable"}';
    ELSIF op IN ('accept','confirm') AND (approval<>'active' OR restriction<>'enabled') THEN
      RETURN '{"status":"unavailable"}';
    ELSIF op IN ('accept','confirm') THEN
      SELECT s.professional_name INTO terms FROM public.professional_publication_profiles pp
        JOIN public.professional_credential_versions s ON (s.owner_user_id,s.version)=(pp.owner_user_id,pp.approved_credential_version)
        WHERE pp.owner_user_id=psy;
      IF terms.professional_name IS DISTINCT FROM r.professional_name THEN
        UPDATE public.bilateral_care_requests SET state='invalidated',terminal_at=stamp,version=version+1 WHERE id=target;
        RETURN '{"status":"conditions_changed"}';
      END IF;
      IF p->>'conditionsVersion' IS DISTINCT FROM 'fictional-individual-v2'
        OR p->>'conditionsHash' IS DISTINCT FROM encode(sha256(convert_to(p->>'conditionsText','UTF8')),'hex') THEN
        RETURN '{"status":"conditions_changed"}';
      END IF;
      IF op='accept' AND r.state='requested' THEN
        expiry:=least(stamp+interval '168 hours',r.created_at+interval '336 hours');
        UPDATE public.bilateral_care_requests SET state='awaiting_confirmation',version=version+1,accepted_at=stamp,
          patient_deadline=expiry,conditions_version=p->>'conditionsVersion',conditions_text=p->>'conditionsText',
          conditions_hash=p->>'conditionsHash' WHERE id=target;
        result:=jsonb_build_object('status','awaiting_confirmation','id',target);
      ELSIF op='confirm' AND r.state='awaiting_confirmation' AND r.conditions_version=p->>'conditionsVersion'
        AND r.conditions_hash=p->>'conditionsHash' AND r.conditions_text=p->>'conditionsText' THEN
        IF EXISTS (SELECT 1 FROM public.bilateral_agreements WHERE psychologist_id=psy AND account_id=pac AND patient_id=patient
          AND purpose=r.purpose AND state='completed') THEN RETURN '{"status":"conflict"}'; END IF;
        UPDATE public.bilateral_care_requests SET state='completed',terminal_at=stamp,version=version+1 WHERE id=target;
        INSERT INTO public.bilateral_agreements(id,request_id,psychologist_id,account_id,patient_id,purpose,completed_at)
          VALUES ((p->>'agreementId')::uuid,target,psy,pac,patient,r.purpose,stamp);
        result:=jsonb_build_object('status','completed','id',target,'agreementId',p->>'agreementId');
      ELSE RETURN '{"status":"conflict"}';
      END IF;
    ELSIF op='cancel' OR op='withdraw' AND r.state='awaiting_confirmation'
      OR op='decline' AND r.state='requested' THEN
      UPDATE public.bilateral_care_requests SET
        state=CASE op WHEN 'cancel' THEN 'cancelled' WHEN 'withdraw' THEN 'withdrawn' ELSE 'declined' END,
        terminal_at=stamp,version=version+1 WHERE id=target RETURNING state INTO r.state;
      result:=jsonb_build_object('status',r.state,'id',target);
    ELSE RETURN '{"status":"conflict"}';
    END IF;
  END IF;
  INSERT INTO public.bilateral_request_operations VALUES(actor,operation,p->>'fingerprint',result,stamp);
  RETURN result;
END $$;

CREATE FUNCTION public.bilateral_request_cleanup() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE stamp timestamptz;
BEGIN
  PERFORM pg_advisory_xact_lock(73013,1);
  stamp:=clock_timestamp();
  PERFORM public.bilateral_expire_requests(stamp);
  DELETE FROM public.bilateral_request_messages m USING public.bilateral_care_requests r
    WHERE m.request_id=r.id AND r.terminal_at IS NOT NULL;
  DELETE FROM public.bilateral_request_budget WHERE created_at<=stamp-interval '24 hours';
  DELETE FROM public.bilateral_request_operations WHERE created_at<=stamp-interval '90 days';
  DELETE FROM public.bilateral_care_requests WHERE terminal_at<=stamp-interval '90 days' AND state<>'completed';
END $$;

-- Existing 013 command with shared collision checks and both agreement origins.
CREATE OR REPLACE FUNCTION public.bilateral_command(actor text,sv integer,op text,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE c jsonb; result jsonb; prior record; inv record; agr record; ref record; restriction text;
  stamp timestamptz; proposal uuid; n integer; eligible boolean; receipt uuid; professional_name text;
BEGIN
  IF op IN ('accept','decline','withdraw','resend','block','unblock','unlink','recipient-reference') AND p->'confirmed' IS DISTINCT FROM 'true'::jsonb OR
    op='issue' AND (p->'declared' IS DISTINCT FROM 'true'::jsonb OR p->'proposed' IS DISTINCT FROM 'true'::jsonb) THEN
    RAISE EXCEPTION 'bilateral_forbidden' USING ERRCODE='P0001';
  END IF;
  c:=public.bilateral_context(actor,sv,op,p);
  IF c='{}'::jsonb THEN
    IF op IN ('process','process-resend') THEN
      UPDATE public.bilateral_attempts SET processed_at=clock_timestamp(),contact_envelope=NULL,reference_digest=NULL
        WHERE id=(p->>'id')::uuid;
      UPDATE public.bilateral_resend_jobs SET processed_at=clock_timestamp() WHERE id=(p->>'jobId')::uuid;
    END IF;
    RETURN '{}'::jsonb;
  END IF;
  actor:=c->>'actor';
  PERFORM public.bilateral_expire();
  stamp:=clock_timestamp();
  IF op NOT IN ('process','process-resend','sent','received','agreements','blocks','notices','preflight') THEN
    SELECT * INTO prior FROM public.bilateral_operations WHERE actor_id=actor AND operation_id=(p->>'operationId')::uuid;
    IF FOUND THEN
      IF prior.fingerprint<>p->>'fingerprint' THEN RAISE EXCEPTION 'bilateral_conflict' USING ERRCODE='P0001'; END IF;
      -- Reauthorize above, and return current state from the inbox rather than replaying an obsolete grant.
      IF op IN ('professional-reference','recipient-reference') THEN RETURN prior.result||'{"replayed":true}'::jsonb; END IF;
      IF op='accept' THEN
        SELECT * INTO agr FROM public.bilateral_agreements WHERE invitation_id=(p->>'id')::uuid;
        RETURN jsonb_build_object('agreementId',agr.id,'status',agr.state,'admission','pending','admissionAuthorization','not_granted','treatment','not_activated');
      END IF;
      RETURN prior.result;
    END IF;
  END IF;
  restriction:=public.bilateral_invitation_status(coalesce(c->>'psychologist',actor));
  eligible:=c->>'patientRole'='patient' AND (c->>'active')::boolean AND p->>'email'=lower(btrim(c->>'email'))
    AND p->>'phone'=c->>'phone' AND (p->>'adult')::boolean AND (c->>'birthDate')::date<=((stamp AT TIME ZONE 'America/Mexico_City')::date)
    AND extract(year FROM age((stamp AT TIME ZONE 'America/Mexico_City')::date,(c->>'birthDate')::date))>=18
    AND EXISTS(SELECT 1 FROM public.contact_verification_state WHERE user_id=c->>'account' AND channel='email' AND contact_digest=p->>'emailDigest')
    AND EXISTS(SELECT 1 FROM public.contact_verification_state WHERE user_id=c->>'account' AND channel='sms' AND contact_digest=p->>'phoneDigest');
  IF op='preflight' THEN
    IF p->'referenceAuthenticated' IS DISTINCT FROM 'true'::jsonb OR c->>'psychologist' IS NULL OR restriction IS DISTINCT FROM 'enabled' OR NOT coalesce(eligible,false) OR
      NOT EXISTS(SELECT 1 FROM public.users u JOIN public.psychologist_profiles pp ON pp.user_id=u.id WHERE u.id=c->>'psychologist' AND u.is_active AND u.role='psychologist' AND pp.approval_status='active') THEN
      RAISE EXCEPTION 'bilateral_unavailable' USING ERRCODE='P0001';
    END IF;
    RETURN jsonb_build_object('professionalName',c->>'professionalName','purpose','individual_linkage');
  END IF;
  IF op IN ('professional-reference','recipient-reference') THEN
    IF op='professional-reference' THEN
      IF restriction IS DISTINCT FROM 'enabled' THEN RAISE EXCEPTION 'bilateral_forbidden' USING ERRCODE='P0001'; END IF;
      UPDATE public.bilateral_references SET digest=NULL,binding_digest=NULL WHERE kind='professional' AND psychologist_id=actor;
      INSERT INTO public.bilateral_references(id,kind,psychologist_id,digest,binding_digest,created_at,expires_at)
        VALUES((p->>'referenceId')::uuid,'professional',actor,p->>'digest',p->>'bindingDigest',stamp,stamp+interval '24 hours');
      result:=jsonb_build_object('referenceCreated',true,'expiresAt',stamp+interval '24 hours');
    ELSE
      IF p->'referenceAuthenticated' IS DISTINCT FROM 'true'::jsonb OR restriction IS DISTINCT FROM 'enabled' OR NOT coalesce(eligible,false) OR c->>'psychologist' IS NULL OR
        NOT EXISTS(SELECT 1 FROM public.users u JOIN public.psychologist_profiles pp ON pp.user_id=u.id
          WHERE u.id=c->>'psychologist' AND u.role='psychologist' AND u.is_active AND pp.approval_status='active') THEN
        RAISE EXCEPTION 'bilateral_unavailable' USING ERRCODE='P0001';
      END IF;
      -- Replacing this directed reference is irreversible, even if contacts are subsequently restored.
      UPDATE public.bilateral_references SET digest=NULL,binding_digest=NULL WHERE kind='recipient' AND account_id=actor AND psychologist_id=c->>'psychologist';
      INSERT INTO public.bilateral_references(id,kind,psychologist_id,account_id,patient_id,digest,binding_digest,created_at,expires_at)
        VALUES((p->>'referenceId')::uuid,'recipient',c->>'psychologist',actor,c->>'patient',p->>'digest',p->>'bindingDigest',stamp,stamp+interval '24 hours');
      SELECT btrim(first_name||' '||coalesce(last_name,'')) INTO professional_name FROM public.users WHERE id=c->>'psychologist';
      result:=jsonb_build_object('referenceCreated',true,'professionalName',professional_name,'purpose','individual_linkage','expiresAt',stamp+interval '24 hours');
    END IF;
  ELSIF op='issue' THEN
    IF restriction IS DISTINCT FROM 'enabled' THEN RAISE EXCEPTION 'bilateral_forbidden' USING ERRCODE='P0001'; END IF;
    IF (SELECT count(*) FROM public.bilateral_sender_budget WHERE actor_id=actor AND created_at>stamp-interval '10 minutes')>=5 OR
       (SELECT count(*) FROM public.bilateral_sender_budget WHERE actor_id=actor AND created_at>stamp-interval '24 hours')>=20 THEN
      RAISE EXCEPTION 'bilateral_quota' USING ERRCODE='P0001';
    END IF;
    INSERT INTO public.bilateral_sender_budget(actor_id,created_at) VALUES(actor,stamp);
    INSERT INTO public.bilateral_attempts(id,psychologist_id,operation_id,fingerprint,created_at,expires_at,contact_envelope,reference_digest,proposal)
      VALUES((p->>'receiptId')::uuid,actor,(p->>'operationId')::uuid,p->>'fingerprint',stamp,stamp+interval '336 hours',p->'contactEnvelope',p->>'referenceDigest',p->'proposal');
    result:=jsonb_build_object('receiptId',p->>'receiptId','status','received');
  ELSIF op='resend' THEN
    IF (SELECT count(*) FROM public.bilateral_sender_budget WHERE actor_id=actor AND created_at>stamp-interval '10 minutes')>=5 OR
      (SELECT count(*) FROM public.bilateral_sender_budget WHERE actor_id=actor AND created_at>stamp-interval '24 hours')>=20 THEN
      RAISE EXCEPTION 'bilateral_quota' USING ERRCODE='P0001';
    END IF;
    INSERT INTO public.bilateral_sender_budget(actor_id,created_at) VALUES(actor,stamp);
    INSERT INTO public.bilateral_resend_jobs(id,attempt_id,created_at) VALUES((p->>'operationId')::uuid,(p->>'id')::uuid,stamp);
    result:=jsonb_build_object('status','received');
  ELSIF op='process' THEN
    SELECT * INTO prior FROM public.bilateral_attempts WHERE id=(p->>'id')::uuid FOR UPDATE;
    IF prior.processed_at IS NOT NULL THEN RETURN '{}'::jsonb; END IF;
    UPDATE public.bilateral_attempts SET processed_at=stamp,reference_digest=NULL WHERE id=prior.id;
    SELECT * INTO ref FROM public.bilateral_references WHERE digest=prior.reference_digest AND kind='recipient' AND expires_at>stamp FOR UPDATE;
    -- Re-read the server clock after row locks. The receipt keeps its own deadline;
    -- an actual invitation starts its fourteen days only when processing emits it.
    stamp:=clock_timestamp();
    IF p->'referenceAuthenticated' IS DISTINCT FROM 'true'::jsonb OR ref.id IS NULL OR NOT coalesce(eligible,false) OR restriction IS DISTINCT FROM 'enabled' OR prior.expires_at<=stamp OR ref.expires_at<=stamp OR
      ref.psychologist_id<>actor OR ref.patient_id IS DISTINCT FROM c->>'patient' OR
      EXISTS(SELECT 1 FROM public.bilateral_blocks WHERE account_id=ref.account_id AND psychologist_id=actor) OR
      EXISTS(SELECT 1 FROM public.bilateral_invitations WHERE psychologist_id=actor AND account_id=ref.account_id AND
        (state='pending' OR issued_at>stamp-interval '24 hours' OR state='declined' AND terminal_at>stamp-interval '7 days')) OR
      EXISTS(SELECT 1 FROM public.bilateral_care_requests q WHERE q.psychologist_id=actor AND q.account_id=ref.account_id
        AND q.patient_id=ref.patient_id AND q.purpose=ref.purpose AND
        (public.bilateral_request_effective_state(q,stamp) IN ('requested','awaiting_confirmation')
          OR q.state='declined' AND q.terminal_at>stamp-(SELECT rejection_hours FROM public.bilateral_request_policy)*interval '1 hour')) OR
      EXISTS(SELECT 1 FROM public.bilateral_agreements WHERE psychologist_id=actor AND account_id=ref.account_id AND state='completed') OR
      (SELECT count(*) FROM public.bilateral_invitations WHERE psychologist_id=actor AND state='pending')>=50 OR
      (SELECT count(*) FROM public.bilateral_delivery_budget WHERE account_id=ref.account_id AND created_at>stamp-interval '24 hours')>=3 OR
      (SELECT count(*) FROM public.bilateral_delivery_budget WHERE account_id=ref.account_id AND created_at>stamp-interval '168 hours')>=10 THEN
      UPDATE public.bilateral_attempts SET contact_envelope=NULL WHERE id=prior.id;
      RETURN '{}'::jsonb;
    END IF;
    UPDATE public.bilateral_references SET digest=NULL,binding_digest=NULL,consumed_at=stamp WHERE id=ref.id;
    SELECT btrim(first_name||' '||coalesce(last_name,'')) INTO professional_name FROM public.users WHERE id=actor;
    INSERT INTO public.bilateral_invitations(id,psychologist_id,account_id,patient_id,reference_id,purpose,state,issued_at,expires_at,
      professional_name,conditions_version,conditions_text,conditions_hash,declaration_version,declaration_text)
      VALUES(prior.id,actor,ref.account_id,ref.patient_id,ref.id,'individual_linkage','pending',stamp,stamp+interval '336 hours',
        professional_name,prior.proposal->>'conditionsVersion',prior.proposal->>'conditionsText',prior.proposal->>'conditionsHash',prior.proposal->>'declarationVersion',prior.proposal->>'declarationText');
    INSERT INTO public.bilateral_delivery_budget(account_id,psychologist_id,created_at) VALUES(ref.account_id,actor,stamp);
    INSERT INTO public.bilateral_events(invitation_id,actor_id,action,created_at) VALUES(prior.id,actor,'issued',stamp);
    -- Atomic local simulator, no external I/O or navigation token. Never exposes delivery status to sender.
    INSERT INTO public.bilateral_notices(account_id,invitation_id,created_at) VALUES(ref.account_id,prior.id,stamp);
    RETURN '{}'::jsonb;
  ELSIF op IN ('sent','received','agreements','blocks','notices') THEN
    IF op='sent' THEN
      SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'version',1,'status',
        CASE WHEN a.withdrawn_at IS NOT NULL THEN 'withdrawn' WHEN i.state IN ('accepted','declined','withdrawn') THEN i.state WHEN a.expires_at<=stamp THEN 'expired' ELSE 'received' END,
        'createdAt',a.created_at,'expiresAt',a.expires_at) ORDER BY a.created_at DESC),'[]'::jsonb) INTO result
        FROM public.bilateral_attempts a LEFT JOIN public.bilateral_invitations i ON i.id=a.id WHERE a.psychologist_id=actor;
    ELSIF op='received' THEN
      SELECT coalesce(jsonb_agg(jsonb_build_object('id',i.id,'version',i.version,'status',i.state,'professionalName',i.professional_name,
        'purpose',i.purpose,'conditionsVersion',i.conditions_version,'conditionsText',i.conditions_text,'conditionsHash',i.conditions_hash,
        'expiresAt',i.expires_at,'acceptanceAvailable',i.state='pending' AND public.bilateral_invitation_status(u.id)='enabled' AND u.is_active AND pp.approval_status='active') ORDER BY i.issued_at DESC),'[]'::jsonb) INTO result
        FROM public.bilateral_invitations i JOIN public.users u ON u.id=i.psychologist_id
        JOIN public.psychologist_profiles pp ON pp.user_id=u.id
        WHERE i.account_id=actor;
    ELSIF op='agreements' THEN
      SELECT coalesce(jsonb_agg(jsonb_build_object('id',g.id,'version',g.version,'status',g.state,'completedAt',g.completed_at,'unlinkedAt',g.unlinked_at,
        'professionalName',i.professional_name,'purpose',g.purpose,'conditionsText',i.conditions_text,'conditionsVersion',i.conditions_version,
        'admission','pending','admissionAuthorization','not_granted','treatment','not_activated')
        || CASE WHEN g.request_id IS NOT NULL THEN '{"origin":"public_request"}'::jsonb ELSE '{}'::jsonb END ORDER BY g.completed_at DESC),'[]'::jsonb) INTO result
        FROM public.bilateral_agreements g JOIN public.bilateral_agreement_origins i
          ON (i.kind,i.id)=(CASE WHEN g.request_id IS NULL THEN 'invitation' ELSE 'request' END,coalesce(g.invitation_id,g.request_id))
        WHERE actor IN (g.account_id,g.psychologist_id);
    ELSIF op='blocks' THEN
      SELECT coalesce(jsonb_agg(jsonb_build_object('id',b.id,
        'professionalName',btrim(u.first_name||' '||coalesce(u.last_name,'')))),'[]'::jsonb) INTO result
        FROM public.bilateral_blocks b JOIN public.users u ON u.id=b.psychologist_id WHERE b.account_id=actor;
    ELSE
      SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'message','Hay una acción disponible en tu cuenta','createdAt',created_at)),'[]'::jsonb)
        INTO result FROM public.bilateral_notices WHERE account_id=actor;
    END IF;
    RETURN result;
  ELSIF op='unblock' THEN
    DELETE FROM public.bilateral_blocks WHERE id=(p->>'id')::uuid AND account_id=actor;
    result:=jsonb_build_object('blocked',false);
  ELSIF op='unlink' THEN
    SELECT * INTO agr FROM public.bilateral_agreements WHERE id=(p->>'id')::uuid FOR UPDATE;
    IF agr.id IS NULL THEN RAISE EXCEPTION 'bilateral_missing' USING ERRCODE='P0001'; END IF;
    IF agr.state='completed' THEN
      IF agr.version<>(p->>'expectedVersion')::integer THEN RAISE EXCEPTION 'bilateral_conflict' USING ERRCODE='P0001'; END IF;
      UPDATE public.bilateral_agreements SET state='unlinked',version=version+1,unlinked_at=stamp WHERE id=agr.id;
      INSERT INTO public.bilateral_events(invitation_id,request_id,actor_id,action,created_at)
        VALUES(agr.invitation_id,agr.request_id,actor,'unlinked',stamp);
      IF agr.invitation_id IS NOT NULL THEN
        INSERT INTO public.bilateral_notices(account_id,invitation_id,created_at)
          VALUES(CASE WHEN actor=agr.account_id THEN agr.psychologist_id ELSE agr.account_id END,agr.invitation_id,stamp);
      END IF;
    END IF;
    result:=jsonb_build_object('id',agr.id,'status','unlinked','admissionAuthorization','not_granted','treatment','not_activated');
  ELSE
    SELECT * INTO inv FROM public.bilateral_invitations WHERE id=(p->>'id')::uuid FOR UPDATE;
    stamp:=clock_timestamp();
    IF op='process-resend' THEN
      UPDATE public.bilateral_resend_jobs SET processed_at=stamp WHERE id=(p->>'jobId')::uuid AND processed_at IS NULL;
      IF NOT FOUND OR inv.id IS NULL THEN RETURN '{}'::jsonb; END IF;
    END IF;
    IF inv.id IS NULL THEN
      -- A suppressed sender receipt still permits neutral withdrawal/resend.
      IF op IN ('withdraw','resend') AND EXISTS(SELECT 1 FROM public.bilateral_attempts WHERE id=(p->>'id')::uuid AND psychologist_id=actor) THEN
        IF op='withdraw' THEN UPDATE public.bilateral_attempts SET processed_at=stamp,withdrawn_at=stamp,contact_envelope=NULL,reference_digest=NULL WHERE id=(p->>'id')::uuid; END IF;
        result:=jsonb_build_object('status',CASE op WHEN 'withdraw' THEN 'withdrawn' ELSE 'received' END);
      ELSE RAISE EXCEPTION 'bilateral_missing' USING ERRCODE='P0001'; END IF;
    ELSIF op='withdraw' THEN
      IF inv.state IN ('accepted','declined') THEN RAISE EXCEPTION 'bilateral_conflict' USING ERRCODE='P0001'; END IF;
      IF inv.state='pending' THEN
        UPDATE public.bilateral_invitations SET state='withdrawn',version=version+1,terminal_at=stamp WHERE id=inv.id;
        INSERT INTO public.bilateral_events(invitation_id,actor_id,action,created_at) VALUES(inv.id,actor,'withdrawn',stamp);
      END IF;
      UPDATE public.bilateral_attempts SET withdrawn_at=stamp,processed_at=stamp,contact_envelope=NULL,reference_digest=NULL WHERE id=inv.id;
      result:=jsonb_build_object('status','withdrawn');
    ELSIF op IN ('block','unblock') THEN
      IF op='block' THEN
        INSERT INTO public.bilateral_blocks(id,account_id,psychologist_id,blocked_at) VALUES((p->>'operationId')::uuid,actor,inv.psychologist_id,stamp) ON CONFLICT DO NOTHING;
        UPDATE public.bilateral_references SET digest=NULL,binding_digest=NULL WHERE account_id=actor AND psychologist_id=inv.psychologist_id;
        WITH changed AS (UPDATE public.bilateral_invitations SET state='invalidated',version=version+1,terminal_at=stamp
          WHERE account_id=actor AND psychologist_id=inv.psychologist_id AND state='pending' RETURNING id)
          INSERT INTO public.bilateral_events(invitation_id,actor_id,action,created_at) SELECT id,actor,'invalidated',stamp FROM changed;
      ELSE DELETE FROM public.bilateral_blocks WHERE account_id=actor AND psychologist_id=inv.psychologist_id; END IF;
      INSERT INTO public.bilateral_events(invitation_id,actor_id,action,created_at) VALUES(inv.id,actor,CASE op WHEN 'block' THEN 'blocked' ELSE 'unblocked' END,stamp);
      result:=jsonb_build_object('blocked',op='block');
    ELSIF op='process-resend' THEN
      -- A neutral receipt in every case, including expired, blocked or recipient-limited.
      IF restriction='enabled' AND coalesce(eligible,false) AND inv.state='pending' AND inv.resends<3 AND
        NOT EXISTS(SELECT 1 FROM public.bilateral_blocks WHERE account_id=inv.account_id AND psychologist_id=actor) AND
        (SELECT count(*) FROM public.bilateral_delivery_budget WHERE account_id=inv.account_id AND created_at>stamp-interval '24 hours')<3 AND
        (SELECT count(*) FROM public.bilateral_delivery_budget WHERE account_id=inv.account_id AND created_at>stamp-interval '168 hours')<10 THEN
        UPDATE public.bilateral_invitations SET resends=resends+1 WHERE id=inv.id;
        INSERT INTO public.bilateral_delivery_budget(account_id,psychologist_id,created_at) VALUES(inv.account_id,actor,stamp);
        INSERT INTO public.bilateral_notices(account_id,invitation_id,created_at) VALUES(inv.account_id,inv.id,stamp);
        INSERT INTO public.bilateral_events(invitation_id,actor_id,action,created_at) VALUES(inv.id,actor,'resent',stamp);
      END IF;
      RETURN '{}'::jsonb;
    ELSE
      IF inv.state='accepted' AND op='accept' THEN
        SELECT * INTO agr FROM public.bilateral_agreements WHERE invitation_id=inv.id;
        result:=jsonb_build_object('agreementId',agr.id,'status',agr.state,'admission','pending','admissionAuthorization','not_granted','treatment','not_activated');
      ELSE
        IF inv.state<>'pending' OR inv.version<>(p->>'expectedVersion')::integer OR stamp>=inv.expires_at THEN
          RAISE EXCEPTION 'bilateral_conflict' USING ERRCODE='P0001';
        END IF;
        IF op='accept' THEN
          IF restriction IS DISTINCT FROM 'enabled' OR NOT coalesce(eligible,false) OR
             inv.patient_id IS DISTINCT FROM c->>'patient' OR
             NOT EXISTS(SELECT 1 FROM public.users u JOIN public.psychologist_profiles pp ON pp.user_id=u.id WHERE u.id=inv.psychologist_id AND u.is_active AND u.role='psychologist' AND pp.approval_status='active') OR
             EXISTS(SELECT 1 FROM public.bilateral_blocks WHERE account_id=actor AND psychologist_id=inv.psychologist_id) OR
             EXISTS(SELECT 1 FROM public.bilateral_care_requests q WHERE q.psychologist_id=inv.psychologist_id
               AND q.account_id=inv.account_id AND q.patient_id=inv.patient_id AND q.purpose=inv.purpose
               AND public.bilateral_request_effective_state(q,clock_timestamp()) IN ('requested','awaiting_confirmation')) OR
             inv.conditions_version<>p->>'conditionsVersion' OR inv.conditions_hash<>p->>'conditionsHash' THEN
            RAISE EXCEPTION 'bilateral_conflict' USING ERRCODE='P0001';
          END IF;
          UPDATE public.bilateral_invitations SET state='accepted',version=version+1,terminal_at=stamp WHERE id=inv.id;
          INSERT INTO public.bilateral_agreements(id,invitation_id,psychologist_id,account_id,patient_id,purpose,completed_at)
            VALUES((p->>'agreementId')::uuid,inv.id,inv.psychologist_id,inv.account_id,inv.patient_id,inv.purpose,stamp);
          result:=jsonb_build_object('agreementId',p->>'agreementId','status','completed','admission','pending','admissionAuthorization','not_granted','treatment','not_activated');
        ELSIF op IN ('decline','withdraw') THEN
          UPDATE public.bilateral_invitations SET state=CASE op WHEN 'decline' THEN 'declined' ELSE 'withdrawn' END,version=version+1,terminal_at=stamp WHERE id=inv.id;
          result:=jsonb_build_object('status',CASE op WHEN 'decline' THEN 'declined' ELSE 'withdrawn' END);
        ELSE RAISE EXCEPTION 'bilateral_forbidden' USING ERRCODE='P0001'; END IF;
        INSERT INTO public.bilateral_events(invitation_id,actor_id,action,created_at)
          VALUES(inv.id,actor,CASE op WHEN 'accept' THEN 'accepted' WHEN 'decline' THEN 'declined' ELSE 'withdrawn' END,stamp);
      END IF;
    END IF;
  END IF;
  PERFORM public.bilateral_expire();
  INSERT INTO public.bilateral_operations(actor_id,operation_id,fingerprint,result,created_at)
    VALUES(actor,(p->>'operationId')::uuid,p->>'fingerprint',result,stamp);
  RETURN result;
END $$;

-- One snapshot for session, authorization and output. Keep identity out of
-- the historical agreement list, invitation receipts and ordinary pools.
CREATE OR REPLACE FUNCTION public.bilateral_linked_patients(actor text, sv integer, expires double precision)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE linked jsonb;
BEGIN
  SELECT CASE WHEN r.state='enabled' THEN coalesce((
    SELECT jsonb_agg(jsonb_build_object('agreementId',g.id,'displayName',names.display_name)
      ORDER BY names.display_name,g.id)
    FROM public.bilateral_agreements g
    JOIN public.bilateral_agreement_origins i
      ON (i.kind,i.id)=(CASE WHEN g.request_id IS NULL THEN 'invitation' ELSE 'request' END,coalesce(g.invitation_id,g.request_id))
      AND (i.psychologist_id,i.account_id,i.patient_id,i.purpose)=(g.psychologist_id,g.account_id,g.patient_id,g.purpose)
      -- This exact version includes permission to show the patient's name.
      AND i.conditions_version='fictional-individual-v2'
    JOIN public.users subject ON subject.id=g.account_id AND subject.patient_id=g.patient_id
      AND subject.role='patient' AND subject.is_active
    JOIN public.patients p ON p.id=g.patient_id
    CROSS JOIN LATERAL (SELECT nullif(btrim(concat_ws(' ',p.first_name,p.last_name)),'') AS display_name) names
    WHERE g.psychologist_id=actor AND g.state='completed' AND g.purpose='individual_linkage'
      AND names.display_name IS NOT NULL
      AND p.global_birth_date<=((statement_timestamp() AT TIME ZONE 'America/Mexico_City')::date - interval '18 years')::date
      -- Identity/contact writers revoke these rows when the current contact changes.
      AND EXISTS (SELECT 1 FROM public.contact_verification_state s WHERE s.user_id=subject.id AND s.channel='email')
      AND EXISTS (SELECT 1 FROM public.contact_verification_state s WHERE s.user_id=subject.id AND s.channel='sms')
  ),'[]'::jsonb) ELSE '[]'::jsonb END INTO linked
  FROM public.users professional
  JOIN public.psychologist_profiles pp ON pp.user_id=professional.id AND pp.approval_status='active'
  LEFT JOIN public.bilateral_restrictions r ON r.psychologist_id=professional.id
  WHERE professional.id=actor AND professional.role='psychologist' AND professional.is_active
    AND professional.session_version=sv;

  IF expires IS NULL OR expires<=extract(epoch FROM clock_timestamp()) THEN
    RAISE EXCEPTION 'bilateral_session' USING ERRCODE='P0001';
  END IF;
  IF linked IS NULL THEN RAISE EXCEPTION 'bilateral_forbidden' USING ERRCODE='P0001'; END IF;
  RETURN linked;
END $$;

CREATE OR REPLACE FUNCTION public.bilateral_care_context(actor text, sv integer, expires double precision)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE actor_role text; linked jsonb; matches jsonb;
BEGIN
  IF sv IS NULL OR expires IS NULL OR expires<=extract(epoch FROM clock_timestamp()) THEN
    RAISE EXCEPTION 'bilateral_session' USING ERRCODE='P0001';
  END IF;
  actor_role := public.bilateral_context(actor,sv,'agreements','{}'::jsonb)->>'role';
  IF actor_role='psychologist' THEN
    linked := public.bilateral_linked_patients(actor,sv,expires);
    SELECT coalesce(jsonb_agg(jsonb_build_object('agreementId',g.id,'invitationId',g.invitation_id,'requestId',g.request_id)),'[]'::jsonb)
      INTO matches FROM public.bilateral_agreements g
      JOIN jsonb_array_elements(linked) l ON l->>'agreementId'=g.id::text
      WHERE g.psychologist_id=actor;
  ELSIF actor_role='patient' THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('agreementId',g.id,'invitationId',g.invitation_id,'requestId',g.request_id)),'[]'::jsonb)
      INTO matches FROM public.bilateral_agreements g JOIN public.bilateral_agreement_origins i
        ON (i.kind,i.id)=(CASE WHEN g.request_id IS NULL THEN 'invitation' ELSE 'request' END,coalesce(g.invitation_id,g.request_id))
      WHERE g.account_id=actor AND i.account_id=actor;
  ELSE
    RAISE EXCEPTION 'bilateral_forbidden' USING ERRCODE='P0001';
  END IF;
  IF expires<=extract(epoch FROM clock_timestamp()) THEN
    RAISE EXCEPTION 'bilateral_session' USING ERRCODE='P0001';
  END IF;
  RETURN jsonb_build_object('agreements',matches);
END $$;

-- Technical LOGIN gets only the routines listed by the migration runner.
-- In particular neither it nor the ordinary API role can SELECT ciphertext.
DO $$
DECLARE owner_name text; ordinary_role text; object record;
BEGIN
  SELECT proowner::regrole::text INTO STRICT owner_name FROM pg_proc
    WHERE oid='public.bilateral_command(text,integer,text,jsonb)'::regprocedure;
  ordinary_role:=current_setting('psicopanel.consultation_legacy_client',true);
  IF ordinary_role IS NULL OR ordinary_role='' THEN RAISE EXCEPTION '024 requires the isolated ordinary API role'; END IF;
  FOR object IN SELECT c.relname,c.relkind FROM pg_class c
    WHERE c.relnamespace='public'::regnamespace AND c.relname IN (
      'bilateral_care_requests','bilateral_request_messages','bilateral_request_operations','bilateral_request_budget','bilateral_request_policy',
      'bilateral_agreement_origins'
    ) LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC',object.relname);
    EXECUTE format('ALTER %s public.%I OWNER TO %I',CASE object.relkind WHEN 'v' THEN 'VIEW' ELSE 'TABLE' END,
      object.relname,owner_name);
  END LOOP;
  FOR object IN SELECT p.oid::regprocedure AS name FROM pg_proc p
    WHERE p.pronamespace='public'::regnamespace AND p.proname IN (
      'bilateral_agreement_origin_guard','bilateral_preserve_completed_request','bilateral_provision_onboarding','bilateral_accreditation_deadline',
      'bilateral_can_receive_public','bilateral_invitation_status','bilateral_request_effective_state','bilateral_expire_requests',
      'bilateral_invalidate_requests','bilateral_observe_accreditation','bilateral_request_context','bilateral_request_command',
      'bilateral_request_cleanup'
    ) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',object.name);
    EXECUTE format('ALTER FUNCTION %s OWNER TO %I',object.name,owner_name);
  END LOOP;
  EXECUTE format('GRANT SELECT (user_id,manual_accreditation_required) ON public.psychologist_profiles TO %I',owner_name);
  EXECUTE format('GRANT SELECT (owner_user_id,public_id,is_public,accepts_new_patients,modality,city,state,approved_credential_version),
    UPDATE (owner_user_id) ON public.professional_publication_profiles TO %I',owner_name);
  EXECUTE format('GRANT SELECT (owner_user_id,version,professional_name,educational_institution,license_number)
    ON public.professional_credential_versions TO %I',owner_name);
  EXECUTE format('GRANT SELECT (owner_user_id,credential_version,valid_from,valid_until,status,evidence_reference)
    ON public.professional_credential_validity TO %I',owner_name);
  EXECUTE format('GRANT SELECT (owner_user_id,credential_version,id,outcome,checked_on)
    ON public.professional_manual_reviews TO %I',owner_name);
  EXECUTE format('GRANT SELECT (owner_user_id,credential_version,license_key)
    ON public.professional_manual_license_claims TO %I',owner_name);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.has_current_manual_accreditation(text) TO %I',owner_name);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.bilateral_can_receive_public(text) TO %I',ordinary_role);
END $$;
