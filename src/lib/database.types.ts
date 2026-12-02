// Tipos del esquema de Supabase (equivalente a `supabase gen types typescript`).
// Si cambiás el SQL, regenerá con:
//   npx supabase gen types typescript --project-id <id> > src/lib/database.types.ts

export type UserRole = "jefe" | "encargado" | "empleado";
export type TaskPriority = "baja" | "media" | "alta" | "urgente";
export type TaskStatus = "pendiente" | "en_progreso" | "en_revision" | "aprobada" | "rechazada";
export type ReviewResult = "aprobada" | "rechazada";

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Organization = {
  id: string;
  nombre: string;
  slug: string;
  activo: boolean;
  created_at: string;
};

export type Company = {
  id: string;
  org_id: string;
  owner_id: string | null;
  nombre: string;
  telefono: string | null;
  direccion: string | null;
  timezone: string;
  created_at: string;
};

export type Station = {
  id: string;
  company_id: string;
  nombre: string;
  telefono: string | null;
  direccion: string | null;
  codigo_union: string; // solo legible con service_role (los usuarios usan get_codigo_union)
  union_activa: boolean;
  created_at: string;
};

export type RegistroIntento = {
  id: number;
  ip: string;
  tipo: "crear_empresa" | "unirse" | "recuperar";
  exito: boolean;
  created_at: string;
};

export type Profile = {
  id: string;
  org_id: string | null;
  station_id: string | null;
  nombre: string;
  email: string;
  telefono: string | null;
  /** Versión de los términos aceptada (migración 0012) y cuándo. */
  terminos_version?: string | null;
  terminos_aceptados_at?: string | null;
  rol: UserRole;
  encargado_id: string | null;
  activo: boolean;
  created_at: string;
};

export type Task = {
  id: string;
  org_id: string;
  station_id: string;
  titulo: string;
  descripcion: string;
  prioridad: TaskPriority;
  fecha_limite: string | null;
  ubicacion: string | null;
  estado: TaskStatus;
  creado_por: string;
  asignado_a: string;
  template_id: string | null;
  fecha_ocurrencia: string | null; // YYYY-MM-DD
  created_at: string;
  updated_at: string;
};

export type TaskFrequency = "diaria" | "semanal" | "mensual" | "cada_x_dias";

export type TaskTemplate = {
  id: string;
  org_id: string;
  station_id: string;
  creado_por: string;
  asignado_a: string;
  titulo: string;
  descripcion: string;
  prioridad: TaskPriority;
  ubicacion: string | null;
  frecuencia: TaskFrequency;
  dias_semana: number[] | null; // 1 = lunes … 7 = domingo
  dia_mes: number | null;
  intervalo_dias: number | null;
  hora_limite: string; // HH:MM:SS
  fecha_inicio: string; // YYYY-MM-DD
  fecha_fin: string | null;
  pausada: boolean;
  ultima_generada: string | null;
  created_at: string;
  updated_at: string;
};

export type FileFolder = {
  id: string;
  station_id: string;
  parent_id: string | null;
  nombre: string;
  creado_por: string | null;
  created_at: string;
};

export type StoredFile = {
  id: string;
  station_id: string;
  folder_id: string | null;
  nombre: string;
  storage_path: string;
  tipo: string; // MIME
  tamano: number; // bytes
  subido_por: string | null;
  en_biblioteca: boolean;
  created_at: string;
  updated_at: string;
};

export type CompanyRegulation = {
  company_id: string;
  contenido_html: string;
  pdf_path: string | null;
  pdf_nombre: string | null;
  version: number;
  updated_by: string | null;
  updated_at: string;
};

export type RegulationAcknowledgement = { company_id: string; user_id: string; version: number; confirmado_at: string };

export type NotificationType =
  | "tarea_asignada"
  | "tarea_creada"
  | "tarea_reasignada"
  | "entrega_para_revisar"
  | "entrega_aprobada"
  | "entrega_rechazada"
  | "tarea_por_vencer"
  | "tarea_vencida";

export type AppNotification = {
  id: string;
  user_id: string;
  station_id: string | null;
  task_id: string | null;
  tipo: NotificationType;
  titulo: string;
  cuerpo: string;
  leida_at: string | null;
  created_at: string;
};

export type NotificationPreferences = {
  user_id: string;
  email: boolean;
  push: boolean;
  whatsapp: boolean;
  updated_at: string;
};

export type TaskAttachment = { task_id: string; file_id: string; agregado_por: string | null; created_at: string };
export type TemplateAttachment = { template_id: string; file_id: string; created_at: string };

export type TaskSubmission = {
  id: string;
  task_id: string;
  empleado_id: string;
  comentario: string;
  created_at: string;
};

export type SubmissionPhoto = {
  id: string;
  submission_id: string;
  storage_path: string;
  created_at: string;
};

export type TaskReview = {
  id: string;
  submission_id: string;
  revisor_id: string;
  resultado: ReviewResult;
  motivo: string | null;
  created_at: string;
};

export type TaskHistory = {
  id: number;
  task_id: string;
  usuario_id: string | null;
  accion: string;
  detalle: Json;
  created_at: string;
};

export type TaskDetail = {
  task: Task;
  submissions: (Pick<TaskSubmission, "id" | "empleado_id" | "comentario" | "created_at"> & {
    photos: Pick<SubmissionPhoto, "id" | "storage_path" | "created_at">[];
    review: TaskReview | null;
  })[];
  history: TaskHistory[];
  names: Record<string, string>;
};

