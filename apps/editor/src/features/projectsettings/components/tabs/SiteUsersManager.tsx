import { useCallback, useEffect, useState, type FormEvent, type ReactElement } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Pencil,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { toast } from "sonner";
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
  listSiteUsersPage,
  revokeSiteUserSessions,
  updateSiteUser,
  type SiteUserRecord,
} from "../../services/siteUsers.service";
import {
  PRESET_ROLES,
  VALID_ROLE_RE,
  parseRoleList,
  toggleRoleInList,
  userErrorText,
  validateRoleList,
} from "./userManagerHelpers";
import {
  CreateRoleSelector,
  UserDeleteConfirmDialog,
  UserInlineEditor,
  UserToolbar,
} from "./UserManagerPrimitives";

interface SiteUsersManagerProps {
  readonly projectId: string;
  readonly disabled: boolean;
}

export function SiteUsersManager({
  projectId,
  disabled,
}: SiteUsersManagerProps): ReactElement {
  const [users, setUsers] = useState<readonly SiteUserRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SiteUserRecord | null>(null);
  const [customRoleDrafts, setCustomRoleDrafts] = useState<Readonly<Record<string, string>>>({});

  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");

  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [rolesInput, setRolesInput] = useState("admin");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchQuery.trim()), 200);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const load = useCallback(async (): Promise<void> => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await listSiteUsersPage(projectId, {
        q: debouncedQuery || undefined,
        role: roleFilter !== "all" ? roleFilter : undefined,
      });
      setUsers(res.users);
      setTotal(res.total);
    } catch (err: unknown) {
      setError(userErrorText(err, "Failed to load site users"));
    } finally {
      setLoading(false);
    }
  }, [projectId, debouncedQuery, roleFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (disabled || creating) return;
    const roles = parseRoleList(rolesInput);
    const roleErr = validateRoleList(roles);
    if (roleErr) {
      setError(roleErr);
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const created = await createSiteUser(projectId, {
        email: email.trim(),
        password,
        name: name.trim() || undefined,
        roles,
      });
      const matchesRole = roleFilter === "all" || created.roles.includes(roleFilter);
      const qLower = debouncedQuery.toLowerCase();
      const matchesQuery =
        !qLower ||
        created.email.toLowerCase().includes(qLower) ||
        (created.name ?? "").toLowerCase().includes(qLower);
      if (matchesRole && matchesQuery) {
        setUsers((prev) => [created, ...prev]);
        setTotal((prev) => prev + 1);
      }
      setEmail("");
      setName("");
      setPassword("");
      setRolesInput("admin");
      setShowCreate(false);
      toast.success(`Created account for ${created.email}`);
    } catch (err: unknown) {
      setError(userErrorText(err, "Failed to create site user"));
    } finally {
      setCreating(false);
    }
  };

  const applyRoles = async (
    user: SiteUserRecord,
    nextRoles: readonly string[],
  ): Promise<void> => {
    if (disabled || busyUserId) return;
    setBusyUserId(user.id);
    setError(null);
    try {
      const updated = await updateSiteUser(projectId, user.id, {
        roles: nextRoles,
      });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      toast.success(`Updated roles for ${updated.email}`);
    } catch (err: unknown) {
      setError(userErrorText(err, "Failed to update user roles"));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleToggleRole = async (
    user: SiteUserRecord,
    role: string,
  ): Promise<void> => {
    await applyRoles(user, toggleRoleInList(user.roles, role));
  };

  const handleAddCustomRole = async (user: SiteUserRecord): Promise<void> => {
    const raw = (customRoleDrafts[user.id] ?? "").trim().toLowerCase();
    if (!raw) return;
    if (!VALID_ROLE_RE.test(raw)) {
      setError("Role names must start with a lowercase letter and use a-z, 0-9, _, :, or -.");
      return;
    }
    setCustomRoleDrafts((prev) => ({ ...prev, [user.id]: "" }));
    if (user.roles.includes(raw)) return;
    await applyRoles(user, [...user.roles, raw]);
  };

  const handleToggleVerified = async (user: SiteUserRecord): Promise<void> => {
    if (disabled || busyUserId) return;
    const nextVerified = !user.emailVerified;
    setBusyUserId(user.id);
    setError(null);
    try {
      const updated = await updateSiteUser(projectId, user.id, {
        emailVerified: nextVerified,
      });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      toast.success(
        nextVerified
          ? `Marked ${updated.email} as verified`
          : `Marked ${updated.email} as unverified`,
      );
    } catch (err: unknown) {
      setError(userErrorText(err, "Failed to update verification status"));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleSaveName = async (
    user: SiteUserRecord,
    nextName: string,
  ): Promise<void> => {
    if (disabled || busyUserId) return;
    setBusyUserId(user.id);
    setError(null);
    try {
      const updated = await updateSiteUser(projectId, user.id, { name: nextName });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      toast.success(`Updated name for ${updated.email}`);
    } catch (err: unknown) {
      setError(userErrorText(err, "Failed to update display name"));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleResetPassword = async (
    user: SiteUserRecord,
    nextPassword: string,
  ): Promise<boolean> => {
    if (disabled || busyUserId) return false;
    setBusyUserId(user.id);
    setError(null);
    try {
      const updated = await updateSiteUser(projectId, user.id, {
        password: nextPassword,
      });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      toast.success(`Password updated and sessions revoked for ${updated.email}`);
      return true;
    } catch (err: unknown) {
      setError(userErrorText(err, "Failed to reset password"));
      return false;
    } finally {
      setBusyUserId(null);
    }
  };

  const handleRevokeSessions = async (user: SiteUserRecord): Promise<void> => {
    if (disabled || busyUserId) return;
    setBusyUserId(user.id);
    setError(null);
    try {
      const updated = await revokeSiteUserSessions(projectId, user.id);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      toast.success(`Signed out ${updated.email} everywhere`);
    } catch (err: unknown) {
      setError(userErrorText(err, "Failed to revoke sessions"));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleConfirmDelete = async (): Promise<void> => {
    if (!pendingDelete || disabled || busyUserId) return;
    const target = pendingDelete;
    setBusyUserId(target.id);
    setError(null);
    try {
      await deleteSiteUser(projectId, target.id);
      setUsers((prev) => prev.filter((u) => u.id !== target.id));
      setTotal((prev) => Math.max(0, prev - 1));
      setPendingDelete(null);
      if (editingUserId === target.id) setEditingUserId(null);
      toast.success(`Deleted ${target.email}`);
    } catch (err: unknown) {
      setError(userErrorText(err, "Failed to delete user"));
    } finally {
      setBusyUserId(null);
    }
  };

  const countLabel =
    total > users.length
      ? `${users.length} of ${total}`
      : `${users.length} ${users.length === 1 ? "user" : "users"}`;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="size-4 text-primary" />
              Site Users &amp; Roles (RBAC)
            </CardTitle>
            <CardDescription className="mt-1">
              Create visitor or <code className="font-mono">admin</code> accounts, assign roles,
              reset passwords, and revoke active sessions for your site.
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
              onClick={() => {
                setRolesInput("admin");
                setShowCreate((prev) => !prev);
              }}
            >
              <UserPlus className="mr-1 size-3.5" />
              Add User
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        {disabled && (
          <p className="rounded-md border border-border/70 bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
            You have read-only access to site users. Ask a project owner or editor to make changes.
          </p>
        )}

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
                className="h-8 text-xs"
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
                maxLength={160}
                value={name}
                disabled={creating || disabled}
                placeholder="Store Admin"
                className="h-8 text-xs"
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="site-user-password" className="text-xs">
                Password (min 6 chars)
              </Label>
              <Input
                id="site-user-password"
                type="password"
                required
                minLength={6}
                maxLength={72}
                value={password}
                disabled={creating || disabled}
                placeholder="••••••••"
                autoComplete="new-password"
                className="h-8 text-xs"
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <CreateRoleSelector
              inputId="site-user-roles"
              value={rolesInput}
              disabled={creating || disabled}
              onChange={setRolesInput}
            />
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

        <UserToolbar
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          roleFilter={roleFilter}
          onRoleFilterChange={setRoleFilter}
          countLabel={loading ? undefined : countLabel}
        />

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
            <Spinner className="size-4" />
            Loading site users…
          </div>
        ) : users.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
            {debouncedQuery || roleFilter !== "all" ? (
              "No users match your current search or role filter."
            ) : (
              <>
                No visitor accounts yet. Visitors who sign up on your site appear here, or click{" "}
                <strong>Add User</strong> to create an <code className="font-mono">admin</code> account.
              </>
            )}
          </div>
        ) : (
          <div className="divide-y divide-border rounded-lg border border-border">
            {users.map((user) => {
              const isBusy = busyUserId === user.id;
              const isEditing = editingUserId === user.id;
              const extraRoles = user.roles.filter(
                (r) => !(PRESET_ROLES as readonly string[]).includes(r),
              );
              const allRolesToShow = [...PRESET_ROLES, ...extraRoles];

              return (
                <div key={user.id} className="px-3 py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-xs font-medium text-foreground">
                          {user.name || user.email}
                        </span>
                        {user.roles.includes("admin") && (
                          <Badge variant="default" className="h-4 gap-0.5 px-1.5 text-[10px]">
                            <Shield className="size-2.5" />
                            admin
                          </Badge>
                        )}
                        <button
                          type="button"
                          disabled={disabled || isBusy}
                          onClick={() => void handleToggleVerified(user)}
                          title={
                            user.emailVerified
                              ? "Click to mark unverified"
                              : "Click to mark verified"
                          }
                          className="inline-flex disabled:opacity-60"
                        >
                          {user.emailVerified ? (
                            <Badge
                              variant="outline"
                              className="h-4 gap-0.5 px-1.5 text-[10px] text-emerald-600 dark:text-emerald-400"
                            >
                              <CheckCircle2 className="size-2.5" />
                              Verified
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className="h-4 px-1.5 text-[10px] text-muted-foreground"
                            >
                              Unverified
                            </Badge>
                          )}
                        </button>
                      </div>
                      {user.name && (
                        <p className="truncate text-[11px] text-muted-foreground">
                          {user.email}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      {allRolesToShow.map((role) => {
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
                      <form
                        className="flex items-center gap-0.5"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleAddCustomRole(user);
                        }}
                      >
                        <Input
                          value={customRoleDrafts[user.id] ?? ""}
                          disabled={disabled || isBusy}
                          placeholder="+ role"
                          aria-label={`Add custom role for ${user.email}`}
                          className="h-6 w-16 px-1.5 font-mono text-[10px]"
                          onChange={(e) =>
                            setCustomRoleDrafts((prev) => ({
                              ...prev,
                              [user.id]: e.target.value,
                            }))
                          }
                        />
                        <Button
                          type="submit"
                          size="xs"
                          variant="ghost"
                          className="h-6 w-6 p-0"
                          disabled={disabled || isBusy}
                          aria-label={`Apply custom role for ${user.email}`}
                        >
                          <Plus className="size-3" />
                        </Button>
                      </form>
                      <Button
                        type="button"
                        size="xs"
                        variant={isEditing ? "secondary" : "ghost"}
                        disabled={disabled || isBusy}
                        className="h-6 px-1.5 text-muted-foreground hover:text-foreground"
                        onClick={() => setEditingUserId(isEditing ? null : user.id)}
                        aria-label={`Edit ${user.email}`}
                      >
                        <Pencil className="size-3" />
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        disabled={disabled || isBusy}
                        className="h-6 px-1.5 text-muted-foreground hover:text-destructive"
                        onClick={() => setPendingDelete(user)}
                        aria-label={`Delete ${user.email}`}
                      >
                        {isBusy ? <Spinner className="size-3" /> : <Trash2 className="size-3.5" />}
                      </Button>
                    </div>
                  </div>

                  {isEditing && (
                    <UserInlineEditor
                      userId={user.id}
                      initialName={user.name ?? ""}
                      email={user.email}
                      disabled={disabled}
                      busy={isBusy}
                      onSaveName={(nextName) => handleSaveName(user, nextName)}
                      onResetPassword={(pw) => handleResetPassword(user, pw)}
                      onRevokeSessions={() => handleRevokeSessions(user)}
                      onClose={() => setEditingUserId(null)}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>

      <UserDeleteConfirmDialog
        email={pendingDelete?.email ?? null}
        busy={pendingDelete !== null && busyUserId === pendingDelete.id}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </Card>
  );
}
