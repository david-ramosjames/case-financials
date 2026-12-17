import type { User } from "@supabase/supabase-js";

export function isFirmGoogleUser(user: User | null | undefined): boolean {
  const firm = (email:unknown) => typeof email === "string" && /^[^@\s]+@ramosjames\.com$/i.test(email);
  return Boolean(user?.email_confirmed_at && firm(user.email) &&
    user.identities?.some(i => i.provider === "google" &&
      i.identity_data?.email_verified === true && firm(i.identity_data?.email)));
}

export function reviewPath(next: string | null | undefined) {
  return next && /^\/cases\/[a-f0-9-]{36}\/financials\/medical-expenses(?:\?review=(?:import|pdf))?$/i.test(next) ? next : "/";
}
