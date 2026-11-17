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
  nombre: string;
  email: string;
  rol: UserRole;
  encargado_id: string | null;
  activo: boolean;
  created_at: string;
};

export type Task = {
  id: string;
  org_id: string;
  titulo: string;
  descripcion: string;
  prioridad: TaskPriority;
  fecha_limite: string | null;
  ubicacion: string | null;
  estado: TaskStatus;
  creado_por: string;
  asignado_a: string;
  created_at: string;
  updated_at: string;
};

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
        Pick<Organization, "nombre" | "slug"> & Partial<Pick<Organization, "activo" | "codigo_union" | "union_activa">>
      >;
      registro_intentos: Table<RegistroIntento, Pick<RegistroIntento, "ip" | "tipo"> & Partial<Pick<RegistroIntento, "exito">>>;
      profiles: Table<
        Profile,
        Omit<Profile, "created_at" | "activo" | "encargado_id" | "org_id"> &
          Partial<Pick<Profile, "activo" | "encargado_id" | "org_id">>
      >;
      tasks: Table<
        Task,
        Pick<Task, "titulo" | "creado_por" | "asignado_a"> &
          Partial<Omit<Task, "id" | "created_at" | "updated_at" | "estado" | "org_id">> & { org_id?: string; estado?: Task["estado"] }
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
      get_codigo_union: { Args: Record<string, never>; Returns: { codigo: string; activo: boolean }[] };
      regenerar_codigo_union: { Args: Record<string, never>; Returns: string };
      set_union_activa: { Args: { p_activa: boolean }; Returns: boolean };
      submit_task: { Args: { p_task: string; p_comentario: string; p_paths: string[] }; Returns: string };
      review_submission: {
        Args: { p_submission: string; p_resultado: ReviewResult; p_motivo?: string | null };
        Returns: Task;
      };
      current_user_role: { Args: Record<string, never>; Returns: UserRole | null };
    };
    Enums: {
      user_role: UserRole;
      task_priority: TaskPriority;
      task_status: TaskStatus;
      review_result: ReviewResult;
    };
    CompositeTypes: { [_ in never]: never };
  };
};
