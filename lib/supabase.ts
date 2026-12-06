import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

function isValidSupabaseUrl(url: string | undefined): url is string {
  if (!url) return false;

  try {
    const parsedUrl = new URL(url);
    return (
      (parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'http:') &&
      Boolean(parsedUrl.hostname)
    );
  } catch {
    return false;
  }
}

const hasPlaceholderValue = [supabaseUrl, supabaseAnonKey].some((value) =>
  value ? /^(your|replace|placeholder|example|xxx)/i.test(value) : false
);

export const supabaseConfigError =
  !isValidSupabaseUrl(supabaseUrl) ||
  !supabaseAnonKey ||
  hasPlaceholderValue
    ? 'Set a valid Supabase project URL and anon key in .env.local, then restart the dev server.'
    : null;

export const supabase =
  isValidSupabaseUrl(supabaseUrl) && supabaseAnonKey && !hasPlaceholderValue
    ? createClient(supabaseUrl, supabaseAnonKey)
    : null;