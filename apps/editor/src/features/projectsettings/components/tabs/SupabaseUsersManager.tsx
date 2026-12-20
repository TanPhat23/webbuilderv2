import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactElement } from "react";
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
import { Switch } from "@/components/ui/switch";
import {
  createSupabaseUser,
  deleteSupabaseUser,
  listSupabaseUsers,
  updateSupabaseUser,
  updateSupabaseUserRoles,
  type SupabaseUserSummary,
} from "../../services/supabaseIntegration.service";
import {
  PRESET_ROLES,
  VALID_ROLE_RE,
  matchesUserFilter,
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

interface SupabaseUsersManagerProps {
  readonly projectId: string;
  readonly supabaseUrl: string;
  readonly disabled: boolean;
}

function extractRefFromSupabaseUrl(rawUrl: string): string {
  try {
    const host = new URL(rawUrl.trim()).hostname.toLowerCase();
    const dot = host.indexOf(".");
    return dot > 0 ? host.slice(0, dot) : "";
  } catch {
    return "";
  }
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
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SupabaseUserSummary | null>(null);
  const [customRoleDrafts, setCustomRoleDrafts] = useState<Readonly<Record<string, string>>>({});
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");

  const [showCreate, setShowCreate] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [rolesInput, setRolesInput] = useState("admin");
  const [emailVerified, setEmailVerified] = useState(true);
  const [creating, setCreating] = useState(false);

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
        userErrorText(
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

  const filteredUsers = useMemo(
    () => users.filter((u) => matchesUserFilter(u, searchQuery, roleFilter)),
    [users, searchQuery, roleFilter],
  );

  const handleCreate = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (disabled || creating || !projectRef) return;
    const roles = parseRoleList(rolesInput);
    const roleErr = validateRoleList(roles);
    if (roleErr) {
      setError(roleErr);
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const created = await createSupabaseUser(projectId, {
        projectRef,
        email: email.trim(),
        password,
        name: name.trim() || undefined,
        roles,
        emailVerified,
      });
      setUsers((prev) => [created, ...prev]);
      setEmail("");
      setName("");
      setPassword("");
      setRolesInput("admin");
      setEmailVerified(true);
      setShowCreate(false);
      toast.success(`Created Supabase user ${created.email}`);
    } catch (err: unknown) {
      setError(userErrorText(err, "Failed to create Supabase user."));
    } finally {
      setCreating(false);
    }
  };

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
      toast.success(`Updated roles for ${updated.email || updated.id}`);
    } catch (err: unknown) {
      setError(userErrorText(err, "Failed to update user roles."));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleToggleRole = async (
    user: SupabaseUserSummary,
    role: string,
  ): Promise<void> => {
    await applyRoles(user, toggleRoleInList(user.roles, role));
  };

  const handleAddCustomRole = async (user: SupabaseUserSummary): Promise<void> => {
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

  const handleToggleVerified = async (user: SupabaseUserSummary): Promise<void> => {
    if (disabled || busyUserId || !projectRef) return;
    const nextVerified = !user.emailVerified;
    setBusyUserId(user.id);
    setError(null);
    try {
      const updated = await updateSupabaseUser(projectId, user.id, {
        projectRef,
        emailVerified: nextVerified,
      });
      setUsers((prev) => prev.map((item) => (item.id === user.id ? updated : item)));
      toast.success(
        nextVerified
          ? `Marked ${updated.email} as verified`
          : `Marked ${updated.email} as unverified`,
      );
    } catch (err: unknown) {
      setError(userErrorText(err, "Failed to update verification status."));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleSaveName = async (
    user: SupabaseUserSummary,
    nextName: string,
  ): Promise<void> => {
    if (disabled || busyUserId || !projectRef) return;
    setBusyUserId(user.id);
    setError(null);
    try {
      const updated = await updateSupabaseUser(projectId, user.id, {
        projectRef,
        name: nextName,
      });
      setUsers((prev) => prev.map((item) => (item.id === user.id ? updated : item)));
      toast.success(`Updated name for ${updated.email}`);
    } catch (err: unknown) {
      setError(userErrorText(err, "Failed to update display name."));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleResetPassword = async (
    user: SupabaseUserSummary,
    nextPassword: string,
  ): Promise<boolean> => {
    if (disabled || busyUserId || !projectRef) return false;
    setBusyUserId(user.id);
    setError(null);
    try {
      const updated = await updateSupabaseUser(projectId, user.id, {
        projectRef,
        password: nextPassword,
      });
      setUsers((prev) => prev.map((item) => (item.id === user.id ? updated : item)));
      toast.success(`Password updated for ${updated.email}`);
      return true;
    } catch (err: unknown) {
      setError(userErrorText(err, "Failed to reset password."));
      return false;
    } finally {
      setBusyUserId(null);
    }
  };

  const handleConfirmDelete = async (): Promise<void> => {
    if (!pendingDelete || disabled || busyUserId || !projectRef) return;
    const target = pendingDelete;
    setBusyUserId(target.id);
    setError(null);
    try {
      await deleteSupabaseUser(projectId, target.id, projectRef);
      setUsers((prev) => prev.filter((item) => item.id !== target.id));
      setPendingDelete(null);
      if (editingUserId === target.id) setEditingUserId(null);
      toast.success(`Deleted ${target.email || target.id}`);
    } catch (err: unknown) {
      setError(userErrorText(err, "Failed to delete Supabase user."));
    } finally {
      setBusyUserId(null);
    }
  };

  const countLabel =
    filteredUsers.length !== users.length
      ? `${filteredUsers.length} of ${users.length}`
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
              Create accounts, reset passwords, delete users, and assign roles (
              <code className="font-mono">admin</code>, <code className="font-mono">staff</code>,{" "}
              <code className="font-mono">customer</code>, or custom) synced to{" "}
              <code className="font-mono">app_metadata.roles</code>.
            </CardDescription>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={loading || !projectRef}
              onClick={() => void loadUsers()}
              aria-label="Refresh Supabase users"
            >
              <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
            </Button>
            <Button
              type="button"
              size="xs"
              variant={showCreate ? "secondary" : "default"}
              disabled={disabled || !projectRef}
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
        {disabled && projectRef && (
          <p className="rounded-md border border-border/70 bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
            Managing Supabase Auth users requires Project Settings permission. Ask a project owner or admin to make changes.
          </p>
        )}

        {!projectRef ? (
          <p className="text-xs text-muted-foreground">
            Link a Supabase project in Authentication settings to manage users and RBAC roles.
          </p>
        ) : (
          <>
            {error && (
              <div className="flex items-start gap-1.5 rounded-md border border-destructive/30 bg-destructive/5 p-2.5 text-xs text-destructive">
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {showCreate && (
              <form
                onSubmit={(e) => void handleCreate(e)}
                className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-2"
              >
                <div className="flex flex-col gap-1">
                  <Label htmlFor="supa-user-email" className="text-xs">
                    Email
                  </Label>
                  <Input
                    id="supa-user-email"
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
                  <Label htmlFor="supa-user-name" className="text-xs">
                    Name (optional)
                  </Label>
                  <Input
                    id="supa-user-name"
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
                  <Label htmlFor="supa-user-password" className="text-xs">
                    Password (min 6 chars)
                  </Label>
                  <Input
                    id="supa-user-password"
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
                  inputId="supa-user-roles"
                  value={rolesInput}
                  disabled={creating || disabled}
                  onChange={setRolesInput}
                />
                <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Switch
                      checked={emailVerified}
                      disabled={creating || disabled}
                      onCheckedChange={setEmailVerified}
                      aria-label="Mark email as verified"
                    />
                    <span>Pre-verify email (can sign in immediately)</span>
                  </label>
                  <div className="flex items-center gap-2">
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
                <Spinner className="size-3.5" />
                Loading users from Supabase…
              </div>
            ) : filteredUsers.length === 0 && !error ? (
              <div className="rounded-lg border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
                {searchQuery.trim() || roleFilter !== "all" ? (
                  "No users match your current search or role filter."
                ) : (
                  <>
                    No users have signed up on this Supabase project yet. Click{" "}
                    <strong>Add User</strong> to create an <code className="font-mono">admin</code>{" "}
                    account.
                  </>
                )}
              </div>
            ) : (
              <div className="divide-y divide-border/70 rounded-lg border border-border/80">
                {filteredUsers.map((user) => {
                  const isBusy = busyUserId === user.id;
                  const isEditing = editingUserId === user.id;
                  const extraRoles = user.roles.filter(
                    (r) => !(PRESET_ROLES as readonly string[]).includes(r),
                  );
                  const allRolesToShow = [...PRESET_ROLES, ...extraRoles];
                  return (
                    <div key={user.id} className="p-3">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-xs font-medium text-foreground">
                              {user.name || user.email || user.id}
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
                          {user.name && user.email && (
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
                                className="h-6 px-2 font-mono text-[10px]"
                                disabled={disabled || isBusy}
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
                              aria-label={`Add custom role for ${user.email || user.id}`}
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
                              aria-label={`Apply custom role for ${user.email || user.id}`}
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
                            aria-label={`Edit ${user.email || user.id}`}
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
                            aria-label={`Delete ${user.email || user.id}`}
                          >
                            {isBusy ? <Spinner className="size-3" /> : <Trash2 className="size-3.5" />}
                          </Button>
                        </div>
                      </div>

                      {isEditing && (
                        <UserInlineEditor
                          userId={user.id}
                          initialName={user.name ?? ""}
                          email={user.email || user.id}
                          disabled={disabled}
                          busy={isBusy}
                          onSaveName={(nextName) => handleSaveName(user, nextName)}
                          onResetPassword={(pw) => handleResetPassword(user, pw)}
                          onClose={() => setEditingUserId(null)}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </CardContent>

      <UserDeleteConfirmDialog
        email={pendingDelete ? pendingDelete.email || pendingDelete.id : null}
        busy={pendingDelete !== null && busyUserId === pendingDelete.id}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </Card>
  );
}
