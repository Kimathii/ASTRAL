import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/documents/AuthForm";
import { AuthLayout } from "@/components/documents/AuthLayout";
import { getEnabledAuthProviders } from "@/lib/documents/auth-providers";
import { signUpAction } from "@/lib/documents/supabase/actions";
import { supabaseServer } from "@/lib/documents/supabase/server";

export default async function SignUpPage() {
  const supabase = await supabaseServer();
  const [{ data: { user } }, providers] = await Promise.all([
    supabase.auth.getUser(),
    getEnabledAuthProviders(),
  ]);
  if (user) redirect("/documents");

  return (
    <AuthLayout
      eyebrow="Documents workspace"
      title="Create your account"
      description="Use your email to set up access to the Documents workspace."
    >
      <AuthForm
        action={signUpAction}
        submitLabel="Create account"
        pendingLabel="Creating account..."
        autoComplete="new-password"
        googleEnabled={providers.google}
      />
      <p className="mt-6 text-center text-sm text-slate">
        Already have an account?{" "}
        <Link href="/documents/signin" className="font-semibold text-blue hover:underline">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
