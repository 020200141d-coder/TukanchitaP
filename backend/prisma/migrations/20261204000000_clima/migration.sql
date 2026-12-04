-- Regla 9 (garantía de lluvia): el dueño la activa por cancha y la reserva
-- guarda si se canceló sin perder el adelanto por pronóstico de lluvia.
ALTER TABLE "Cancha" ADD COLUMN "garantiaLluvia" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Reserva" ADD COLUMN "canceladaPorLluvia" BOOLEAN NOT NULL DEFAULT false;
