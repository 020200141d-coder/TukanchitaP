// ============================================================================
//  scripts/leer-token.js — decodifica un JWT para ver qué lleva por dentro
//
//  ¿Para qué?  Para explicar (y evidenciar) que el token NO guarda datos
//  sensibles: solo el id del usuario (sub), su rol y las fechas de emisión y
//  vencimiento. Cualquiera puede leerlo en base64, por eso nunca lleva la
//  contraseña; lo que no se puede es FALSIFICARLO sin JWT_SECRETO.
//
//  Si JWT_SECRETO está en el entorno, además verifica la firma.
//
//  Uso:  node scripts/leer-token.js <token>
// ============================================================================

import dotenv from 'dotenv';
dotenv.config({ quiet: true });
import jwt from 'jsonwebtoken';

const token = process.argv[2];
if (!token) {
  console.error('Uso: node scripts/leer-token.js <token>');
  process.exit(1);
}

// Flujo: separar las 3 partes (cabecera.contenido.firma) y decodificar las dos primeras
const [cabecera, contenido] = token.split('.').slice(0, 2).map(p => JSON.parse(Buffer.from(p, 'base64url').toString()));
console.log('Cabecera: ', JSON.stringify(cabecera));
console.log('Contenido:', JSON.stringify(contenido, null, 2));
console.log('emitido:  ', new Date(contenido.iat * 1000).toISOString());
console.log('vence:    ', new Date(contenido.exp * 1000).toISOString(), `(${Math.round((contenido.exp - contenido.iat) / 86400)} días)`);

// La firma se comprueba con el secreto del servidor; el secreto no se imprime
if (process.env.JWT_SECRETO) {
  try {
    jwt.verify(token, process.env.JWT_SECRETO);
    console.log('Firma:     válida (HMAC-SHA256 con JWT_SECRETO)');
  } catch (e) {
    console.log('Firma:     NO válida →', e.message);
  }
}
