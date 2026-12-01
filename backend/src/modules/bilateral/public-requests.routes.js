import {Router, json} from 'express';
import {authenticate} from '../../middlewares/authMiddleware.js';
import {createPublicAuthLimiter} from '../auth/public-auth-limiter.js';
import {errorFor} from './bilateral.policy.js';
import {publicRequestCommand, requirePublicRequests} from './public-requests.service.js';

const router = Router();
let active = 0;
function deny(res, error) {
  const safe = errorFor(error);
  if (safe.status === 429) res.set('Retry-After', '600');
  return res.status(safe.status).json({success: false, message: safe.message});
}
router.use((req, res, next) => {
  res.set({'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer'});
  try { requirePublicRequests(); next(); } catch (error) { deny(res, error); }
});
router.use(createPublicAuthLimiter({limit: 180, windowMs: 60_000}));
router.use(json({limit: '4kb', inflate: false}));
router.use((error, req, res, next) => res.status(error.status === 413 ? 413 : 400).json({success: false, message: 'Entrada no válida.'}));
router.use((req, res, next) => authenticate(req, res, error => error
  ? res.status(503).json({success: false, message: 'Autenticación temporalmente no disponible.'}) : next()));
const handle = op => async (req, res) => {
  if (Object.keys(req.query).length) return res.status(400).json({success: false, message: 'Entrada no válida.'});
  if (active >= 4) {
    res.set('Retry-After', '1');
    return res.status(429).json({success: false, message: 'Demasiadas solicitudes en curso. Intenta de nuevo.'});
  }
  active++;
  try {
    const data = await publicRequestCommand(req.user, op, req.body, req.params.id);
    return res.status(op === 'create' && data.status === 'requested' ? 201 : 200).json({success: true, data});
  } catch (error) { return deny(res, error); } finally { active--; }
};
router.get('/', handle('list'));
router.get('/summary', handle('summary'));
router.post('/professional/:id', handle('create'));
for (const op of ['accept', 'decline', 'cancel', 'withdraw', 'confirm']) router.post('/:id/' + op, handle(op));

export default router;
