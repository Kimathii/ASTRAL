export interface EnabledAuthProviders {
  google: boolean;
}

/**
 * Reads Supabase Auth's public settings so the Google button only appears when
 * the provider is actually configured in the Supabase project.
 */
export async function getEnabledAuthProviders(): Promise<EnabledAuthProviders> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return { google: false };

  try {
    const response = await fetch(`${url}/auth/v1/settings`, {
      headers: { apikey: anonKey },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return { google: false };
    const settings = (await response.json()) as { external?: { google?: boolean } };
    return { google: settings.external?.google === true };
  } catch {
    return { google: false };
  }
}
