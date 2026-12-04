// ============================================================================
//  src/componentes/Clima.jsx — piezas visuales del pronóstico (Open-Meteo)
//
//  La API ya trae el pronóstico simplificado (estado, % de lluvia, °C) desde
//  GET /canchas/:id/clima y /clima/dias. Aquí solo se dibuja:
//   • IconoClima: estado → ícono de Lucide (nada de emojis).
//   • ClimaHora: chip chiquito dentro de cada botón de hora.
//   • AvisoLluvia: si la hora elegida pinta lluvia, avisa y sugiere canchas
//     TECHADAS libres cerca (GET /canchas/:id/alternativas-techadas) o recuerda
//     la garantía de lluvia (regla 9).
//   • ClimaReserva: el pronóstico de la hora del partido en "Mis reservas".
//   • PronosticoSemana: tira de 7 días para el calendario del dueño.
//  Si no hay pronóstico (más de 16 días o Open-Meteo caído) no se muestra
//  nada: el clima ayuda, nunca bloquea.
// ============================================================================

import { Link } from 'react-router-dom';
import { Cloud, CloudFog, CloudLightning, CloudRain, CloudSun, ShieldCheck, Sun, Umbrella } from 'lucide-react';
import api from '../api/cliente';
import { useCarga } from '../util/useCarga';
import { fechaLarga, soles } from '../util/formato';

const ICONOS = { despejado: Sun, parcial: CloudSun, nublado: Cloud, neblina: CloudFog, lluvia: CloudRain, tormenta: CloudLightning };
const TEXTOS = { despejado: 'Despejado', parcial: 'Parcialmente nublado', nublado: 'Nublado', neblina: 'Neblina', lluvia: 'Lluvia', tormenta: 'Tormenta' };

export function IconoClima({ estado, tamano = 16 }) {
  const Icono = ICONOS[estado] || Cloud;
  return <Icono size={tamano} aria-label={TEXTOS[estado] || 'Clima'} className={`clima-icono clima-${estado}`} />;
}

// Pide el pronóstico de un día y lo devuelve como { [hora]: dato }. Si falla,
// devuelve null en silencio: la ficha funciona igual sin clima.
export function useClimaDelDia(canchaId, fecha) {
  const r = useCarga(() => api.get(`/canchas/${canchaId}/clima`, { params: { fecha } }).catch(() => null), [canchaId, fecha]);
  const porHora = {};
  for (const h of r.datos?.horas || []) porHora[h.hora] = h;
  return { ...r, porHora, disponible: Boolean(r.datos?.disponible) };
}

export function ClimaHora({ dato }) {
  if (!dato) return null;
  return (
    <span className={`hora-clima ${dato.llueve ? 'hora-clima-lluvia' : ''}`} title={`${TEXTOS[dato.estado]} · ${dato.temperatura} °C · ${dato.probLluvia} % de lluvia`}>
      <IconoClima estado={dato.estado} tamano={12} />
      {dato.probLluvia >= 20 && `${dato.probLluvia}%`}
    </span>
  );
}

// Resumen del día encima de la grilla de horas.
export function ResumenDia({ clima }) {
  const horas = Object.values(clima.porHora);
  if (!clima.disponible || horas.length === 0) return null;
  const min = Math.min(...horas.map(h => h.temperatura));
  const max = Math.max(...horas.map(h => h.temperatura));
  const lluvia = Math.max(...horas.map(h => h.probLluvia));
  const peor = horas.reduce((a, b) => (b.probLluvia > a.probLluvia ? b : a));
  return (
    <p className="clima-resumen texto-suave">
      <IconoClima estado={peor.estado} tamano={16} /> {min}–{max} °C · lluvia hasta {lluvia} % <span className="clima-fuente">· Pronóstico de Open-Meteo</span>
    </p>
  );
}

