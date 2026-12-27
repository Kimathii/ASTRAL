import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/documents/AuthForm";
import { AuthLayout } from "@/components/documents/AuthLayout";
import { getEnabledAuthProviders } from "@/lib/documents/auth-providers";
import { signInAction } from "@/lib/documents/supabase/actions";
import { supabaseServer } from "@/lib/documents/supabase/server";

// Known error codes map to fixed messages. The raw query value is never rendered.
const NOTICES: Record<string, string> = {
  confirmation_failed:
    "That confirmation link is invalid or has expired. Sign up again to get a new one.",
  google_failed:
    "Google sign-in could not be started. Please try again or sign in with your email.",
  oauth_failed:
    "Google sign-in could not be completed. Please try again or sign in with your email.",
};

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const supabase = await supabaseServer();
  const [{ data: { user } }, providers] = await Promise.all([
    supabase.auth.getUser(),
    getEnabledAuthProviders(),
  ]);
  if (user) redirect("/documents");

  const { error } = await searchParams;
  const notice = error ? NOTICES[error] : undefined;

  return (
    <AuthLayout
      eyebrow="Documents workspace"
      title="Welcome back"
      description="Sign in to create, upload and review your documents."
    >
      <AuthForm
        action={signInAction}
        submitLabel="Sign in"
        pendingLabel="Signing in..."
        autoComplete="current-password"
        notice={notice}
        googleEnabled={providers.google}
      />
      <p className="mt-6 text-center text-sm text-slate">
        New to Astral Documents?{" "}
        <Link href="/documents/signup" className="font-semibold text-blue hover:underline">
          Create an account
        </Link>
      </p>
    </AuthLayout>
  );
}
