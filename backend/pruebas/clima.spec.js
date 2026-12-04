// ============================================================================
//  pruebas/clima.spec.js — pronóstico por cancha, techadas libres y regla 9
//
//  Nunca se llama a Open-Meteo: cada prueba inyecta un proveedor falso con
//  usarProveedor(). El falso dice que el día elegido a las 20:00 llueve con
//  90 % de probabilidad y que el resto de horas está parcialmente nublado.
// ============================================================================

import request from 'supertest';
import app from '../src/app.js';
import reservas from '../src/modules/reservas/reservas.service.js';
import { usarProveedor, estadoDelCodigo, consultarOpenMeteo } from '../src/modules/clima/clima.service.js';
import { aUtc, hoyLocal, sumarDias } from '../src/utils/horario.js';
import { reiniciar, crearUsuario, crearCancha, proximoDia, db } from './apoyo/ayudas.js';

const martes = proximoDia(2);

// Proveedor falso: 16 días de pronóstico, lluvia fuerte el martes a las 20 h.
function proveedorLluvioso() {
  const llamadas = [];
  const fn = async (lat, lng) => {
    llamadas.push([lat, lng]);
    const horas = {};
    for (let i = 0; i < 16; i++) {
      const fecha = sumarDias(hoyLocal(), i);
      for (let h = 0; h < 24; h++) {
        const lluvia = fecha === martes && h === 20;
        horas[`${fecha}T${String(h).padStart(2, '0')}`] = { temperatura: 10 + (h % 8), probLluvia: lluvia ? 90 : 10, lluviaMm: lluvia ? 4.2 : 0, codigo: lluvia ? 63 : 2 };
      }
    }
    return horas;
  };
  return { fn, llamadas };
}

beforeEach(() => {
  reiniciar();
  usarProveedor(async () => null); // por defecto: sin pronóstico
});

