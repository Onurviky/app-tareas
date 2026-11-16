"use client";

// Adaptado de React Bits — CountUp (https://github.com/DavidHDev/react-bits, MIT).
// Único "momento de impacto": los números del resumen de Tareas.
// Comunica que el número es un conteo vivo; cuenta una sola vez, en 500 ms,
// y con movimiento reducido muestra el valor final directamente.
import { useEffect, useRef } from "react";
import { animate, useInView, useReducedMotion } from "motion/react";

export function CountUp({ to, className }: { to: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion();
  const inView = useInView(ref, { once: true });

  useEffect(() => {
    if (!ref.current) return;
    if (reduce || !inView) {
      if (reduce) ref.current.textContent = String(to);
      return;
    }
    const controls = animate(0, to, {
      duration: 0.5,
      ease: [0.2, 0.8, 0.2, 1],
      onUpdate: (v) => {
        if (ref.current) ref.current.textContent = String(Math.round(v));
      },
    });
    return () => controls.stop();
  }, [inView, reduce, to]);

  return (
    <span ref={ref} className={className}>
      {reduce ? to : 0}
    </span>
  );
}
