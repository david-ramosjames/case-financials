import { isFirmGoogleUser, reviewPath } from "@/lib/firm-login";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest): Promise<NextResponse> {
  if (request.nextUrl.pathname === "/" && request.nextUrl.searchParams.has("code")) {
    const next = request.nextUrl.clone();
    next.pathname = "/auth/callback";
    return NextResponse.redirect(next);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return new NextResponse("Sign-in is unavailable", { status: 503 });
  if (request.nextUrl.pathname === "/auth/callback") return NextResponse.next({ request });

  let response = NextResponse.next({ request: { headers: request.headers } });

  const supabase = createServerClient(url, anon, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request: { headers: request.headers } });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options as CookieOptions | undefined)
        );
      },
    },
  });

  const {data:{user}} = await supabase.auth.getUser();
  if (!isFirmGoogleUser(user)) {
    if (user) await supabase.auth.signOut({scope:"local"});
    if (request.nextUrl.pathname !== "/login") {
      const dest = new URL("/login",request.url);
      const next = reviewPath(request.nextUrl.pathname + request.nextUrl.search);
      if (next !== "/") dest.searchParams.set("next", next);
      if (user) dest.searchParams.set("error", "domain");
      const redirect=NextResponse.redirect(dest);
      for(const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
      return redirect;
    }
  }
  response.headers.set("Cache-Control","private, no-store");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
