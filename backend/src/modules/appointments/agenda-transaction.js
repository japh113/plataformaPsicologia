import db from '../../config/db.js';

export async function writeAgenda(operation) {
  const client = await db.getClient();
  let phase = 'begin';
  try {
    await client.query('BEGIN');
    phase = 'write';
    const { rows: [capability] } = await client.query(
      "SELECT to_regprocedure('public.consultation_acquire_schedule()') IS NOT NULL AS shared",
    );
    if (capability.shared) await client.query('SELECT public.consultation_acquire_schedule()');
    const result = await operation(client);
    phase = 'commit';
    await client.query('COMMIT');
    phase = 'done';
    return result;
  } catch (error) {
    if (phase === 'write') {
      try {
        await client.query('ROLLBACK');
        phase = 'done';
      } catch {
        phase = 'unknown';
      }
    }
    if (phase === 'commit' && (!error.severity || error.severity === 'FATAL' || error.code?.startsWith('08'))) {
      throw Object.assign(new Error('El resultado está por confirmar. Actualiza la agenda antes de intentar otra operación.'), {
        status: 503, code: 'AGENDA_RESULT_UNKNOWN',
      });
    }
    throw error;
  } finally {
    client.release(phase !== 'done');
  }
}
