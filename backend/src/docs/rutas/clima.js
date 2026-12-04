// Documentación OpenAPI del pronóstico del tiempo (Open-Meteo) y la regla 9 (ver src/docs/index.js).
const json = schema => ({ content: { 'application/json': { schema } } });
const ref = n => ({ $ref: `#/components/schemas/${n}` });
const exito = schema => json({ type: 'object', properties: { ok: { type: 'boolean', example: true }, data: schema } });
const error = d => ({ description: d, ...json(ref('Error')) });
const idPath = { name: 'id', in: 'path', required: true, schema: { type: 'integer' } };
const q = (name, schema, required = false) => ({ name, in: 'query', required, schema });
const estado = { type: 'string', enum: ['despejado', 'parcial', 'nublado', 'neblina', 'lluvia', 'tormenta'] };

export default {
  '/api/canchas/{id}/clima': {
    get: {
      tags: ['Clima'],
      summary: 'Pronóstico por hora de un día (Open-Meteo, caché de 30 min)',
      description: 'Si no hay pronóstico (más de 16 días o Open-Meteo no responde) devuelve `disponible: false` con 200: el clima nunca bloquea una reserva. `llueve` es true cuando la probabilidad alcanza UMBRAL_LLUVIA.',
      parameters: [idPath, q('fecha', { type: 'string', format: 'date', example: '2026-12-05' }, true)],
      responses: {
        200: {
          description: 'Pronóstico',
          ...exito({
            type: 'object',
            properties: {
              disponible: { type: 'boolean' },
              fuente: { type: 'string', example: 'Open-Meteo' },
              umbralLluvia: { type: 'integer', example: 60 },
              techada: { type: 'boolean' },
              garantiaLluvia: { type: 'boolean' },
              horas: { type: 'array', items: { type: 'object', properties: { hora: { type: 'integer', example: 15 }, temperatura: { type: 'integer', example: 14 }, probLluvia: { type: 'integer', example: 85 }, lluviaMm: { type: 'number', example: 1.6 }, codigo: { type: 'integer', example: 63 }, estado, llueve: { type: 'boolean' } } } }
            }
          })
        },
        404: error('La cancha no existe o es un borrador ajeno'),
        422: error('Fecha inválida')
      }
    }
  },
  '/api/canchas/{id}/clima/dias': {
    get: {
      tags: ['Clima'],
      summary: 'Resumen por día (calendario del dueño)',
      parameters: [idPath, q('desde', { type: 'string', format: 'date' }), q('dias', { type: 'integer', minimum: 1, maximum: 16, default: 7 })],
      responses: {
        200: { description: 'Días', ...exito({ type: 'object', properties: { disponible: { type: 'boolean' }, dias: { type: 'array', items: { type: 'object', properties: { fecha: { type: 'string' }, tempMin: { type: 'integer' }, tempMax: { type: 'integer' }, probLluviaMax: { type: 'integer' }, lluviaMm: { type: 'number' }, estado, llueve: { type: 'boolean' } } } } } }) },
        404: error('No existe'),
        422: error('Más de 16 días')
      }
    }
  },
  '/api/canchas/{id}/alternativas-techadas': {
    get: {
      tags: ['Clima'],
      summary: 'Canchas techadas libres a menos de 10 km en ese horario (para cuando pinta lluvia)',
      parameters: [idPath, q('fecha', { type: 'string', format: 'date' }, true), q('hora', { type: 'integer', example: 15 }, true), q('horas', { type: 'integer', minimum: 1, maximum: 3, default: 1 })],
      responses: {
        200: { description: 'De la más cercana a la más lejana (máx. 3)', ...exito({ type: 'array', items: { type: 'object', properties: { id: { type: 'integer' }, nombre: { type: 'string' }, zona: { type: 'string' }, distanciaKm: { type: 'number', example: 1.6 }, total: { type: 'number', example: 80 } } } }) },
        422: error('Hora inválida')
      }
    }
  }
};
