import { createClient } from '@supabase/supabase-js';

// Ensure Supabase is only initialized once
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables');
}

// Use globalThis to ensure single instance across the application
const supabase = globalThis.supabase ?? createClient(supabaseUrl, supabaseAnonKey);

if (!globalThis.supabase) {
  globalThis.supabase = supabase;
}

export { supabase };