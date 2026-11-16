"use client";

import { MotionConfig } from "motion/react";
import { ToastProvider } from "@/components/kit/toast";

export function Providers({ children }: { children: React.ReactNode }) {
  // reducedMotion="user": si el sistema pide menos movimiento, Motion
  // desactiva desplazamientos y escalas y deja solo cambios de opacidad.
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>{children}</ToastProvider>
    </MotionConfig>
  );
}
