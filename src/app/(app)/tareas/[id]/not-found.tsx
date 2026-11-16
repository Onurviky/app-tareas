import { SearchX } from "lucide-react";
import { ButtonLink } from "@/components/kit/button";
import { EmptyState } from "@/components/kit/task-bits";

export default function TaskNotFound() {
  return (
    <div className="space-y-6 py-8">
      <EmptyState icon={SearchX} title="No encontramos esta tarea">
        Puede que la hayan eliminado o que no esté asignada a vos o a tu equipo.
      </EmptyState>
      <div className="flex justify-center">
        <ButtonLink href="/tareas">Volver a Tareas</ButtonLink>
      </div>
    </div>
  );
}
