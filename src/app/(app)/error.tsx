"use client";

import { RotateCcw } from "lucide-react";
import { Button, ButtonLink } from "@/components/kit/button";
import { Alert } from "@/components/kit/field";

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-md space-y-6 py-12">
      <Alert title="Algo salió mal al cargar esta página">
        Puede ser un problema de conexión. Probá de nuevo; si sigue pasando, avisale a tu jefe.
      </Alert>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button icon={RotateCcw} onClick={reset}>
          Reintentar
        </Button>
        <ButtonLink href="/tareas" variant="secondary">
          Volver a Tareas
        </ButtonLink>
      </div>
    </div>
  );
}
