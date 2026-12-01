import admissionRoutes from './modules/admission/admission.routes.js';
import bilateralRoutes from './modules/bilateral/bilateral.routes.js';
import publicRequestRoutes from './modules/bilateral/public-requests.routes.js';
import express from 'express';
import cors from 'cors';

import authRoutes from './modules/auth/auth.routes.js';
import {profileRoutes,reviewRoutes} from './modules/professional/professional.routes.js';
import professionalStatus from './modules/professional/professional.status.js';
import directoryRoutes from './modules/professional/directory.routes.js';
import healthRoutes from './modules/health/health.routes.js';
import appointmentsRoutes from './modules/appointments/appointments.routes.js';
import availabilityRoutes from './modules/availability/availability.routes.js';
import patientsRoutes from './modules/patients/patients.routes.js';
import remindersRoutes from './modules/reminders/reminders.routes.js';
import { authenticate, authorizeClinical } from './middlewares/authMiddleware.js';
import notFoundMiddleware from './middlewares/notFoundMiddleware.js';
import errorMiddleware from './middlewares/errorMiddleware.js';

const app = express();

app.use(cors({ exposedHeaders: ['Retry-After'] }));
app.use('/api/bilateral-invitations', bilateralRoutes);
app.use('/api/care-requests', publicRequestRoutes);
app.use('/api/admissions', admissionRoutes);
app.use('/api/directory', directoryRoutes);
app.use(express.json());
app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/professional-status',professionalStatus);
app.use('/api/professional-profile',profileRoutes);
app.use('/api/professional-reviews',reviewRoutes);
app.use('/api/appointments', authenticate, authorizeClinical, appointmentsRoutes);
app.use('/api/availability', authenticate, authorizeClinical, availabilityRoutes);
app.use('/api/patients', authenticate, authorizeClinical, patientsRoutes);
app.use('/api/reminders', authenticate, authorizeClinical, remindersRoutes);

app.use(notFoundMiddleware);
app.use(errorMiddleware);

export default app;
