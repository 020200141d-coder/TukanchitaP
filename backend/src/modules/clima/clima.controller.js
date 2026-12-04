// ============================================================================
//  src/modules/clima/clima.controller.js — HTTP ↔ pronóstico del tiempo
//
//  Solo traduce la solicitud (id, query ya validada por Zod y usuario si hay
//  token) en una llamada al servicio y responde { ok, data }.
// ============================================================================

import clima from './clima.service.js';
import { ok } from '../../utils/respuesta.js';

const id = req => req.datos.params.id;
const quien = req => ({ usuario: req.usuario });

export default {
  delDia: async (req, res) => ok(res, await clima.climaDelDia(id(req), req.datos.query.fecha, quien(req))),
  porDias: async (req, res) => ok(res, await clima.climaPorDias(id(req), req.datos.query, quien(req))),
  alternativas: async (req, res) => ok(res, await clima.alternativasTechadas(id(req), req.datos.query, quien(req)))
};
