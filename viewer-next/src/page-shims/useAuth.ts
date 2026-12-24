import { useEffect, useState, type ReactNode } from "react";
import { userManager } from "../pages/lib/oidc";
import { fetchUserIdentity } from "../pages/modules/user/client-user";

export interface AuthUser {
  id: string;
  sub: string;
  email: string | undefined;
  user_metadata: {
    display_name?: string;
    username?: string;
    full_name?: string;
  };
  app_metadata: Record<string, unknown>;
  aud: string;
  access_token?: string;
  id_token?: string;
}

const localUser: AuthUser = {
  id: "local",
  sub: "local",
  email: undefined,
  user_metadata: { display_name: "Local User", username: "local", full_name: "Local User" },
  app_metadata: {},
  aud: "local",
};

type OidcUser = Awaited<ReturnType<typeof userManager.getUser>>;

function buildAuthUser(u: OidcUser, resolvedId?: string | null): AuthUser | null {
  if (!u?.profile?.sub) return null;
  const profile = u.profile as Record<string, unknown>;
  const aud = Array.isArray(u.profile.aud)
    ? (u.profile.aud[0] as string)
    : String(u.profile.aud ?? "");
  return {
    id:    resolvedId ?? (profile["app_user_id"] as string | undefined) ?? u.profile.sub,
    sub:   u.profile.sub,
    email: u.profile.email,
    user_metadata: {
      display_name: u.profile.name,
      username:     u.profile.preferred_username as string | undefined,
      full_name:    u.profile.name,
    },
    app_metadata: {},
    aud,
    access_token: u.access_token,
    id_token:     u.id_token,
  };
}

// Extract roles from the Zitadel project roles claim in the profile.
// Falls back gracefully if the claim is absent.
function extractRolesFromProfile(u: OidcUser): string[] {
  if (!u?.profile) return [];
  const profile = u.profile as Record<string, unknown>;
  // Zitadel embeds roles under "urn:zitadel:iam:org:project:roles"
  const claim = profile["urn:zitadel:iam:org:project:roles"];
  if (claim && typeof claim === "object" && !Array.isArray(claim))
    return Object.keys(claim as Record<string, unknown>);
  return [];
}

const disabled = async () => ({ error: null });

export const AuthProvider = ({ children }: { children: ReactNode }) => children;

export const useAuth = () => {
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function syncUser() {
      const u = await userManager.getUser();
      if (cancelled) return;
      if (!u?.profile?.sub) {
        setAuthUser(null);
        setRoles([]);
        setLoading(false);
        return;
      }

      // Build a preliminary user from the profile while we resolve the UUID.
      setAuthUser(buildAuthUser(u));
      setRoles(extractRolesFromProfile(u));

      // Resolve the server-side UUID + authoritative roles (mirrors real useAuth.tsx).
      // getAuthToken() reads from userManager which now has the localStorage token.
      try {
        const { id, roles: serverRoles } = await fetchUserIdentity();
        if (!cancelled) {
          setAuthUser(buildAuthUser(u, id));
          setRoles(serverRoles.length > 0 ? serverRoles : extractRolesFromProfile(u));
        }
      } catch {
        // Non-fatal: profile-derived fallback stays in place.
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void syncUser();

    const onLoaded = () => { void syncUser(); };
    const onUnloaded = () => { if (!cancelled) { setAuthUser(null); setRoles([]); setLoading(false); } };
    userManager.events.addUserLoaded(onLoaded);
    userManager.events.addUserUnloaded(onUnloaded);

    return () => {
      cancelled = true;
      userManager.events.removeUserLoaded(onLoaded);
      userManager.events.removeUserUnloaded(onUnloaded);
    };
  }, []);

  const user = authUser ?? localUser;

  return {
    user,
    roles,
    loading,
    isAuthenticated: authUser !== null,
    signIn: async () => undefined,
    signOut: async () => {
      try { await userManager.removeUser(); } catch { /* ignore */ }
      setAuthUser(null);
      setRoles([]);
    },
    signUp: async () => ({ data: null, error: new Error("Auth is managed by the desktop app") }),
    signInWithGithub: disabled,
    signInWithGoogle: disabled,
    resetPassword: async () => ({ error: new Error("Auth is managed by the desktop app") }),
  };
};
