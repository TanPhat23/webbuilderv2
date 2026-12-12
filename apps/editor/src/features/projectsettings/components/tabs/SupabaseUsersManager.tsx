import { useCallback, useEffect, useState, type ReactElement } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Plus,
  RefreshCw,
  Shield,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
  listSupabaseUsers,
  updateSupabaseUserRoles,
  type SupabaseUserSummary,
} from "../../services/supabaseIntegration.service";

interface SupabaseUsersManagerProps {
  readonly projectId: string;
  readonly supabaseUrl: string;
  readonly disabled: boolean;
}

const PRESET_ROLES = ["admin", "staff", "customer"] as const;
const VALID_ROLE_RE = /^[a-z0-9_:-]{1,64}$/;

function extractRefFromSupabaseUrl(rawUrl: string): string {
  try {
    const host = new URL(rawUrl.trim()).hostname.toLowerCase();
    const dot = host.indexOf(".");
    return dot > 0 ? host.slice(0, dot) : "";
  } catch {
    return "";
  }
}

function errorText(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim().length > 0) return err.message;
  return fallback;
}

export function SupabaseUsersManager({
  projectId,
  supabaseUrl,
  disabled,
}: SupabaseUsersManagerProps): ReactElement {
  const projectRef = extractRefFromSupabaseUrl(supabaseUrl);
  const [users, setUsers] = useState<readonly SupabaseUserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [customRoleDrafts, setCustomRoleDrafts] = useState<Readonly<Record<string, string>>>({});
  const [error, setError] = useState<string | null>(null);

  const loadUsers = useCallback(async (): Promise<void> => {
    if (!projectRef) {
      setUsers([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const list = await listSupabaseUsers(projectId, projectRef);
      setUsers(list);
    } catch (err: unknown) {
      setError(
        errorText(
          err,
          "Could not load Supabase users. Make sure your Supabase account is connected with Database Read/Write permissions.",
        ),
      );
    } finally {
      setLoading(false);
    }
  }, [projectId, projectRef]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const applyRoles = async (
    user: SupabaseUserSummary,
    nextRoles: readonly string[],
  ): Promise<void> => {
    const finalRoles = nextRoles.length > 0 ? nextRoles : ["customer"];
    setBusyUserId(user.id);
    setError(null);
    try {
      const updated = await updateSupabaseUserRoles(
        projectId,
        user.id,
        finalRoles,
        projectRef || undefined,
      );
      setUsers((prev) => prev.map((item) => (item.id === user.id ? updated : item)));
    } catch (err: unknown) {
      setError(errorText(err, "Failed to update user roles."));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleToggleRole = async (
    user: SupabaseUserSummary,
    role: string,
  ): Promise<void> => {
    const hasRole = user.roles.includes(role);
    const next = hasRole
      ? user.roles.filter((r) => r !== role)
      : [...user.roles, role];
    await applyRoles(user, next);
  };

  const handleAddCustomRole = async (user: SupabaseUserSummary): Promise<void> => {
    const raw = (customRoleDrafts[user.id] ?? "").trim().toLowerCase();
    if (!raw) return;
    if (!VALID_ROLE_RE.test(raw)) {
      setError("Role names must use lowercase letters, numbers, _, :, or -.");
      return;
    }
    if (user.roles.includes(raw)) {
      setCustomRoleDrafts((prev) => ({ ...prev, [user.id]: "" }));
      return;
    }
    setCustomRoleDrafts((prev) => ({ ...prev, [user.id]: "" }));
    await applyRoles(user, [...user.roles, raw]);
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="size-4 text-primary" />
              Site Users &amp; Roles (RBAC)
            </CardTitle>
            <CardDescription className="mt-1">
              Assign roles (<code className="font-mono">admin</code>,{" "}
              <code className="font-mono">staff</code>,{" "}
              <code className="font-mono">customer</code>, or custom) to Supabase users.
              Roles sync to <code className="font-mono">app_metadata.roles</code> for
              page, element, and table permissions.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            disabled={loading || !projectRef}
            onClick={() => void loadUsers()}
          >
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        {!projectRef ? (
          <p className="text-xs text-muted-foreground">
            Link a Supabase project above to manage users and RBAC roles.
          </p>
        ) : loading ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Spinner className="size-3.5" />
            Loading users from Supabase...
          </div>
        ) : (
          <>
            {error && (
              <div className="flex items-start gap-1.5 rounded-md border border-destructive/30 bg-destructive/5 p-2.5 text-xs text-destructive">
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {users.length === 0 && !error ? (
              <p className="text-xs text-muted-foreground">
                No users have signed up on this Supabase project yet.
              </p>
            ) : (
              <div className="divide-y divide-border/70 rounded-lg border border-border/80">
                {users.map((user) => {
                  const isBusy = busyUserId === user.id;
                  const extraRoles = user.roles.filter(
                    (r) => !(PRESET_ROLES as readonly string[]).includes(r),
                  );
                  const allRolesToShow = [...PRESET_ROLES, ...extraRoles];
                  return (
                    <div
                      key={user.id}
                      className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-xs font-medium text-foreground">
                            {user.email || user.id}
                          </span>
                          {user.roles.includes("admin") && (
                            <Badge variant="secondary" className="gap-1 text-[10px]">
                              <Shield className="size-2.5" />
                              Admin
                            </Badge>
                          )}
                          {user.emailVerified ? (
                            <Badge
                              variant="outline"
                              className="gap-1 text-[10px] text-emerald-600 dark:text-emerald-400"
                            >
                              <CheckCircle2 className="size-2.5" />
                              Verified
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px] text-muted-foreground">
                              Unverified
                            </Badge>
                          )}
                        </div>
                        {user.name && (
                          <p className="truncate text-[11px] text-muted-foreground">
                            {user.name}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {allRolesToShow.map((role) => {
                          const active = user.roles.includes(role);
                          return (
                            <Button
                              key={role}
                              type="button"
                              size="sm"
                              variant={active ? "default" : "outline"}
                              className="h-6 px-2 font-mono text-[11px]"
                              disabled={disabled || isBusy}
                              onClick={() => void handleToggleRole(user, role)}
                            >
                              {role}
                            </Button>
                          );
                        })}
                        <form
                          className="flex items-center gap-1"
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleAddCustomRole(user);
                          }}
                        >
                          <Input
                            value={customRoleDrafts[user.id] ?? ""}
                            disabled={disabled || isBusy}
                            placeholder="+ role"
                            className="h-6 w-20 px-1.5 font-mono text-[11px]"
                            onChange={(e) =>
                              setCustomRoleDrafts((prev) => ({
                                ...prev,
                                [user.id]: e.target.value,
                              }))
                            }
                          />
                          <Button
                            type="submit"
                            size="sm"
                            variant="ghost"
                            className="h-6 w-6 p-0"
                            disabled={disabled || isBusy}
                            aria-label="Add custom role"
                          >
                            {isBusy ? (
                              <Spinner className="size-3" />
                            ) : (
                              <Plus className="size-3" />
                            )}
                          </Button>
                        </form>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
