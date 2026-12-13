import { db } from '../data/db';
import { createPracticeRepo } from '../data/practice-repo';

/** Sesiones de práctica del Escenario y sus intentos, en IndexedDB (ADR 0028). */
export const practiceSessions = createPracticeRepo(db);
