"use client";

import { motion, useReducedMotion } from "motion/react";

/**
 * Transición entre secciones: la página nueva entra subiendo y aparece (400 ms).
 * Comunica "cambiaste de lugar" (heurística 1). No bloquea: el contenido es
 * usable desde el primer frame. Con movimiento reducido, solo un fundido.
 */
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={{ opacity: 0, y: reduce ? 0 : 16, filter: reduce ? "none" : "blur(6px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      transition={{ duration: 0.4, ease: [0.2, 0.8, 0.2, 1] }}
    >
      {children}
    </motion.div>
  );
}
