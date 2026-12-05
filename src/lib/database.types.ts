// Marcador de posición. Se sustituirá en T02 con el esquema real, generado con:
//   supabase gen types typescript --local > src/lib/database.types.ts
export type Database = {
  public: {
    Tables: Record<string, never>;
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
