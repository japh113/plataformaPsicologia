import {randomUUID} from 'node:crypto';
import {contactDigest} from '../src/modules/auth/identity.service.js';
import {command, processQueue} from '../src/modules/bilateral/bilateral.service.js';
import {conditionsText, conditionsVersion, declarationVersion, sha256} from '../src/modules/bilateral/bilateral.policy.js';
import {publicRequestCommand} from '../src/modules/bilateral/public-requests.service.js';

export const authenticatedFixture = id => ({id, sessionVersion: 0, sessionExpiresAt: Date.now() / 1000 + 3600});
const operation = () => ({operationId: randomUUID()});

export async function seedRequestPatient(client, slug, passwordHash, {verified = true, order = 0} = {}) {
  const id = 'requests-' + slug;
  const email = slug.toLowerCase() + '@requests.invalid';
  const phone = '+526140000' + String(100 + order).padStart(3, '0');
  await client.query(`INSERT INTO patients(id,first_name,last_name,full_name,phone,global_birth_date)
    VALUES ($1,$2,'Ficticia',$2||' Ficticia',$3,'1990-01-01')`, [id, slug, phone]);
  await client.query(`INSERT INTO users(id,first_name,last_name,email,password_hash,role,patient_id)
    VALUES ($1,$2,'Ficticia',$3,$4,'patient',$1)`, [id, slug, email, passwordHash]);
  for (const [channel, value] of [['email', email], ['sms', phone]]) {
    if (verified) await client.query(`INSERT INTO contact_verification_state(user_id,channel,contact_digest,verified_at)
      VALUES ($1,$2,$3,clock_timestamp())`, [id, channel, contactDigest(channel, value)]);
  }
  return {...authenticatedFixture(id), email};
}

export async function seedRequestStates(client, professional, passwordHash) {
  const owner = {...professional.actor, sessionExpiresAt: Date.now() / 1000 + 3600};
  const name = (await client.query("SELECT btrim(first_name||' '||coalesce(last_name,'')) AS name FROM users WHERE id=$1", [owner.id])).rows[0].name;
  const invitation = await seedRequestPatient(client, 'invitacion', passwordHash, {order: 4});
  const reference = (await command(owner, 'professional-reference', operation())).reference;
  const directed = (await command(invitation, 'recipient-reference', {
    ...operation(), professionalReference: reference, confirmed: true,
  })).reference;
  await command(owner, 'issue', {
    ...operation(), email: invitation.email, recipientReference: directed, conditionsVersion,
    conditionsHash: sha256(conditionsText(name)), declarationVersion, declared: true, proposed: true,
  });
  await processQueue();

  for (const [index, slug] of ['verificada', 'sin-verificar', 'respuesta', 'confirmacion', 'acuerdo'].entries()) {
    const patient = await seedRequestPatient(client, slug, passwordHash, {verified: index !== 1, order: index === 4 ? 5 : index});
    if (index < 2) continue;
    const created = await publicRequestCommand(patient, 'create', {
      ...operation(), message: 'Mensaje ficticio para el ensayo de atención.',
    }, professional.publicId);
    if (index === 2) continue;
    const [current] = (await publicRequestCommand(owner, 'list')).filter(item => item.id === created.id);
    await publicRequestCommand(owner, 'accept', {
      ...operation(), expectedVersion: current.version, confirmed: true,
      conditionsVersion: current.conditionsVersion, conditionsHash: current.conditionsHash,
    }, created.id);
    if (index === 3) continue;
    const [accepted] = await publicRequestCommand(patient, 'list');
    await publicRequestCommand(patient, 'confirm', {
      ...operation(), expectedVersion: accepted.version, confirmed: true,
      conditionsVersion: accepted.conditionsVersion, conditionsHash: accepted.conditionsHash,
    }, created.id);
  }
}
