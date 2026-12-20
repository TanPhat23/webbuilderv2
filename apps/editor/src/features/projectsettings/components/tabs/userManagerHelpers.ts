export const PRESET_ROLES = ["admin", "staff", "customer"] as const;
export const VALID_ROLE_RE = /^[a-z][a-z0-9_:-]{0,40}$/;

export interface FilterableUser {
  readonly email: string;
  readonly name?: string;
  readonly roles: readonly string[];
}

export function parseRoleList(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const clean = part.trim().toLowerCase();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out.length > 0 ? out : ["customer"];
}

export function validateRoleList(roles: readonly string[]): string | null {
  for (const role of roles) {
    if (!VALID_ROLE_RE.test(role)) {
      return `Invalid role "${role}". Start with a lowercase letter and use only a-z, 0-9, _, :, or -.`;
    }
  }
  return null;
}

export function toggleRoleInList(
  roles: readonly string[],
  role: string,
): string[] {
  const hasRole = roles.includes(role);
  const next = hasRole ? roles.filter((r) => r !== role) : [...roles, role];
  return next.length > 0 ? next : ["customer"];
}

export function matchesUserFilter(
  user: FilterableUser,
  searchQuery: string,
  roleFilter: string,
): boolean {
  if (roleFilter !== "all" && !user.roles.includes(roleFilter)) {
    return false;
  }
  const needle = searchQuery.trim().toLowerCase();
  if (!needle) return true;
  const email = user.email.toLowerCase();
  const name = (user.name ?? "").toLowerCase();
  return email.includes(needle) || name.includes(needle);
}

export function userErrorText(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim().length > 0) {
    return err.message;
  }
  return fallback;
}

export function getUserInitials(name: string | undefined, email: string): string {
  const source = (name?.trim() || email.trim() || "?").split("@")[0] ?? "?";
  const parts = source.split(/[\s._-]+/).filter((p) => p.length > 0);
  if (parts.length >= 2) {
    return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function addCustomRoleToList(
  roles: readonly string[],
  raw: string,
): { readonly ok: true; readonly roles: string[] } | { readonly ok: false; readonly error: string } {
  const clean = raw.trim().toLowerCase();
  if (!clean) {
    return { ok: false, error: "Enter a role name first." };
  }
  if (!VALID_ROLE_RE.test(clean)) {
    return {
      ok: false,
      error: "Start with a lowercase letter and use only a-z, 0-9, _, :, or -.",
    };
  }
  if (roles.includes(clean)) {
    return { ok: true, roles: [...roles] };
  }
  return { ok: true, roles: [...roles, clean] };
}
