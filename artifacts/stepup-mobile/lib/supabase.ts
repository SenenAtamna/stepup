import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://mdyoupycutjoxxcvyvnd.supabase.co';
const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1keW91cHljdXRqb3h4Y3Z5dm5kIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzkzNDk1ODQsImV4cCI6MjA5NDkyNTU4NH0.sKKKxENzPB9vYu6JdhPRxAXGQI_saaHHNQlGG6LGewo';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

export interface Child {
  id: string;
  name: string;
  therapist_id: string;
  age?: number;
  diagnosis?: string;
  notes?: string;
  created_at: string;
  updated_at?: string;
}

export interface Session {
  id: string;
  child_id: string;
  therapist_id: string;
  date: string;
  notes?: string;
  duration?: number;
  session_type?: string;
  created_at: string;
  children?: Child;
}

export interface YearlyGoal {
  id: string;
  child_id: string;
  therapist_id: string;
  title: string;
  description?: string;
  status?: string;
  target_date?: string;
  created_at: string;
  children?: Child;
}

export interface Profile {
  id: string;
  user_id: string;
  full_name?: string;
  profession?: string;
  license_number?: string;
  institution?: string;
  is_admin?: boolean;
  trial_start?: string;
  created_at: string;
}
