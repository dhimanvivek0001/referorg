import { NextResponse } from "next/server";
import { createSupabaseServer } from "@/lib/supabase/server";
import { authEnabled } from "@/lib/supabase/config";

export async function POST(req: Request) {
  if (authEnabled) {
    const supabase = await createSupabaseServer();
    await supabase.auth.signOut();
  }
  return NextResponse.redirect(new URL("/", req.url), { status: 303 });
}
