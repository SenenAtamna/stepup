import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = "https://mdyoupycutjoxxcvyvnd.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_XmPndVDSbDqYtsYxzPNHnw_qVoE9UH4";

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);