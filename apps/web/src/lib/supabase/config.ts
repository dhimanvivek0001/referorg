export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

/** When Supabase keys are missing, the app runs in demo mode as the sample candidate. */
export const authEnabled = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
