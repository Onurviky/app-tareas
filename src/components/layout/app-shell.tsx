"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { motion } from "motion/react";
import { Building2, ClipboardPlus, CircleHelp, Library, ListChecks, LogOut, ScrollText, Users } from "lucide-react";
import { RegulationGate } from "@/components/layout/regulation-gate";
import { logout } from "@/app/login/actions";
import { Modal } from "@/components/kit/modal";
import { Logo } from "@/components/layout/logo";
import { NotificationBell, type BellItem } from "@/components/layout/notification-bell";
import { StationSwitcher } from "@/components/layout/station-switcher";
import type { UserRole } from "@/lib/database.types";
import type { ActiveStation, CompanyWithStations } from "@/lib/estacion";
import { initials, ROLE_LABEL } from "@/lib/tasks";
import { cn } from "@/lib/utils";

type NavItem = { href: string; label: string; icon: typeof ListChecks; key: string; roles: UserRole[] };

const NAV: NavItem[] = [
  { href: "/tareas", label: "Tareas", icon: ListChecks, key: "t", roles: ["jefe", "encargado", "empleado"] },
  { href: "/asignar", label: "Asignar", icon: ClipboardPlus, key: "a", roles: ["jefe", "encargado"] },
  { href: "/biblioteca", label: "Biblioteca", icon: Library, key: "b", roles: ["jefe", "encargado"] },
  { href: "/personas", label: "Personas", icon: Users, key: "p", roles: ["jefe"] },
  { href: "/empresas", label: "Empresas", icon: Building2, key: "e", roles: ["jefe"] },
  { href: "/reglamento", label: "Reglamento", icon: ScrollText, key: "r", roles: ["jefe", "encargado", "empleado"] },
];

function isTyping(el: EventTarget | null) {
  const t = el as HTMLElement | null;
  return !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
}

