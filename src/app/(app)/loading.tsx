"use client";

import { motion, useReducedMotion } from "motion/react";

// Esqueleto mientras carga cualquier sección (heurística 1: el sistema muestra que está trabajando).
// Con movimiento reducido queda fijo: el texto "Cargando…" ya comunica el estado.
export default function Loading() {
  const reduce = useReducedMotion();
  return (
    <div role="status" aria-live="polite" className="space-y-6">
      <span className="sr-only">Cargando…</span>
      {[0.5, 1, 1, 1].map((w, i) => (
        <motion.div
          key={i}
          className="rounded-card bg-line"
          style={{ height: i === 0 ? 40 : 88, width: `${w * 100}%` }}
          animate={reduce ? { opacity: 0.7 } : { opacity: [0.5, 1, 0.5] }}
          transition={reduce ? { duration: 0 } : { duration: 1.2, repeat: Infinity, delay: i * 0.1 }}
        />
      ))}
    </div>
  );
}
