import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY. Configure the root .env file and restart Vite.');
}

let rememberSession = true;
let persistencePreferenceSet = false;

const authStorage = {
  getItem(key: string) {
    const persistentValue = localStorage.getItem(key);
    if (persistentValue) {
      if (!persistencePreferenceSet) rememberSession = true;
      return persistentValue;
    }
    const temporaryValue = sessionStorage.getItem(key);
    if (temporaryValue && !persistencePreferenceSet) rememberSession = false;
    return temporaryValue;
  },
  setItem(key: string, value: string) {
    (rememberSession ? localStorage : sessionStorage).setItem(key, value);
    (rememberSession ? sessionStorage : localStorage).removeItem(key);
  },
  removeItem(key: string) {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  }
};

export function setAuthPersistence(remember: boolean) {
  rememberSession = remember;
  persistencePreferenceSet = true;
}

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { storage: authStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});