export function AvisoLluvia({ cancha, fecha, hora, horas, dato }) {
  const sinTecho = !cancha.techada;
  const alternativas = useCarga(
    () => (dato?.llueve && sinTecho ? api.get(`/canchas/${cancha.id}/alternativas-techadas`, { params: { fecha, hora, horas } }).catch(() => []) : Promise.resolve([])),
    [cancha.id, fecha, hora, horas, dato?.llueve]
  );
  if (!dato?.llueve) return null;
  return (
    <div className="aviso-lluvia" role="status">
      <p>
        <CloudRain size={18} aria-hidden="true" />
        <span>
          <b>Pinta lluvia a esa hora ({dato.probLluvia} %).</b> {cancha.techada ? 'Tranquilo: esta cancha es techada.' : 'Esta cancha no tiene techo.'}
        </span>
      </p>
      {sinTecho && cancha.garantiaLluvia && (
        <p>
          <ShieldCheck size={16} aria-hidden="true" />
          <span>
            Tiene <b>garantía de lluvia</b>: si el pronóstico sigue igual y cancelas, no pierdes el adelanto.
          </span>
        </p>
      )}
      {alternativas.datos?.length > 0 && (
        <>
          <p className="texto-suave">
            <Umbrella size={16} aria-hidden="true" />
            <span>Techadas libres cerca a esa hora:</span>
          </p>
          <ul className="alternativas">
            {alternativas.datos.map(a => (
              <li key={a.id}>
                <Link to={`/canchas/${a.id}`}>{a.nombre}</Link> <span className="texto-suave">· {a.distanciaKm} km · {soles(a.total)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

// "Mis reservas": clima de la hora del partido (solo reservas por jugar).
export function ClimaReserva({ reserva }) {
  const fecha = new Date(new Date(reserva.inicio).getTime() - 5 * 3600000).toISOString().slice(0, 10);
  const hora = new Date(new Date(reserva.inicio).getTime() - 5 * 3600000).getUTCHours();
  const clima = useClimaDelDia(reserva.cancha.id, fecha);
  const dato = clima.porHora[hora];
  if (!dato) return null;
  const garantia = dato.llueve && reserva.cancha.garantiaLluvia && !reserva.cancha.techada;
  return (
    <p className={`clima-reserva ${dato.llueve ? 'clima-reserva-lluvia' : ''}`}>
      <IconoClima estado={dato.estado} tamano={18} /> {TEXTOS[dato.estado]} · {dato.temperatura} °C · {dato.probLluvia} % de lluvia
      {dato.llueve && (reserva.cancha.techada ? ' · cancha techada' : ' · lleva casaca')}
      {garantia && (
        <span className="clima-garantia">
          <ShieldCheck size={14} aria-hidden="true" /> Garantía de lluvia activa
        </span>
      )}
    </p>
  );
}

// Calendario del dueño: los próximos 7 días con su pronóstico.
export function PronosticoSemana({ canchaId, desde }) {
  const r = useCarga(() => api.get(`/canchas/${canchaId}/clima/dias`, { params: { desde, dias: 7 } }).catch(() => null), [canchaId, desde]);
  const dias = r.datos?.dias || [];
  if (dias.length === 0) return null;
  const lluviosos = dias.filter(d => d.llueve).length;
  return (
    <div className="pronostico-semana">
      <div className="pronostico-dias">
        {dias.map(d => (
          <div key={d.fecha} className={`pronostico-dia ${d.llueve ? 'pronostico-dia-lluvia' : ''}`} title={`${TEXTOS[d.estado]} · ${d.lluviaMm} mm`}>
            <small>{fechaLarga(`${d.fecha}T12:00:00-05:00`).split(',')[0]}</small>
            <IconoClima estado={d.estado} tamano={22} />
            <b>
              {d.tempMin}–{d.tempMax}°
            </b>
            <small>{d.probLluviaMax} % lluvia</small>
          </div>
        ))}
      </div>
      {lluviosos > 0 && <p className="texto-suave">{lluviosos === 1 ? '1 día' : `${lluviosos} días`} con lluvia probable: avisa a tus clientes o bloquea la cancha si no tiene techo.</p>}
    </div>
  );
}
