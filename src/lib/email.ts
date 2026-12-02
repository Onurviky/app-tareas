import "server-only";
import { headers } from "next/headers";

/**
 * Correos transaccionales con Resend (https://resend.com).
 * Se activan solo si están RESEND_API_KEY y EMAIL_FROM; sin ellas la app
 * funciona igual, sin confirmar emails ni "Olvidé mi contraseña".
 * Resend exige un dominio verificado para enviar a cualquier destinatario.
 */
export function emailHabilitado() {
  return !!process.env.RESEND_API_KEY && !!process.env.EMAIL_FROM;
}

/** URL pública de la app para armar los links (NEXT_PUBLIC_SITE_URL o el host del pedido). */
export async function siteUrl() {
  const fixed = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");
  if (fixed) return fixed;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

function escape(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Plantilla simple y legible en cualquier cliente de correo. */
function plantilla({ titulo, saludo, cuerpo, boton, link, pie }: { titulo: string; saludo: string; cuerpo: string; boton: string; link: string; pie: string }) {
  return `<!doctype html><html lang="es"><body style="margin:0;background:#0a1220;font-family:Arial,Helvetica,sans-serif;color:#eef2f8">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#111b2d;border:1px solid #22314d;border-radius:16px;padding:32px">
<tr><td style="font-size:22px;font-weight:bold;padding-bottom:16px">${escape(titulo)}</td></tr>
<tr><td style="font-size:15px;line-height:1.6;color:#c9d2e0;padding-bottom:8px">${escape(saludo)}</td></tr>
<tr><td style="font-size:15px;line-height:1.6;color:#c9d2e0;padding-bottom:24px">${escape(cuerpo)}</td></tr>
<tr><td style="padding-bottom:24px"><a href="${escape(link)}" style="display:inline-block;background:#0063be;color:#ffffff;text-decoration:none;font-weight:bold;padding:14px 24px;border-radius:8px">${escape(boton)}</a></td></tr>
<tr><td style="font-size:13px;line-height:1.5;color:#a4b0c4">${escape(pie)}<br><br>Si el botón no funciona, copiá este link en el navegador:<br><span style="word-break:break-all;color:#7dcae8">${escape(link)}</span></td></tr>
</table></td></tr></table></body></html>`;
}

async function enviar(to: string, subject: string, html: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, html }),
  });
  if (!res.ok) {
    const detalle = await res.text().catch(() => "");
    console.error("[email] Resend respondió", res.status, detalle.slice(0, 300));
    throw new Error("No pudimos enviar el email. Probá de nuevo en unos minutos.");
  }
}

export async function enviarConfirmacion(to: string, nombre: string, link: string, empresa: string) {
  await enviar(
    to,
    "Confirmá tu email para entrar a Tareas",
    plantilla({
      titulo: "Confirmá tu email",
      saludo: `Hola ${nombre}:`,
      cuerpo: `Para terminar de entrar a ${empresa} en Tareas, confirmá que este email es tuyo.`,
      boton: "Confirmar mi email",
      link,
      pie: "El link vence en 24 horas. Si no fuiste vos, ignorá este correo.",
    }),
  );
}

export async function enviarRecuperacion(to: string, link: string) {
  await enviar(
    to,
    "Elegí una contraseña nueva para Tareas",
    plantilla({
      titulo: "Contraseña nueva",
      saludo: "Hola:",
      cuerpo: "Pediste cambiar tu contraseña de Tareas. Tocá el botón para elegir una nueva.",
      boton: "Elegir contraseña nueva",
      link,
      pie: "El link vence en 1 hora y sirve una sola vez. Si no lo pediste, ignorá este correo: tu contraseña sigue igual.",
    }),
  );
}

/** Aviso de la app (tarea asignada, por vencer, para revisar…) con link directo a la tarea. */
export async function enviarAviso(to: string, aviso: { nombre: string; titulo: string; cuerpo: string; link: string }) {
  await enviar(
    to,
    aviso.titulo,
    plantilla({
      titulo: aviso.titulo,
      saludo: `Hola ${aviso.nombre}:`,
      cuerpo: aviso.cuerpo || "Tenés una novedad en Tareas.",
      boton: "Ver la tarea",
      link: aviso.link,
      pie: "Podés dejar de recibir estos correos desde Notificaciones, en la app. Los avisos siguen apareciendo en la campanita.",
    }),
  );
}
