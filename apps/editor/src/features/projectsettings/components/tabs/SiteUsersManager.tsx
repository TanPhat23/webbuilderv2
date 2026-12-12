import { useCallback, useEffect, useState, type FormEvent, type ReactElement } from "react";
import { AlertCircle, Plus, RefreshCw, Shield, Trash2, UserPlus, Users } from "lucide-react";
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
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import {
  createSiteUser,
  deleteSiteUser,
  listSiteUsers,
  updateSiteUser,
  type SiteUserRecord,
} from "../../services/siteUsers.service";

const PRESET_ROLES = ["customer", "staff", "admin"] as const;

interface SiteUsersManagerProps {
  readonly projectId: string;
  readonly disabled: boolean;
}

function parseRoleList(raw: string): string[] {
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

function errorText(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim().length > 0) {
    return err.message;
  }
  return fallback;
}

export function SiteUsersManager({
  projectId,
  disabled,
}: SiteUsersManagerProps): ReactElement {
  const [users, setUsers] = useState<readonly SiteUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [rolesInput, setRolesInput] = useState("admin");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const list = await listSiteUsers(projectId);
      setUsers(list);
    } catch (err: unknown) {
      setError(errorText(err, "Failed to load site users"));
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (disabled || creating) return;
    setCreating(true);
    setError(null);
    try {
      const created = await createSiteUser(projectId, {
        email: email.trim(),
        password,
        name: name.trim() || undefined,
        roles: parseRoleList(rolesInput),
      });
      setUsers((prev) => [created, ...prev]);
      setEmail("");
      setName("");
      setPassword("");
      setRolesInput("customer");
      setShowCreate(false);
    } catch (err: unknown) {
      setError(errorText(err, "Failed to create site user"));
    } finally {
      setCreating(false);
    }
  };

  const handleToggleRole = async (
    user: SiteUserRecord,
    role: string,
  ): Promise<void> => {
    if (disabled || busyUserId) return;
    const hasRole = user.roles.includes(role);
    const nextRoles = hasRole
      ? user.roles.filter((r) => r !== role)
      : [...user.roles, role];
    const finalRoles = nextRoles.length > 0 ? nextRoles : ["customer"];

    setBusyUserId(user.id);
    setError(null);
    try {
      const updated = await updateSiteUser(projectId, user.id, {
        roles: finalRoles,
      });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
    } catch (err: unknown) {
      setError(errorText(err, "Failed to update user roles"));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleDelete = async (userId: string): Promise<void> => {
    if (disabled || busyUserId) return;
    setBusyUserId(userId);
    setError(null);
    try {
      await deleteSiteUser(projectId, userId);
      setUsers((prev) => prev.filter((u) => u.id !== userId));
    } catch (err: unknown) {
      setError(errorText(err, "Failed to delete user"));
    } finally {
      setBusyUserId(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="size-4 text-primary" />
              Site Users & Roles (RBAC)
            </CardTitle>
            <CardDescription className="mt-1">
              Manage visitor accounts and assign roles (<code className="font-mono">customer</code>,{" "}
              <code className="font-mono">staff</code>, <code className="font-mono">admin</code>) for
              role-protected pages and App Data permissions.
            </CardDescription>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={loading}
              onClick={() => void load()}
              aria-label="Refresh site users"
            >
              <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
            </Button>
            <Button
              type="button"
              size="xs"
              variant={showCreate ? "secondary" : "default"}
              disabled={disabled}
              onClick={() => setShowCreate((prev) => !prev)}
            >
              <UserPlus className="mr-1 size-3.5" />
              Add User
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        {error && (
          <div className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            <AlertCircle className="size-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {showCreate && (
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-2"
          >
            <div className="flex flex-col gap-1">
              <Label htmlFor="site-user-email" className="text-xs">
                Email
              </Label>
              <Input
                id="site-user-email"
                type="email"
                required
                value={email}
                disabled={creating || disabled}
                placeholder="admin@store.com"
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="site-user-name" className="text-xs">
                Name (optional)
              </Label>
              <Input
                id="site-user-name"
                type="text"
                value={name}
                disabled={creating || disabled}
                placeholder="Store Admin"
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="site-user-password" className="text-xs">
                Password (min 8 chars)
              </Label>
              <Input
                id="site-user-password"
                type="password"
                required
                minLength={8}
                value={password}
                disabled={creating || disabled}
                placeholder="••••••••"
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="site-user-roles" className="text-xs">
                Roles (comma-separated)
              </Label>
              <Input
                id="site-user-roles"
                type="text"
                value={rolesInput}
                disabled={creating || disabled}
                placeholder="admin, staff"
                className="font-mono text-xs"
                onChange={(e) => setRolesInput(e.target.value)}
              />
            </div>
            <div className="flex items-center justify-end gap-2 sm:col-span-2">
              <Button
                type="button"
                size="xs"
                variant="ghost"
                disabled={creating}
                onClick={() => setShowCreate(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="xs" disabled={creating || disabled}>
                {creating ? <Spinner className="mr-1 size-3" /> : <Plus className="mr-1 size-3.5" />}
                Create User
              </Button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
            <Spinner className="size-4" />
            Loading site users…
          </div>
        ) : users.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
            No visitor accounts yet. Visitors who sign up on your site appear here, or click{" "}
            <strong>Add User</strong> to create an <code className="font-mono">admin</code> account.
          </div>
        ) : (
          <div className="divide-y divide-border rounded-lg border border-border">
            {users.map((user) => {
              const isBusy = busyUserId === user.id;
              return (
                <div
                  key={user.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-xs font-medium text-foreground">
                        {user.name || user.email}
                      </span>
                      {user.roles.includes("admin") && (
                        <Badge variant="default" className="h-4 px-1.5 text-[10px]">
                          <Shield className="mr-0.5 size-2.5" />
                          admin
                        </Badge>
                      )}
                    </div>
                    {user.name && (
                      <p className="truncate text-[11px] text-muted-foreground">
                        {user.email}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    {PRESET_ROLES.map((role) => {
                      const active = user.roles.includes(role);
                      return (
                        <Button
                          key={role}
                          type="button"
                          size="xs"
                          variant={active ? "secondary" : "outline"}
                          disabled={disabled || isBusy}
                          className="h-6 px-2 font-mono text-[10px]"
                          onClick={() => void handleToggleRole(user, role)}
                        >
                          {role}
                        </Button>
                      );
                    })}
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      disabled={disabled || isBusy}
                      className="h-6 px-1.5 text-muted-foreground hover:text-destructive"
                      onClick={() => void handleDelete(user.id)}
                      aria-label={`Delete ${user.email}`}
                    >
                      {isBusy ? <Spinner className="size-3" /> : <Trash2 className="size-3.5" />}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