export function AppShell({
  userId,
  nombre,
  rol,
  orgNombre,
  estacion,
  empresas,
  avisos,
  reglamentoPendiente,
  children,
}: {
  /** Empleado con una versión del reglamento sin confirmar: se bloquea la app. */
  reglamentoPendiente: boolean;
  userId: string;
  /** Campanita: últimos avisos y cantidad sin leer. */
  avisos: { items: BellItem[]; unread: number };
  nombre: string;
  rol: UserRole;
  orgNombre: string | null;
  estacion: ActiveStation | null;
  /** Solo para el dueño: alimenta el selector de empresa/estación. */
  empresas: CompanyWithStations[] | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [helpOpen, setHelpOpen] = useState(false);
  const items = NAV.filter((n) => n.roles.includes(rol));
  const closeHelp = useCallback(() => setHelpOpen(false), []);

  // Atajos de teclado: una tecla = una sección. "?" abre la ayuda.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (e.key === "?") {
        e.preventDefault();
        setHelpOpen(true);
        return;
      }
      const item = items.find((n) => n.key === e.key.toLowerCase());
      if (item) {
        e.preventDefault();
        router.push(item.href);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [items, router]);

  const active = (href: string) => pathname === href || pathname.startsWith(href + "/");

  return (
    <div className="min-h-dvh pb-24 sm:pb-0">
      <header className="glass-bar sticky top-0 z-30 border-b">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 sm:px-6 lg:gap-6">
          <Link href="/tareas" className="flex shrink-0 items-center gap-2 text-ink">
            <Logo className="size-8 shrink-0 drop-shadow-[0_4px_12px_rgb(31_111_229/0.5)]" />
            <span className="flex flex-col leading-none">
              <span className="font-display text-lg font-bold tracking-[0.01em]">Tareas</span>
              <span className="mt-0.5 max-w-40 truncate text-[10px] font-semibold tracking-[0.14em] text-accent-text uppercase">
                {empresas ? "Dueño" : estacion ? `${estacion.empresaNombre} · ${estacion.nombre}` : (orgNombre ?? "Sin empresa")}
              </span>
            </span>
          </Link>

          <nav aria-label="Secciones" className="hidden h-full items-stretch sm:flex">
            {items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active(item.href) ? "page" : undefined}
                aria-keyshortcuts={item.key}
                aria-label={item.label}
                title={`${item.label} (tecla ${item.key.toUpperCase()})`}
                className={cn(
                  "relative flex items-center gap-1.5 px-3 text-sm font-semibold xl:px-2.5",
                  active(item.href) ? "text-accent-text" : "text-ink-soft hover:text-ink",
                )}
              >
                <item.icon className="size-5 xl:size-4" aria-hidden />
                {/* Con muchas secciones, en pantallas medianas solo íconos (el nombre va en title/aria-label). */}
                <span className={items.length > 4 ? "hidden xl:inline" : "hidden md:inline"}>{item.label}</span>
                {active(item.href) && (
                  <motion.span
                    layoutId="nav-underline"
                    className="absolute inset-x-2 bottom-0 h-0.5 rounded-t-full bg-accent-text"
                    transition={{ duration: 0.25, ease: [0.2, 0.8, 0.2, 1] }}
                  />
                )}
              </Link>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-1">
            <NotificationBell userId={userId} unread={avisos.unread} items={avisos.items} />
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              aria-keyshortcuts="?"
              aria-label="Ayuda"
              title="Ayuda (tecla ?)"
              className="inline-flex size-10 items-center justify-center rounded-field text-ink-muted hover:bg-subtle"
            >
              <CircleHelp className="size-5" aria-hidden />
            </button>
            <span
              title={`${nombre} · ${ROLE_LABEL[rol]}`}
              className="mx-1 hidden size-8 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent-text md:flex"
            >
              <span aria-hidden>{initials(nombre)}</span>
              <span className="sr-only">
                {nombre}, {ROLE_LABEL[rol]}
              </span>
            </span>
            <form action={logout}>
              <button
                type="submit"
                className="inline-flex h-10 items-center gap-1.5 rounded-field border border-line-strong px-3 text-sm font-medium text-ink hover:bg-subtle"
              >
                <LogOut className="size-4" aria-hidden />
                Salir
              </button>
            </form>
          </div>
        </div>
        {/* Selector del dueño: fila compacta propia, siempre visible. */}
        {empresas && (
          <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 pb-2 sm:px-6">
            <span className="hidden text-xs text-ink-soft sm:inline">Trabajando en</span>
            <StationSwitcher estacion={estacion} empresas={empresas} />
          </div>
        )}
      </header>

      <main id="contenido" className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {children}
      </main>

      {/* Navegación inferior en el celular: siempre visible, con texto. */}
      <nav
        aria-label="Secciones"
        className="fixed inset-x-0 bottom-0 z-30 glass-bar border-t pb-[env(safe-area-inset-bottom)] sm:hidden"
      >
        <ul className="flex">
          {items.map((item) => (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                aria-current={active(item.href) ? "page" : undefined}
                className={cn(
                  "relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium",
                  active(item.href) ? "text-accent-text" : "text-ink-soft",
                )}
              >
                {active(item.href) && (
                  <motion.span
                    layoutId="nav-pill"
                    className="absolute top-0 h-1 w-12 rounded-b-full bg-accent-text"
                    transition={{ duration: 0.25 }}
                  />
                )}
                <item.icon className="size-5" aria-hidden />
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <RegulationGate pending={reglamentoPendiente} />

      <Modal open={helpOpen} onClose={closeHelp} title="Ayuda" description="Cómo usar la app y atajos de teclado.">
        <div className="space-y-6 text-sm text-ink-muted">
          <section>
            <h3 className="mb-2 font-semibold text-ink">Atajos</h3>
            <ul className="space-y-1.5">
              {items.map((i) => (
                <li key={i.key} className="flex justify-between">
                  <span>Ir a {i.label}</span>
                  <kbd className="rounded border border-line-strong bg-subtle px-2 font-mono text-xs">{i.key.toUpperCase()}</kbd>
                </li>
              ))}
              <li className="flex justify-between">
                <span>Buscar en la lista</span>
                <kbd className="rounded border border-line-strong bg-subtle px-2 font-mono text-xs">/</kbd>
              </li>
              <li className="flex justify-between">
                <span>Abrir esta ayuda</span>
                <kbd className="rounded border border-line-strong bg-subtle px-2 font-mono text-xs">?</kbd>
              </li>
            </ul>
          </section>
          <section className="space-y-2">
            <h3 className="font-semibold text-ink">Preguntas frecuentes</h3>
            <p>
              <strong>¿Cómo entrego una tarea?</strong> Abrila desde Tareas, tocá «Entregar trabajo», subí entre 1 y 5
              fotos y contá qué hiciste.
            </p>
            <p>
              <strong>Me rechazaron una tarea, ¿qué hago?</strong> El motivo aparece arriba de todo en la tarea.
              Corregí lo que te piden y volvé a entregarla.
            </p>
            {rol !== "empleado" && (
              <p>
                <strong>¿Cómo reviso un trabajo?</strong> En Tareas, el grupo «Para revisar» tiene las entregas
                pendientes. Abrí una, mirá las fotos y elegí Aprobar o Rechazar (con motivo).
              </p>
            )}
            {rol === "jefe" && (
              <p>
                <strong>¿Cómo doy de alta a alguien?</strong> En Personas, «Agregar persona». La app te muestra una
                contraseña temporal para que se la pases. Queda en la estación en la que estás trabajando.
              </p>
            )}
            {rol === "jefe" && (
              <p>
                <strong>¿Cómo cambio de estación?</strong> Con el selector «Trabajando en», arriba de todo. Tareas,
                Asignar y Personas muestran solo la estación elegida. Las empresas y estaciones se crean y editan en
                Empresas.
              </p>
            )}
          </section>
        </div>
      </Modal>
    </div>
  );
}
