import { useCallback, useEffect, useMemo, useState, type ReactElement } from "react";
import { toast } from "sonner";
import {
  createSupabaseUser,
  deleteSupabaseUser,
  listSupabaseUsers,
  updateSupabaseUser,
  updateSupabaseUserRoles,
  type SupabaseUserSummary,
} from "../../services/supabaseIntegration.service";
import {
  matchesUserFilter,
  userErrorText,
  validateRoleList,
} from "./userManagerHelpers";
import {
  UserManagerView,
  type CreateUserInput,
  type ManagedUserItem,
} from "./UserManagerPrimitives";

export interface SupabaseUsersManagerProps {
  readonly projectId: string;
  readonly supabaseUrl: string;
  readonly disabled: boolean;
  readonly embedded?: boolean;
  readonly onOpenAuthSettings?: () => void;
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
  embedded = false,
  onOpenAuthSettings,
}: SupabaseUsersManagerProps): ReactElement {
  const projectRef = extractRefFromSupabaseUrl(supabaseUrl);
  const [users, setUsers] = useState<readonly SupabaseUserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");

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
          "Could not load Supabase users. Make sure your Supabase account is connected and the project is linked.",
        ),
      );
    } finally {
      setLoading(false);
    }
  }, [projectId, projectRef]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const normalizedUsers = useMemo<readonly ManagedUserItem[]>(
    () =>
      users
        .filter((u) => matchesUserFilter(u, searchQuery, roleFilter))
        .map((u) => ({
          id: u.id,
          email: u.email || u.id,
          name: u.name,
          roles: u.roles,
          emailVerified: u.emailVerified,
        })),
    [users, searchQuery, roleFilter],
  );

  const handleCreate = async (input: CreateUserInput): Promise<string | null> => {
    if (!projectRef) return "Link a Supabase project first.";
    const roleErr = validateRoleList(input.roles);
    if (roleErr) return roleErr;
    try {
      const created = await createSupabaseUser(projectId, {
        projectRef,
        email: input.email,
        password: input.password,
        name: input.name,
        roles: input.roles,
        emailVerified: input.emailVerified ?? true,
      });
      setUsers((prev) => [created, ...prev]);
      toast.success(`Created Supabase user ${created.email}`);
      return null;
    } catch (err: unknown) {
      return userErrorText(err, "Failed to create Supabase user.");
    }
  };

  const handleChangeRoles = async (
    user: ManagedUserItem,
    nextRoles: readonly string[],
  ): Promise<void> => {
    if (disabled || busyUserId) return;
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

  const handleToggleVerified = async (user: ManagedUserItem): Promise<void> => {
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
    user: ManagedUserItem,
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
    user: ManagedUserItem,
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

  const handleDeleteUser = async (user: ManagedUserItem): Promise<boolean> => {
    if (disabled || busyUserId || !projectRef) return false;
    setBusyUserId(user.id);
    setError(null);
    try {
      await deleteSupabaseUser(projectId, user.id, projectRef);
      setUsers((prev) => prev.filter((item) => item.id !== user.id));
      toast.success(`Deleted ${user.email}`);
      return true;
    } catch (err: unknown) {
      setError(userErrorText(err, "Failed to delete Supabase user."));
      return false;
    } finally {
      setBusyUserId(null);
    }
  };

  return (
    <UserManagerView
      title={embedded ? "Users" : "Site accounts"}
      description="Create accounts, assign roles, reset passwords, and manage email verification."
      providerLabel="Supabase Auth"
      showProviderBadge={!embedded}
      users={normalizedUsers}
      totalCount={users.length}
      loading={loading}
      error={error}
      readOnlyNotice="Managing Supabase Auth users requires Project Settings permission. Ask a project owner or admin to make changes."
      disabled={disabled}
      actionDisabled={!projectRef}
      busyUserId={busyUserId}
      searchQuery={searchQuery}
      roleFilter={roleFilter}
      hasActiveFilters={Boolean(searchQuery.trim() || roleFilter !== "all")}
      supportsPreVerify
      emptyConfigurationNotice={
        !projectRef
          ? "Link a Supabase project in Authentication settings to manage users and roles."
          : undefined
      }
      onSearchQueryChange={setSearchQuery}
      onRoleFilterChange={setRoleFilter}
      onRefresh={() => void loadUsers()}
      onOpenAuthSettings={onOpenAuthSettings}
      onCreateUser={handleCreate}
      onChangeRoles={handleChangeRoles}
      onToggleVerified={handleToggleVerified}
      onSaveName={handleSaveName}
      onResetPassword={handleResetPassword}
      onDeleteUser={handleDeleteUser}
    />
  );
}
