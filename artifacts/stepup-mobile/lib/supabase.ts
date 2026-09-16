import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { getSupabaseConfig } from './supabase-config';

const { url: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY } = getSupabaseConfig();

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: AsyncStorage,
    storageKey: 'stepup-auth',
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
  gender?: string;
  diagnosis?: string;
  notes?: string;
  initial_observation?: string | null;
  parent_conversation_date?: string | null;
  parent_conversation_method?: 'in_person' | 'phone' | null;
  parent_conversation_notes?: string | null;
  organization_id?: string | null;
  created_at: string;
  updated_at?: string;
  yearly_goals?: unknown[];
}

export interface Session {
  id: string;
  child_id: string;
  therapist_id: string;
  date: string;
  notes?: string;
  observations?: string;
  worksheet_name?: string;
  is_locked?: boolean;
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
