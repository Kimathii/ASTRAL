import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/documents/supabase/server";

/** Landing point for the Google OAuth redirect after Supabase verifies the provider. */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  if (code) {
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const url = request.nextUrl.clone();
      url.pathname = "/documents";
      url.search = "";
      return NextResponse.redirect(url);
    }
  }

  const failure = request.nextUrl.clone();
  failure.pathname = "/documents/signin";
  failure.search = "?error=oauth_failed";
  return NextResponse.redirect(failure);
}
