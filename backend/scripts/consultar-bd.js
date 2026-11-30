// ============================================================================
//  scripts/consultar-bd.js — muestra qué quedó guardado en PostgreSQL
//
//  ¿Para qué?  Es la prueba de persistencia: después de migrar y sembrar (o de
//  usar la app), lista cuántas filas tiene cada tabla y trae una reserva con
//  sus relaciones (cancha, jugador y reseña) usando Prisma.
//
//  Con --usuarios muestra en cambio el correo, el rol y el hash bcrypt de
//  cada usuario: sirve para comprobar que las contraseñas NUNCA se guardan en
//  texto plano (empiezan con $2b$10$…, el formato de bcrypt con 10 rondas).
//
//  Uso:  node scripts/consultar-bd.js            (lee DATABASE_URL de .env)
//        node scripts/consultar-bd.js --usuarios
// ============================================================================

import dotenv from 'dotenv';
dotenv.config({ quiet: true });
import { PrismaClient } from '@prisma/client';

const db = new PrismaClient();

async function resumen() {
  // Flujo 1: contar filas por tabla (los nombres son los del cliente de Prisma)
  const tablas = ['usuario', 'cancha', 'tarifa', 'bloqueo', 'reserva', 'pago', 'resena', 'anuncio', 'imagenSitio'];
  const conteo = {};
  for (const t of tablas) conteo[t] = await db[t].count();
  console.log('Filas guardadas por tabla:');
  console.table(conteo);

  // Flujo 2: una reserva jugada con sus relaciones (demuestra las llaves foráneas)
  const r = await db.reserva.findFirst({
    where: { estado: 'JUGADA' },
    include: {
      cancha: { select: { nombre: true, zona: true } },
      jugador: { select: { nombre: true, rol: true } },
      resena: { select: { estrellas: true, texto: true } }
    }
  });
  if (!r) return console.log('\nTodavía no hay reservas jugadas.');
  console.log('\nUna reserva con sus relaciones (cancha, jugador y reseña):');
  console.log(JSON.stringify({ id: r.id, inicio: r.inicio, total: Number(r.total), estado: r.estado, cancha: r.cancha, jugador: r.jugador, resena: r.resena }, null, 2));
}

async function usuarios() {
  // Solo se lee el hash; la contraseña original no existe en ninguna parte
  const lista = await db.usuario.findMany({ select: { email: true, rol: true, passwordHash: true }, orderBy: { id: 'asc' } });
  console.log('SELECT email, rol, "passwordHash" FROM "Usuario"  (hash bcrypt, nunca texto plano)\n');
  for (const u of lista) console.log(`${u.email.padEnd(32)} ${u.rol.padEnd(8)} ${u.passwordHash}`);
}

try {
  await (process.argv.includes('--usuarios') ? usuarios() : resumen());
} finally {
  await db.$disconnect();
}
