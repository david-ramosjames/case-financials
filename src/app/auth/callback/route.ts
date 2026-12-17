import { isFirmGoogleUser, reviewPath } from "@/lib/firm-login";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export async function GET(request: Request): Promise<Response> {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const origin = requestUrl.origin;

  if (!code) return NextResponse.redirect(`${origin}/login?error=auth`);

  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options as CookieOptions)
          );
        },
      },
    }
  );

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(`${origin}/login?error=auth`);

  const { data: { user } } = await supabase.auth.getUser();
  if(!isFirmGoogleUser(user)) {
    await supabase.auth.signOut({scope:"local"});
    return NextResponse.redirect(new URL("/login?error=domain",origin));
  }
  const next=reviewPath(cookieStore.get("financial_review")?.value);
  cookieStore.delete("financial_review");
  return NextResponse.redirect(new URL(next,origin));
}
