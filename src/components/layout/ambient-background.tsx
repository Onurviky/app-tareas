"use client";

// Fondo de luces suaves (azul y celeste YPF) que le da profundidad al vidrio.
// Adaptado de la idea de "Aurora" de React Bits (MIT), hecho con Motion.
// Se mueve muy lento y nunca tapa el contenido; con movimiento reducido queda quieto.
import { motion, useReducedMotion } from "motion/react";

// Opacidades máximas calculadas para que el texto sobre vidrio siga en AA.
const ORBS = [
  { color: "rgb(0 99 190 / 0.7)", size: "60vmax", top: "-22vmax", left: "-15vmax", path: { x: [0, 80, -40, 0], y: [0, 60, 30, 0] } },
  { color: "rgb(4 81 221 / 0.55)", size: "38vmax", top: "-18vmax", left: "45vw", path: { x: [0, -70, 40, 0], y: [0, 30, -10, 0] } },
  { color: "rgb(0 99 190 / 0.7)", size: "46vmax", top: "22vh", left: "24vw", core: true, path: { x: [0, 60, -50, 0], y: [0, -40, 30, 0] } },
  { color: "rgb(125 202 232 / 0.3)", size: "40vmax", top: "45vh", left: "68vw", path: { x: [0, -90, 20, 0], y: [0, -50, 40, 0] } },
  { color: "rgb(4 81 221 / 0.45)", size: "50vmax", top: "72vh", left: "-12vw", path: { x: [0, 60, 100, 0], y: [0, -40, 20, 0] } },
];

export function AmbientBackground() {
  const reduce = useReducedMotion();
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-canvas">
      {ORBS.map((o, i) => (
        <motion.div
          key={i}
          className="absolute rounded-full"
          style={{
            width: o.size,
            height: o.size,
            top: o.top,
            left: o.left,
            background:
              "core" in o
                ? `radial-gradient(circle, ${o.color} 0%, ${o.color} 22%, transparent 68%)`
                : `radial-gradient(closest-side, ${o.color}, transparent)`,
            filter: "core" in o ? "blur(24px)" : "blur(40px)",
          }}
          animate={reduce ? undefined : o.path}
          transition={{ duration: 28 + i * 6, repeat: Infinity, ease: "easeInOut" }}
        />
      ))}
      {/* Viñeta: oscurece los bordes para que el texto siempre tenga buen contraste */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_30%,rgb(10_18_32/0.5)_100%)]" />
    </div>
  );
}
