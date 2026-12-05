import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

let client: SupabaseClient<Database> | null = null;

/** Cliente de Supabase, creado de forma perezosa. Devuelve null (con aviso) si faltan variables de entorno. */
export function getSupabase(): SupabaseClient<Database> | null {
  if (client) return client;
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) {
    console.warn(
      'MasterMax: faltan VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY. Copia .env.example a .env.local.',
    );
    return null;
  }
  client = createClient<Database>(url, key);
  return client;
}
