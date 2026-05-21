import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = "https://mdyoupycutjoxxcvyvnd.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1keW91cHljdXRqb3h4Y3Z5vndIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzkzNDk1ODQsImV4cCI6MjA5NDkyNTU4NH0.sKKKxENzPB9vYu6JdhPRxAXGQI_saaHHNQlGG6LGewo";

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);