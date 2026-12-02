import { NextResponse } from "next/server";
import { createSupabaseServer } from "@/lib/supabase/server";

/** Supabase sends users back here after Google / LinkedIn / email link sign-in. */
export async function GET(req: Request) {
  const { searchParams, origin } = new URL(req.url);
  const code = searchParams.get("code");
  const nextParam = searchParams.get("next") ?? "/agents";
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/agents";

  if (code) {
    const supabase = await createSupabaseServer();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  }
  return NextResponse.redirect(`${origin}/login?error=1`);
}
