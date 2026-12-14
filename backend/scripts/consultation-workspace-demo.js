import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { fingerprint } from '../src/modules/admission/admission.policy.js';

export async function seedConsultationWorkspace(client, { professional, patient, episodeId, assignmentId, longHistory, agenda, todayHour, futureOffset = 5, firstUnscheduled = false }) {
  const restricted = new pg.Client({ connectionString: process.env.ADMISSION_DATABASE_URL });
  await restricted.connect();
  try {
    const { rows } = await client.query(
      'SELECT channel,contact_digest FROM contact_verification_state WHERE user_id=$1', [patient]);
    const digests = Object.fromEntries(rows.map(row => [row.channel, row.contact_digest]));
    const run = async (actor, operation, input = {}) => {
      const request = {
        id: assignmentId, emailDigest: digests.email, phoneDigest: digests.sms,
        sessionExpiresAt: Date.now() / 1000 + 60, confirmed: true, operationId: randomUUID(), ...input,
      };
      request.fingerprint = fingerprint({ operation, input, assignmentId }, process.env.ADMISSION_SECRET);
      return (await restricted.query('SELECT public.admission_consultation($1,0,$2,$3::jsonb) AS data',
        [actor, operation, request])).rows[0].data;
    };
    const preview = await run(professional, 'status');
    await run(professional, 'sufficiency', {
      assignmentVersion: preview.admissionVersion, documentVersion: preview.documentVersion, criteriaVersion: preview.criteriaVersion,
    });
    const terms = await run(patient, 'status');
    await run(patient, 'consent', { sufficiencyId: terms.sufficiencyId, consentVersion: terms.consentVersion, consentHash: terms.consentHash });
    await run(professional, 'activate', { consentId: (await run(patient, 'status')).consentId });

    if (firstUnscheduled) return;

    const { rows: [{ day, next, later }] } = await client.query(`SELECT d::text AS day,
      (d+$1::integer)::text AS next, (d+12)::text AS later FROM (SELECT
        (clock_timestamp() AT TIME ZONE 'America/Los_Angeles')::date AS d) clock`, [futureOffset]);
    const first = (await client.query('SELECT ($1::date-$2::integer)::text AS d',[day,longHistory ? 1 : 90])).rows[0].d;
    const { rows: [{ owner }] } = await client.query(`SELECT
      proowner::regrole::text AS owner FROM pg_proc WHERE oid='public.admission_consultation(text,integer,text,jsonb)'::regprocedure`);
    let slot;
    if (agenda) {
      // The new booking contract requires a future start. Create past fictional
      // data only as the isolated migration owner before the demo API starts.
      const hour = longHistory ? '10:00' : '15:00';
      await client.query('BEGIN');
      try {
        await client.query("SELECT set_config('role',$1,true)", [owner]);
        const { rows: [{ id }] } = await client.query(`INSERT INTO public.consultation_appointments
          (episode_id,patient_id,professional_id,scheduled_date,scheduled_time,kind,schedule_timezone,starts_at)
          VALUES ($1,$2,$3,$4,$5,'first','America/Los_Angeles',public.consultation_schedule_instant($4,$5)) RETURNING id`,
        [episodeId, patient, professional, first, hour]);
        slot = { appointmentId: id };
        if (longHistory) {
          await client.query(`INSERT INTO public.consultation_appointments
            (episode_id,patient_id,professional_id,scheduled_date,scheduled_time,kind,schedule_timezone,starts_at)
            VALUES ($1,$2,$3,$4::date-2,'10:00','follow_up','America/Los_Angeles',
              public.consultation_schedule_instant($4::date-2,time '10:00'))`, [episodeId,patient,professional,day]);
        }
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    } else {
      slot = await run(professional, 'book', { date: first, time: longHistory ? '10:00' : '15:00' });
    }
    await run(professional, 'complete', { appointmentId: slot.appointmentId });
    if (agenda && todayHour) {
      let todaySlot;
      await client.query('BEGIN');
      try {
        await client.query("SELECT set_config('role',$1,true)", [owner]);
        const inserted = await client.query(`INSERT INTO public.consultation_appointments
          (episode_id,patient_id,professional_id,scheduled_date,scheduled_time,kind,schedule_timezone,starts_at)
          VALUES ($1,$2,$3,$4,$5,'follow_up','America/Los_Angeles',public.consultation_schedule_instant($4,$5))
          RETURNING id,starts_at+interval '60 minutes'<=clock_timestamp() AS ended`,
        [episodeId, patient, professional, day, todayHour]);
        todaySlot = inserted.rows[0];
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
      if (todaySlot.ended) await run(professional, 'complete', { appointmentId: todaySlot.id });
    }
    if (!longHistory) {
      if (agenda) await run(professional, 'book', { date: next, time: '15:00' });
      return;
    }

    let sessions;
    await client.query('BEGIN');
    try {
      await client.query("SELECT set_config('role',$1,true)", [owner]);
      const { rows: appointments } = await client.query(`INSERT INTO public.consultation_appointments
        (episode_id,patient_id,professional_id,scheduled_date,scheduled_time,kind,schedule_timezone,starts_at)
        SELECT $1,$2,$3,$4::date-n,time '10:00','follow_up','America/Los_Angeles',
          public.consultation_schedule_instant($4::date-n,time '10:00')
        FROM generate_series(3,112) n RETURNING id,scheduled_date::text`, [episodeId, patient, professional, day]);
      sessions = appointments.sort((a,b) => b.scheduled_date.localeCompare(a.scheduled_date));
      await client.query(`UPDATE public.consultation_appointments SET status='completed',completed_by=professional_id,completed_at=clock_timestamp()
        WHERE episode_id=$1 AND id=ANY($2::uuid[])`, [episodeId, sessions.map(session => session.id)]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
    await run(professional, 'book', { date: next, time: '11:00' });
    await run(professional, 'book', { date: later, time: '11:00' });
    const fields = { evolution: 'Escenario ficticio de continuidad.', interventions: 'Actividad narrativa de demostración.',
      observations: '', plan: 'Revisar la actividad en otra sesión ficticia.' };
    await run(professional, 'save-session-draft', { appointmentId: sessions[0].id, expectedRevision: 0, fields });
    await run(professional, 'save-session-draft', { appointmentId: sessions[1].id, expectedRevision: 0, fields });
    const final = await run(professional, 'finalize-session-note', { appointmentId: sessions[1].id, expectedRevision: 1, fields });
    await run(professional, 'add-session-addendum', { appointmentId: sessions[1].id, expectedRevision: final.revision,
      reason: 'Precisión de la sesión ficticia', content: 'Se amplía la descripción de la actividad de prueba.' });
  } finally {
    await restricted.end();
  }
}
