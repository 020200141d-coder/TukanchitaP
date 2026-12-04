// ============================================================================
//  src/modules/clima/clima.routes.js — pronóstico del tiempo (montado en /api)
//
//  Todas son públicas, como las horas libres: cualquiera puede ver si va a
//  llover antes de reservar. Con token, el dueño también ve sus borradores.
//   GET /api/canchas/:id/clima?fecha=AAAA-MM-DD      → por hora
//   GET /api/canchas/:id/clima/dias?desde=&dias=     → resumen por día
//   GET /api/canchas/:id/alternativas-techadas?fecha=&hora=&horas=
// ============================================================================

import { Router } from 'express';
import c from './clima.controller.js';
import esquemas from './clima.schema.js';
import { idParam } from '../../utils/validaciones.js';
import { validar } from '../../middlewares/validar.middleware.js';
import { autenticarOpcional } from '../../middlewares/auth.middleware.js';

const router = Router();

router.get('/canchas/:id/clima', autenticarOpcional, validar({ params: idParam, query: esquemas.climaDelDia }), c.delDia);
router.get('/canchas/:id/clima/dias', autenticarOpcional, validar({ params: idParam, query: esquemas.climaPorDias }), c.porDias);
router.get('/canchas/:id/alternativas-techadas', autenticarOpcional, validar({ params: idParam, query: esquemas.alternativas }), c.alternativas);

export default router;
