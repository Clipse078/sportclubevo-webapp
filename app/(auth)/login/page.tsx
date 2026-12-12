import { invitationDestination } from "@/lib/calendar/invitation-choices";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import LoginForm from "@/components/auth/LoginForm";

// Never cache the login page — must always re-validate session server-side.
// Prevents stale RSC payloads from bouncing a freshly logged-out user back
// to /dashboard before the session cookie has propagated.
export const dynamic = "force-dynamic";

export default async function LoginPage({searchParams}: {searchParams: Promise<Record<string,string|string[]|undefined>>}) {
  const params = await searchParams;
  const invitation = invitationDestination(params.antwort,params.einladung);
  const session = await auth();

  if (session?.user) {
    redirect(invitation ?? "/dashboard");
  }

  return <LoginForm invitation={invitation} />;
}