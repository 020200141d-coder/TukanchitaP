// ============================================================================
//  src/modules/clima/clima.service.js — pronóstico del tiempo por cancha
//
//  ¿Por qué?  En Cusco llueve mucho de noviembre a marzo y la lluvia decide si
//  se juega en una cancha sin techo. Con el pronóstico el jugador elige mejor,
//  ve canchas techadas libres cerca y, si el dueño la activó, tiene la
//  "garantía de lluvia" (regla 9, ver reservas.service.js → cancelar()).
//
//  Fuente: Open-Meteo (https://open-meteo.com), gratis y SIN clave → costo
//  cero y nada secreto que guardar. Da el pronóstico por hora hasta 16 días.
//
//  Flujo de una consulta:
//   1. Se redondean lat/lng a 2 decimales (~1 km): canchas vecinas comparten
//      el mismo pronóstico.
//   2. Si está en la caché y no venció (CLIMA_MINUTOS_CACHE), se usa.
//      Así 100 visitas a la misma cancha hacen UNA sola llamada externa.
//   3. Si no, se pide a Open-Meteo con un límite de 5 segundos.
//   4. Si Open-Meteo falla, se responde { disponible: false }: la app sigue
//      funcionando sin clima. El clima AYUDA, nunca bloquea una reserva.
//
//  En las pruebas (NODE_ENV=test) nunca se llama a internet: el proveedor
//  devuelve null salvo que la prueba inyecte uno con usarProveedor().
// ============================================================================

import db from '../../config/database.js';
import config from '../../config/env.js';
import { noEncontrado } from '../../utils/errores.js';
import { aUtc, local, diaSemana, sumarDias, HORA_MS } from '../../utils/horario.js';
import { distanciaKm } from '../../utils/geo.js';
import { calcularPrecio } from '../horarios/precios.service.js';
import { reservasQueCruzan, bloqueosQueCruzan } from '../horarios/disponibilidad.service.js';

const FUENTE = 'Open-Meteo';
const DIAS_PRONOSTICO = 16;
const MINUTO_MS = 60 * 1000;

// Códigos del tiempo de la OMM (los usa Open-Meteo) → 6 estados sencillos
// que el frontend convierte en un ícono.
function estadoDelCodigo(codigo) {
  if (codigo === 0) return 'despejado';
  if (codigo <= 2) return 'parcial';
  if (codigo === 3) return 'nublado';
  if (codigo === 45 || codigo === 48) return 'neblina';
  if (codigo >= 95) return 'tormenta';
  if (codigo >= 51) return 'lluvia'; // llovizna, lluvia, chubascos, granizo
  return 'nublado';
}

// ---------------- proveedor (Open-Meteo) ----------------

// Devuelve { 'AAAA-MM-DDTHH': { temperatura, probLluvia, lluviaMm, codigo } }
// con la hora LOCAL de Cusco (timezone=America/Lima).
async function consultarOpenMeteo(lat, lng) {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lng),
    hourly: 'temperature_2m,precipitation_probability,precipitation,weather_code',
    timezone: 'America/Lima',
    forecast_days: String(DIAS_PRONOSTICO)
  });
  const res = await fetch(`${config.clima.url}?${params}`, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`Open-Meteo respondió ${res.status}`);
  const { hourly } = await res.json();
  const horas = {};
  hourly.time.forEach((t, i) => {
    horas[t.slice(0, 13)] = {
      temperatura: Math.round(hourly.temperature_2m[i]),
      probLluvia: hourly.precipitation_probability[i] ?? 0,
      lluviaMm: hourly.precipitation[i] ?? 0,
      codigo: hourly.weather_code[i] ?? 0
    };
  });
  return horas;
}

let proveedor = config.esPrueba ? async () => null : consultarOpenMeteo;
const cache = new Map(); // clave "lat,lng" → { vence, datos } o { promesa }

// Solo para pruebas: reemplaza a Open-Meteo y vacía la caché.
function usarProveedor(fn) {
  proveedor = fn;
  cache.clear();
}

async function pronostico(lat, lng, ahora = new Date()) {
  const clave = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  const guardado = cache.get(clave);
  if (guardado?.datos && guardado.vence > ahora.getTime()) return guardado.datos;
  if (guardado?.promesa) return guardado.promesa; // otra visita ya lo está pidiendo: se espera la misma

  const promesa = (async () => {
    try {
      const datos = await proveedor(Number(lat.toFixed(2)), Number(lng.toFixed(2)));
      if (datos) cache.set(clave, { datos, vence: ahora.getTime() + config.clima.minutosCache * MINUTO_MS });
      else cache.delete(clave);
      return datos;
    } catch (e) {
      cache.delete(clave);
      if (!config.esPrueba) console.warn('[clima]', e.message);
      return null;
    }
  })();
  cache.set(clave, { promesa });
  return promesa;
}

// ---------------- consultas para la API ----------------

async function canchaVisible(canchaId, usuario) {
  const cancha = await db.cancha.findUnique({ where: { id: canchaId } });
  const puedeVer = cancha && (cancha.publicada || usuario?.rol === 'ADMIN' || cancha.duenoId === usuario?.id);
  if (!puedeVer) throw noEncontrado('La cancha');
  return cancha;
}

