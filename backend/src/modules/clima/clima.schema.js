// ============================================================================
//  src/modules/clima/clima.schema.js — esquemas Zod de las consultas de clima
//
//  Todo llega por la query string (texto), por eso se usa z.coerce para las
//  horas y los días. Las horas son enteras y en hora local de Cusco.
// ============================================================================

import { z } from 'zod';
import { fecha } from '../../utils/validaciones.js';

const climaDelDia = z.object({ fecha });

const climaPorDias = z.object({
  desde: fecha.optional(),
  dias: z.coerce.number().int().min(1).max(16, 'El pronóstico llega a 16 días').default(7)
});

const alternativas = z
  .object({
    fecha,
    hora: z.coerce.number({ invalid_type_error: 'Hora no válida' }).int().min(0).max(23),
    horas: z.coerce.number().int().min(1).max(3).default(1)
  })
  .refine(d => d.hora + d.horas <= 24, { message: 'No puede pasar de medianoche', path: ['horas'] });

export { climaDelDia, climaPorDias, alternativas };
export default { climaDelDia, climaPorDias, alternativas };
