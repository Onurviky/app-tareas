import { TERMS_UPDATED_LABEL, TERMS_VERSION } from "@/lib/legal";

/**
 * Texto de los Términos y condiciones. Es un MODELO de partida: hacelo revisar
 * por un abogado antes de usarlo con clientes reales (sobre todo las
 * secciones de datos personales, Ley 25.326, y de responsabilidad).
 */
export function TermsContent() {
  return (
    <div className="rich-text">
      <p className="text-sm text-ink-faint">
        Versión {TERMS_VERSION} · Última actualización: {TERMS_UPDATED_LABEL}
      </p>

      <h2>1. Qué es Tareas</h2>
      <p>
        Tareas es una aplicación para organizar el trabajo de empresas y sus estaciones: asignar tareas, entregarlas con
        fotos, revisarlas, compartir archivos y avisos. Al crear una cuenta o usar la aplicación aceptás estos términos.
      </p>

      <h2>2. Cuentas y acceso</h2>
      <ul>
        <li>Cada persona usa su propia cuenta. No compartas tu contraseña.</li>
        <li>El dueño de la empresa decide quién entra, con qué rol y en qué estación, y puede dar de baja cuentas.</li>
        <li>Sos responsable de lo que se haga con tu cuenta. Si creés que alguien más la usó, cambiá tu contraseña y avisale a tu jefe.</li>
      </ul>

      <h2>3. Uso correcto</h2>
      <ul>
        <li>Usá la aplicación solo para tareas de trabajo de tu empresa.</li>
        <li>No subas contenido ilegal, ofensivo, ni datos personales de terceros que no sean necesarios para el trabajo.</li>
        <li>Las fotos de las entregas tienen que mostrar el trabajo realizado; no subas imágenes de personas sin su consentimiento.</li>
      </ul>

      <h2>4. Datos personales</h2>
      <p>
        Guardamos los datos necesarios para que la aplicación funcione: nombre, email, teléfono, rol, estación, las tareas,
        entregas, fotos, archivos y el historial de cambios. Los usa la empresa para la que trabajás y no se venden ni se
        comparten con terceros, salvo los proveedores que hacen funcionar el servicio (alojamiento, base de datos y envío
        de emails) o cuando lo exija la ley.
      </p>
      <p>
        Podés pedir acceso, corrección o eliminación de tus datos a tu empresa, que es la responsable de la base de datos,
        en los términos de la Ley 25.326 de Protección de Datos Personales. La Agencia de Acceso a la Información Pública es
        el órgano de control de esa ley.
      </p>

      <h2>5. Avisos</h2>
      <p>
        La aplicación te manda avisos sobre tus tareas dentro de la app y, si no lo desactivás en Notificaciones, por email.
      </p>

      <h2>6. Disponibilidad y responsabilidad</h2>
      <p>
        Hacemos lo posible para que el servicio funcione sin interrupciones, pero puede haber cortes por mantenimiento o
        problemas técnicos. La aplicación es una herramienta de organización: las decisiones sobre el trabajo y su
        seguridad siguen siendo responsabilidad de la empresa y de cada persona.
      </p>

      <h2>7. Cambios en estos términos</h2>
      <p>
        Si cambiamos estos términos, te los vamos a mostrar al entrar y vas a tener que aceptarlos de nuevo para seguir
        usando la aplicación.
      </p>
    </div>
  );
}