type Table<Row, Insert = Partial<Row>, Update = Partial<Row>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      organizations: Table<
        Organization,
        Pick<Organization, "nombre" | "slug"> & Partial<Pick<Organization, "activo">>
      >;
      companies: Table<
        Company,
        Pick<Company, "nombre"> & Partial<Pick<Company, "org_id" | "owner_id" | "telefono" | "direccion" | "timezone">>
      >;
      stations: Table<
        Station,
        Pick<Station, "company_id" | "nombre"> & Partial<Pick<Station, "telefono" | "direccion" | "codigo_union" | "union_activa">>
      >;
      registro_intentos: Table<RegistroIntento, Pick<RegistroIntento, "ip" | "tipo"> & Partial<Pick<RegistroIntento, "exito">>>;
      profiles: Table<
        Profile,
        Omit<Profile, "created_at" | "activo" | "encargado_id" | "org_id" | "station_id" | "telefono"> &
          Partial<Pick<Profile, "activo" | "encargado_id" | "org_id" | "station_id" | "telefono">>
      >;
      tasks: Table<
        Task,
        Pick<Task, "titulo" | "creado_por" | "asignado_a"> &
          Partial<Omit<Task, "id" | "created_at" | "updated_at" | "estado" | "org_id" | "station_id" | "template_id" | "fecha_ocurrencia">> & {
            template_id?: string | null;
            fecha_ocurrencia?: string | null;
            org_id?: string;
            station_id?: string;
            estado?: Task["estado"];
          }
      >;
      task_templates: Table<
        TaskTemplate,
        Pick<TaskTemplate, "titulo" | "creado_por" | "asignado_a" | "frecuencia" | "fecha_inicio"> &
          Partial<
            Pick<
              TaskTemplate,
              | "org_id"
              | "station_id"
              | "descripcion"
              | "prioridad"
              | "ubicacion"
              | "dias_semana"
              | "dia_mes"
              | "intervalo_dias"
              | "hora_limite"
              | "fecha_fin"
              | "pausada"
            >
          >
      >;
      file_folders: Table<FileFolder, Pick<FileFolder, "station_id" | "nombre"> & Partial<Pick<FileFolder, "parent_id">>>;
      files: Table<
        StoredFile,
        Pick<StoredFile, "station_id" | "nombre" | "storage_path" | "tipo" | "tamano"> &
          Partial<Pick<StoredFile, "folder_id" | "en_biblioteca">>
      >;
      task_attachments: Table<TaskAttachment, Pick<TaskAttachment, "task_id" | "file_id">>;
      template_attachments: Table<TemplateAttachment, Pick<TemplateAttachment, "template_id" | "file_id">>;
      company_regulations: Table<
        CompanyRegulation,
        Pick<CompanyRegulation, "company_id"> & Partial<Pick<CompanyRegulation, "contenido_html" | "pdf_path" | "pdf_nombre">>
      >;
      regulation_acknowledgements: Table<RegulationAcknowledgement, never, never>;
      notifications: Table<AppNotification, never, Pick<AppNotification, "leida_at">>;
      notification_preferences: Table<
        NotificationPreferences,
        Pick<NotificationPreferences, "user_id"> & Partial<Pick<NotificationPreferences, "email" | "push" | "whatsapp">>
      >;
      task_submissions: Table<TaskSubmission>;
      submission_photos: Table<SubmissionPhoto>;
      task_reviews: Table<TaskReview>;
      task_history: Table<TaskHistory>;
    };
    Views: { [_ in never]: never };
    Functions: {
      start_task: { Args: { p_task: string }; Returns: Task };
      get_task_detail: { Args: { p_task: string }; Returns: TaskDetail | null };
      get_codigo_union: { Args: { p_station: string }; Returns: { codigo: string; activo: boolean }[] };
      regenerar_codigo_union: { Args: { p_station: string }; Returns: string };
      set_union_activa: { Args: { p_station: string; p_activa: boolean }; Returns: boolean };
      submit_task: { Args: { p_task: string; p_comentario: string; p_paths: string[] }; Returns: string };
      review_submission: {
        Args: { p_submission: string; p_resultado: ReviewResult; p_motivo?: string | null };
        Returns: Task;
      };
      current_user_role: { Args: Record<string, never>; Returns: UserRole | null };
      generate_template_now: { Args: { p_template: string }; Returns: number };
      delete_task_template: { Args: { p_template: string }; Returns: number };
      generate_recurring_tasks: { Args: Record<string, never>; Returns: number };
      delete_file: { Args: { p_file: string }; Returns: string | null };
      claim_notification_deliveries: {
        Args: { p_canal: string; p_limit?: number };
        Returns: {
          delivery_id: number;
          intentos: number;
          email: string | null;
          nombre: string | null;
          telefono: string | null;
          tipo: string;
          titulo: string;
          cuerpo: string;
          task_id: string | null;
        }[];
      };
      finish_notification_delivery: { Args: { p_id: number; p_estado: string; p_error?: string | null }; Returns: undefined };
      check_due_tasks: { Args: Record<string, never>; Returns: number };
      accept_terms: { Args: { p_version: string }; Returns: string };
      confirm_regulation: { Args: { p_company: string }; Returns: number };
      pending_regulation: { Args: Record<string, never>; Returns: { company_id: string; version: number }[] };
    };
    Enums: {
      user_role: UserRole;
      task_priority: TaskPriority;
      task_status: TaskStatus;
      review_result: ReviewResult;
      task_frequency: TaskFrequency;
    };
    CompositeTypes: { [_ in never]: never };
  };
};
