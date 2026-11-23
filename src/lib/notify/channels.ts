import "server-only";
import { emailHabilitado, enviarAviso } from "@/lib/email";

/**
 * Canales de envío de avisos. La base encola un envío por canal en
 * notification_deliveries; la ruta /api/cron/notificaciones los toma y los
 * manda con el canal que corresponda.
 *
 * Para sumar WhatsApp (o push): implementar send() del canal y activarlo
 * (enabled). Los avisos ya se encolan para quien tenga el canal prendido
 * en notification_preferences.
 */
export type Delivery = {
  delivery_id: number;
  intentos: number;
  email: string | null;
  nombre: string | null;
  telefono: string | null;
  tipo: string;
  titulo: string;
  cuerpo: string;
  task_id: string | null;
};

export type SendResult = { estado: "enviado" | "omitido" | "error"; error?: string };

export type Channel = {
  canal: "email" | "push" | "whatsapp";
  /** Si está desactivado, los envíos de este canal se marcan como omitidos. */
  enabled: () => boolean;
  send: (d: Delivery, ctx: { siteUrl: string }) => Promise<SendResult>;
};

const linkTo = (d: Delivery, siteUrl: string) => (d.task_id ? `${siteUrl}/tareas/${d.task_id}` : `${siteUrl}/notificaciones`);

const email: Channel = {
  canal: "email",
  enabled: emailHabilitado,
  async send(d, { siteUrl }) {
    if (!d.email) return { estado: "omitido", error: "La persona no tiene email" };
    try {
      await enviarAviso(d.email, { nombre: d.nombre ?? "", titulo: d.titulo, cuerpo: d.cuerpo, link: linkTo(d, siteUrl) });
      return { estado: "enviado" };
    } catch (e) {
      return { estado: "error", error: (e as Error).message };
    }
  },
};

// Preparado para después: mismo contrato que el email.
const whatsapp: Channel = {
  canal: "whatsapp",
  enabled: () => false,
  async send() {
    return { estado: "omitido", error: "WhatsApp todavía no está configurado" };
  },
};

const push: Channel = {
  canal: "push",
  enabled: () => false,
  async send() {
    return { estado: "omitido", error: "Push web todavía no está configurado" };
  },
};

export const CHANNELS: Channel[] = [email, whatsapp, push];
