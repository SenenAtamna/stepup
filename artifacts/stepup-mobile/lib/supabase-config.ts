const DEFAULT_SUPABASE_URL = 'https://mdyoupycutjoxxcvyvnd.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1keW91cHljdXRqb3h4Y3Z5dm5kIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzkzNDk1ODQsImV4cCI6MjA5NDkyNTU4NH0.sKKKxENzPB9vYu6JdhPRxAXGQI_saaHHNQlGG6LGewo';

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export function getSupabaseConfig(
  env: Record<string, string | undefined> = process.env,
): SupabaseConfig {
  return {
    url: env.EXPO_PUBLIC_SUPABASE_URL?.trim() || DEFAULT_SUPABASE_URL,
    anonKey: env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() || DEFAULT_SUPABASE_ANON_KEY,
  };
}