const vistaHora = (hora, d) => ({ hora, ...d, estado: estadoDelCodigo(d.codigo), llueve: d.probLluvia >= config.reglas.umbralLluvia });

// GET /api/canchas/:id/clima?fecha= → pronóstico por hora de ese día
async function climaDelDia(canchaId, fecha, { usuario = null, ahora = new Date() } = {}) {
  const cancha = await canchaVisible(canchaId, usuario);
  const base = { canchaId, fecha, fuente: FUENTE, umbralLluvia: config.reglas.umbralLluvia, techada: cancha.techada, garantiaLluvia: cancha.garantiaLluvia };
  const datos = await pronostico(cancha.lat, cancha.lng, ahora);
  const horas = [];
  for (let h = 0; h < 24; h++) {
    const d = datos?.[`${fecha}T${String(h).padStart(2, '0')}`];
    if (d) horas.push(vistaHora(h, d));
  }
  // Sin datos: Open-Meteo caído o la fecha está más allá de los 16 días.
  return { ...base, disponible: horas.length > 0, horas };
}

// GET /api/canchas/:id/clima/dias?desde=&dias= → resumen diario (calendario del dueño)
async function climaPorDias(canchaId, { desde, dias = 7 } = {}, { usuario = null, ahora = new Date() } = {}) {
  const cancha = await canchaVisible(canchaId, usuario);
  const inicio = desde || local(ahora).fecha;
  const datos = await pronostico(cancha.lat, cancha.lng, ahora);
  const resumen = [];
  for (let i = 0; i < dias; i++) {
    const fecha = sumarDias(inicio, i);
    const horas = Object.entries(datos || {}).filter(([k]) => k.startsWith(fecha)).map(([, d]) => d);
    if (!horas.length) continue;
    const peor = horas.reduce((a, b) => (b.codigo > a.codigo ? b : a));
    resumen.push({
      fecha,
      tempMin: Math.min(...horas.map(h => h.temperatura)),
      tempMax: Math.max(...horas.map(h => h.temperatura)),
      probLluviaMax: Math.max(...horas.map(h => h.probLluvia)),
      lluviaMm: Math.round(horas.reduce((s, h) => s + h.lluviaMm, 0) * 10) / 10,
      estado: estadoDelCodigo(peor.codigo),
      llueve: Math.max(...horas.map(h => h.probLluvia)) >= config.reglas.umbralLluvia
    });
  }
  return { canchaId, fuente: FUENTE, umbralLluvia: config.reglas.umbralLluvia, disponible: resumen.length > 0, dias: resumen };
}

// Clima de la hora en que empieza una reserva (lo usa la regla 9). null si no hay dato.
async function climaEnHora(cancha, inicio, ahora = new Date()) {
  const { fecha, hora } = local(inicio);
  const datos = await pronostico(cancha.lat, cancha.lng, ahora);
  const d = datos?.[`${fecha}T${String(hora).padStart(2, '0')}`];
  return d ? vistaHora(hora, d) : null;
}

// GET /api/canchas/:id/alternativas-techadas?fecha=&hora=&horas=
// Canchas techadas publicadas, a menos de radioKm, LIBRES en ese horario,
// de la más cercana a la más lejana. Se ofrece cuando el pronóstico es lluvia.
async function alternativasTechadas(canchaId, { fecha, hora, horas = 1, radioKm = 10, limite = 3 }, { usuario = null, ahora = new Date() } = {}) {
  const origen = await canchaVisible(canchaId, usuario);
  const inicio = aUtc(fecha, hora);
  const fin = new Date(inicio.getTime() + horas * HORA_MS);
  if (inicio <= ahora) return [];

  const techadas = await db.cancha.findMany({ where: { publicada: true, techada: true } });
  const cercanas = techadas
    .filter(c => c.id !== origen.id)
    .map(c => ({ cancha: c, distanciaKm: distanciaKm(origen, c) }))
    .filter(x => x.distanciaKm <= radioKm)
    .sort((a, b) => a.distanciaKm - b.distanciaKm);

  const libres = [];
  for (const { cancha, distanciaKm: km } of cercanas) {
    if (libres.length >= limite) break;
    const tarifas = await db.tarifa.findMany({ where: { canchaId: cancha.id, diaSemana: diaSemana(fecha) } });
    let total;
    try {
      ({ total } = calcularPrecio(tarifas, diaSemana(fecha), hora, horas));
    } catch {
      continue; // no atiende a esa hora
    }
    const [reservas, bloqueos] = await Promise.all([reservasQueCruzan(cancha.id, inicio, fin), bloqueosQueCruzan(cancha.id, inicio, fin)]);
    if (reservas.length || bloqueos.length) continue;
    libres.push({ id: cancha.id, nombre: cancha.nombre, zona: cancha.zona, formato: cancha.formato, conLuz: cancha.conLuz, distanciaKm: Math.round(km * 10) / 10, total });
  }
  return libres;
}

export { climaDelDia, climaPorDias, climaEnHora, alternativasTechadas, estadoDelCodigo, usarProveedor, pronostico, consultarOpenMeteo };
export default { climaDelDia, climaPorDias, climaEnHora, alternativasTechadas, estadoDelCodigo, usarProveedor, pronostico };
