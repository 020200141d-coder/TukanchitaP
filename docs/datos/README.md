# Relevamiento de canchas de Cusco (noviembre de 2026)

Base inicial de **27 canchas** de fulbito armada con datos públicos de internet: Kancha (reservakancha.com), redes sociales (TikTok, Facebook), mapas (Waze) y directorios (deperu.com, apelotear.com, scribd.com). El archivo `canchas_cusco.csv` tiene una fila por cancha y se puede cargar a la base de datos.

## Qué tan seguras son estas canchas

Ninguna está confirmada con una llamada. La columna `senal_operativa` dice qué evidencia hay:

| Señal | Qué significa | Canchas |
| --- | --- | --- |
| Figura "Abierto" en Kancha, con reseñas | Señal más fuerte disponible en línea | 5 (Los Retadores, Gold Star, El Golazo, Full Pasión y Golazo 2 sin reseñas) |
| Publicaciones en redes con WhatsApp | El dueño la promociona; sin fecha confirmada | 5 |
| Solo directorio o documento sin fecha | Puede estar cerrada o haber cambiado | 9 |
| Figura en Kancha sin ficha leída | Activa en la plataforma, sin detalle | 8 |

**Para dar una cancha por operativa hay que confirmarla con el dueño** (llamada, WhatsApp o visita). Por eso la base propuesta guarda el estado de verificación de cada cancha (ver abajo).

## Posibles duplicados

- *El Monumental de San Antonio* (2) y *Monumental Inti Gol* (3): misma zona y nombre parecido.
- *El Golazo* (10) y *Golazo 2* (11): mismo número de WhatsApp; puede ser un local con dos canchas.

## Cómo mejoraría la base de datos

1. **Separar Local y Cancha.** Un complejo (por ejemplo, El Golazo) puede tener varias canchas. `Local` guarda dirección, ubicación, contacto, horario y servicios; `Cancha` guarda tipo, formato, techo, luz y tarifas.
2. **Verificación.** Campos `estadoVerificacion` (SIN_VERIFICAR, CONFIRMADA_LLAMADA, CONFIRMADA_VISITA, CERRADA), `verificadaEn` y `fuente`. El mapa solo muestra como reservables las confirmadas; las demás aparecen como "por confirmar" con su WhatsApp.
3. **Dueño que reclama su local.** Botón "¿Es tu cancha?": el dueño se registra, la administración lo valida y desde ahí él mismo mantiene precios, fotos y horario.
4. **Servicios como lista.** Duchas, estacionamiento, cafetería, vestuarios, tribunas, iluminación: sirven para filtrar.
5. **Coordenadas reales.** Ubicarlas con el pin del mapa al confirmar cada local (hoy muchas solo tienen referencia).