describe('Pronóstico por cancha', () => {
  test('GET /clima devuelve las 24 horas con estado y si llueve según el umbral', async () => {
    usarProveedor(proveedorLluvioso().fn);
    const dueno = await crearUsuario('DUENO');
    const cancha = await crearCancha(dueno.usuario.id);
    const res = await request(app).get(`/api/canchas/${cancha.id}/clima?fecha=${martes}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ disponible: true, fuente: 'Open-Meteo', umbralLluvia: 60, techada: false });
    expect(res.body.data.horas).toHaveLength(24);
    expect(res.body.data.horas[20]).toMatchObject({ hora: 20, probLluvia: 90, estado: 'lluvia', llueve: true });
    expect(res.body.data.horas[10]).toMatchObject({ estado: 'parcial', llueve: false });
  });

  test('si no hay pronóstico o Open-Meteo falla, responde 200 con disponible: false', async () => {
    const dueno = await crearUsuario('DUENO');
    const cancha = await crearCancha(dueno.usuario.id);
    const sinDatos = await request(app).get(`/api/canchas/${cancha.id}/clima?fecha=${martes}`);
    expect(sinDatos.status).toBe(200);
    expect(sinDatos.body.data).toMatchObject({ disponible: false, horas: [] });

    usarProveedor(async () => {
      throw new Error('sin internet');
    });
    const caido = await request(app).get(`/api/canchas/${cancha.id}/clima?fecha=${martes}`);
    expect(caido.status).toBe(200);
    expect(caido.body.data.disponible).toBe(false);
  });

  test('la caché evita repetir la llamada externa (también entre canchas vecinas)', async () => {
    const p = proveedorLluvioso();
    usarProveedor(p.fn);
    const dueno = await crearUsuario('DUENO');
    const a = await crearCancha(dueno.usuario.id);
    const b = await crearCancha(dueno.usuario.id, { lat: -13.5264, lng: -71.9659 }); // a unos metros
    await request(app).get(`/api/canchas/${a.id}/clima?fecha=${martes}`);
    await request(app).get(`/api/canchas/${a.id}/clima?fecha=${martes}`);
    await request(app).get(`/api/canchas/${b.id}/clima/dias`);
    expect(p.llamadas).toEqual([[-13.53, -71.97]]);
  });

  test('GET /clima/dias resume cada día; valida el rango y respeta los borradores', async () => {
    usarProveedor(proveedorLluvioso().fn);
    const dueno = await crearUsuario('DUENO');
    const cancha = await crearCancha(dueno.usuario.id);
    const res = await request(app).get(`/api/canchas/${cancha.id}/clima/dias?desde=${martes}&dias=2`);
    expect(res.status).toBe(200);
    expect(res.body.data.dias[0]).toMatchObject({ fecha: martes, probLluviaMax: 90, lluviaMm: 4.2, estado: 'lluvia', llueve: true, tempMin: 10, tempMax: 17 });
    expect(res.body.data.dias[1]).toMatchObject({ fecha: sumarDias(martes, 1), llueve: false });
    expect((await request(app).get(`/api/canchas/${cancha.id}/clima/dias?dias=20`)).status).toBe(422);
    expect((await request(app).get(`/api/canchas/${cancha.id}/clima?fecha=no-es-fecha`)).status).toBe(422);

    const borrador = await crearCancha(dueno.usuario.id, { publicada: false });
    expect((await request(app).get(`/api/canchas/${borrador.id}/clima?fecha=${martes}`)).status).toBe(404);
    expect((await request(app).get(`/api/canchas/${borrador.id}/clima?fecha=${martes}`).set(dueno.auth)).status).toBe(200);
    expect((await request(app).get(`/api/canchas/999/clima?fecha=${martes}`)).status).toBe(404);
  });

  test('códigos de la OMM → estados sencillos', () => {
    expect([0, 1, 3, 45, 51, 63, 80, 95].map(estadoDelCodigo)).toEqual(['despejado', 'parcial', 'nublado', 'neblina', 'lluvia', 'lluvia', 'lluvia', 'tormenta']);
  });

  test('lee la respuesta de Open-Meteo (fetch simulado, sin internet)', async () => {
    const original = global.fetch;
    let url = '';
    global.fetch = async u => {
      url = String(u);
      return { ok: true, json: async () => ({ hourly: { time: ['2026-12-05T15:00', '2026-12-05T16:00'], temperature_2m: [14.6, 13.2], precipitation_probability: [85, null], precipitation: [1.6, null], weather_code: [63, null] } }) };
    };
    try {
      const horas = await consultarOpenMeteo(-13.53, -71.97);
      expect(url).toMatch(/latitude=-13.53&longitude=-71.97/);
      expect(url).toMatch(/timezone=America%2FLima/);
      expect(horas['2026-12-05T15']).toEqual({ temperatura: 15, probLluvia: 85, lluviaMm: 1.6, codigo: 63 });
      expect(horas['2026-12-05T16']).toEqual({ temperatura: 13, probLluvia: 0, lluviaMm: 0, codigo: 0 });
      global.fetch = async () => ({ ok: false, status: 503 });
      await expect(consultarOpenMeteo(-13.53, -71.97)).rejects.toThrow('503');
    } finally {
      global.fetch = original;
    }
  });

  test('GET /api/reglas expone el umbral de lluvia', async () => {
    const res = await request(app).get('/api/reglas');
    expect(res.body.data.umbralLluvia).toBe(60);
  });
});

describe('Techadas libres cerca cuando llueve', () => {
  test('solo techadas, publicadas, a menos de 10 km, que atiendan y estén libres; de la más cercana a la más lejana', async () => {
    const dueno = await crearUsuario('DUENO');
    const jugador = await crearUsuario('JUGADOR');
    const origen = await crearCancha(dueno.usuario.id, { nombre: 'Sin techo' });
    const lejosPeroCerca = await crearCancha(dueno.usuario.id, { nombre: 'Techada 2', techada: true, lat: -13.54, lng: -71.95 });
    const cerca = await crearCancha(dueno.usuario.id, { nombre: 'Techada 1', techada: true, lat: -13.527, lng: -71.965 });
    const ocupada = await crearCancha(dueno.usuario.id, { nombre: 'Techada ocupada', techada: true, lat: -13.528, lng: -71.966 });
    await crearCancha(dueno.usuario.id, { nombre: 'Techada en Urubamba', techada: true, lat: -13.305, lng: -72.116 });
    await crearCancha(dueno.usuario.id, { nombre: 'Techada borrador', techada: true, publicada: false });
    await crearCancha(dueno.usuario.id, { nombre: 'Otra sin techo', lat: -13.527, lng: -71.965 });
    await db.reserva.create({ data: { canchaId: ocupada.id, jugadorId: jugador.usuario.id, inicio: aUtc(martes, 20), fin: aUtc(martes, 21), total: 70, adelanto: 21, estado: 'CONFIRMADA' } });

    const res = await request(app).get(`/api/canchas/${origen.id}/alternativas-techadas?fecha=${martes}&hora=20`);
    expect(res.status).toBe(200);
    expect(res.body.data.map(c => c.id)).toEqual([cerca.id, lejosPeroCerca.id]);
    expect(res.body.data[0]).toMatchObject({ nombre: 'Techada 1', total: 70 });
    expect(res.body.data[0].distanciaKm).toBeLessThan(1);

    // A las 3 a. m. ninguna atiende; hora pasada o inválida
    expect((await request(app).get(`/api/canchas/${origen.id}/alternativas-techadas?fecha=${martes}&hora=3`)).body.data).toEqual([]);
    expect((await request(app).get(`/api/canchas/${origen.id}/alternativas-techadas?fecha=${sumarDias(hoyLocal(), -1)}&hora=20`)).body.data).toEqual([]);
    expect((await request(app).get(`/api/canchas/${origen.id}/alternativas-techadas?fecha=${martes}&hora=23&horas=2`)).status).toBe(422);
  });
});

describe('Regla 9 · garantía de lluvia', () => {
  async function escenario(extraCancha = {}, hora = 20) {
    const dueno = await crearUsuario('DUENO');
    const jugador = await crearUsuario('JUGADOR');
    const cancha = await crearCancha(dueno.usuario.id, { garantiaLluvia: true, ...extraCancha });
    const r = await db.reserva.create({ data: { canchaId: cancha.id, jugadorId: jugador.usuario.id, inicio: aUtc(martes, hora), fin: aUtc(martes, hora + 1), total: 70, adelanto: 21, estado: 'CONFIRMADA' } });
    return { jugador, r, ahora: aUtc(martes, hora - 5) }; // 5 h antes: normalmente perdería el adelanto
  }

  test('pronóstico de lluvia ≥ umbral, cancha sin techo y garantía activa: no pierde el adelanto', async () => {
    usarProveedor(proveedorLluvioso().fn);
    const { jugador, r, ahora } = await escenario();
    const res = await reservas.cancelar(jugador.usuario, r.id, ahora);
    expect(res).toMatchObject({ adelantoPerdido: false, canceladaPorLluvia: true });
    expect(res.mensaje).toMatch(/Garantía de lluvia: el pronóstico da 90 %/);
    expect(await db.reserva.findUnique({ where: { id: r.id } })).toMatchObject({ estado: 'CANCELADA', adelantoPerdido: false, canceladaPorLluvia: true });
  });

  test('sin garantía, cancha techada, sin lluvia o sin pronóstico: se aplica la regla 5 normal', async () => {
    usarProveedor(proveedorLluvioso().fn);
    const casos = [await escenario({ garantiaLluvia: false }), await escenario({ techada: true }), await escenario({}, 18)];
    for (const { jugador, r, ahora } of casos) {
      const res = await reservas.cancelar(jugador.usuario, r.id, ahora);
      expect(res).toMatchObject({ adelantoPerdido: true, canceladaPorLluvia: false });
    }
    usarProveedor(async () => null);
    const sinPronostico = await escenario();
    expect((await reservas.cancelar(sinPronostico.jugador.usuario, sinPronostico.r.id, sinPronostico.ahora)).adelantoPerdido).toBe(true);
  });

  test('el dueño activa la garantía desde la edición de su cancha', async () => {
    const dueno = await crearUsuario('DUENO');
    const cancha = await crearCancha(dueno.usuario.id);
    const res = await request(app).patch(`/api/canchas/${cancha.id}`).set(dueno.auth).send({ garantiaLluvia: true });
    expect(res.status).toBe(200);
    expect(res.body.data.garantiaLluvia).toBe(true);
    expect((await request(app).patch(`/api/canchas/${cancha.id}`).set(dueno.auth).send({ garantiaLluvia: 'si' })).status).toBe(422);
  });
});
