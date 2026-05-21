import { createClient } from '@supabase/supabase-js';

// These environment variables are automatically provided by the Dyad integration
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn("Supabase credentials are missing. Please ensure the integration is active.");
}

export const supabase = createClient(
  supabaseUrl || '',
  supabaseAnonKey || ''
);