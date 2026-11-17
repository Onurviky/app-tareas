"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Camera, Check, Hourglass, Pencil, Play, Trash2, X } from "lucide-react";
import { Button, ButtonLink } from "@/components/kit/button";
import { Alert, Field, inputClass } from "@/components/kit/field";
import { Modal } from "@/components/kit/modal";
import { useToast } from "@/components/kit/toast";
import type { TaskStatus, UserRole } from "@/lib/database.types";
import { deleteTask, reviewTask, startTask } from "../actions";
import dynamic from "next/dynamic";

// Se descarga recién al tocar "Entregar trabajo": la página abre más liviana.
const DeliverForm = dynamic(() => import("./deliver-form").then((m) => m.DeliverForm), {
  loading: () => <p className="text-sm text-ink-soft">Abriendo formulario…</p>,
});

export function TaskActions({
  taskId,
  estado,
  rol,
  userId,
  isAssignee,
  reviewSubmissionId,
}: {
  taskId: string;
  estado: TaskStatus;
  rol: UserRole;
  userId: string;
  isAssignee: boolean;
  reviewSubmissionId: string | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [delivering, setDelivering] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [motivoError, setMotivoError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const run = (key: string, fn: () => Promise<{ ok: boolean; error?: string; message?: string }>, after?: () => void) => {
    setBusy(key);
    startTransition(async () => {
      const res = await fn();
      setBusy(null);
      if (!res.ok) {
        toast(res.error ?? "Algo salió mal.", "error");
        return;
      }
      toast(res.message ?? "Listo.");
      after?.();
      router.refresh();
    });
  };

  // ---- EMPLEADO ----
  if (rol === "empleado") {
    if (!isAssignee) return null;
    if (estado === "en_revision") {
      return (
        <Alert tone="info" title="Entregaste este trabajo">
          Está esperando la revisión de tu encargado. Te vamos a avisar cuando lo apruebe o te pida cambios.
        </Alert>
      );
    }
    if (estado === "aprobada") {
      return (
        <Alert tone="success" title="Trabajo aprobado">
          No tenés que hacer nada más con esta tarea.
        </Alert>
      );
    }
    return (
      <section aria-label="Acciones" className="space-y-4">
        <AnimatePresence initial={false} mode="wait">
          {delivering ? (
            <motion.div
              key="form"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <DeliverForm
                taskId={taskId}
                userId={userId}
                onCancel={() => setDelivering(false)}
                onDone={() => {
                  setDelivering(false);
                  router.refresh();
                }}
              />
            </motion.div>
          ) : (
            <motion.div
              key="buttons"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="flex flex-col gap-3 sm:flex-row"
            >
              <Button size="lg" icon={Camera} onClick={() => setDelivering(true)} className="sm:min-w-56">
                {estado === "rechazada" ? "Volver a entregar" : "Entregar trabajo"}
              </Button>
              {estado === "pendiente" && (
                <Button
                  size="lg"
                  variant="secondary"
                  icon={Play}
                  loading={busy === "start" && pending}
                  loadingText="Guardando…"
                  onClick={() => run("start", () => startTask(taskId))}
                >
                  Marcar en progreso
                </Button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </section>
    );
  }

  // ---- ENCARGADO / JEFE ----
  const submitReject = () => {
    if (motivo.trim().length < 5) {
      setMotivoError("Escribí qué falta o qué hay que corregir (mínimo 5 caracteres).");
      return;
    }
    run(
      "reject",
      () => reviewTask({ submissionId: reviewSubmissionId!, taskId, resultado: "rechazada", motivo }),
      () => {
        setRejecting(false);
        setMotivo("");
      },
    );
  };

  return (
    <section aria-label="Acciones" className="space-y-4">
      {reviewSubmissionId && (
        <div className="rounded-card glass p-4">
          <AnimatePresence initial={false} mode="wait">
            {rejecting ? (
              <motion.div
                key="reject"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="space-y-4"
              >
                <Field
                  label="¿Por qué la rechazás?"
                  help="El empleado lo va a ver arriba de todo en la tarea. Sé concreto: qué falta o qué corregir."
                  error={motivoError}
                >
                  {(a11y) => (
                    <textarea
                      {...a11y}
                      data-autofocus
                      autoFocus
                      rows={3}
                      value={motivo}
                      onChange={(e) => {
                        setMotivo(e.target.value);
                        if (motivoError && e.target.value.trim().length >= 5) setMotivoError(null);
                      }}
                      className={`${inputClass} py-2`}
                      placeholder="Ej.: falta la foto del tablero cerrado con el precinto."
                    />
                  )}
                </Field>
                <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                  <Button variant="secondary" icon={X} onClick={() => setRejecting(false)} disabled={pending}>
                    Cancelar
                  </Button>
                  <Button
                    variant="danger"
                    icon={X}
                    onClick={submitReject}
                    loading={busy === "reject" && pending}
                    loadingText="Rechazando…"
                  >
                    Rechazar entrega
                  </Button>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="decide"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="flex flex-col gap-3 sm:flex-row"
              >
                <Button
                  size="lg"
                  variant="success"
                  icon={Check}
                  className="sm:min-w-48"
                  loading={busy === "approve" && pending}
                  loadingText="Aprobando…"
                  onClick={() =>
                    run("approve", () => reviewTask({ submissionId: reviewSubmissionId, taskId, resultado: "aprobada" }))
                  }
                >
                  Aprobar
                </Button>
                <Button size="lg" variant="danger" icon={X} onClick={() => setRejecting(true)} disabled={pending}>
                  Rechazar…
                </Button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {estado === "aprobada" && (
        <Alert tone="success" title="Tarea terminada">
          La entrega fue aprobada.
        </Alert>
      )}
      {estado !== "en_revision" && estado !== "aprobada" && (
        <p className="flex items-center gap-2 text-sm text-ink-soft">
          <Hourglass className="size-5" aria-hidden />
          Esperando que el empleado {estado === "rechazada" ? "corrija y vuelva a entregar" : "entregue el trabajo"}.
        </p>
      )}

      <div className="flex flex-wrap gap-3 border-t border-line pt-4">
        <ButtonLink href={`/asignar?editar=${taskId}`} variant="secondary" icon={Pencil}>
          Editar tarea
        </ButtonLink>
        {rol === "jefe" && (
          <Button variant="ghost" icon={Trash2} onClick={() => setConfirmDelete(true)} className="text-danger">
            Eliminar
          </Button>
        )}
      </div>

      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="¿Eliminar esta tarea?"
        description="Se borran también sus entregas, fotos y su historial. No se puede deshacer."
      >
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => setConfirmDelete(false)} disabled={pending}>
            Cancelar
          </Button>
          <Button
            variant="danger"
            icon={Trash2}
            loading={busy === "delete" && pending}
            loadingText="Eliminando…"
            onClick={() =>
              run("delete", () => deleteTask(taskId), () => {
                setConfirmDelete(false);
                router.push("/tareas");
              })
            }
          >
            Sí, eliminar
          </Button>
        </div>
      </Modal>
    </section>
  );
}

