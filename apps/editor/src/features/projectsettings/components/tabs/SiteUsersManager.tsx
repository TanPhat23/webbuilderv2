import { useCallback, useEffect, useMemo, useState, type ReactElement } from "react";
import { useTranslation } from "@/features/i18n";
import { toast } from "sonner";
import {
  createSiteUser,
  deleteSiteUser,
  listSiteUsersPage,
  revokeSiteUserSessions,
  updateSiteUser,
  type SiteUserRecord,
} from "../../services/siteUsers.service";
import { userErrorText, validateRoleList } from "./userManagerHelpers";
import {
  UserManagerView,
  type CreateUserInput,
  type ManagedUserItem,
} from "./UserManagerPrimitives";

export interface SiteUsersManagerProps {
  readonly projectId: string;
  readonly disabled: boolean;
  readonly embedded?: boolean;
  readonly onOpenAuthSettings?: () => void;
}

export function SiteUsersManager({
  projectId,
  disabled,
  embedded = false,
  onOpenAuthSettings,
}: SiteUsersManagerProps): ReactElement {
  const [users, setUsers] = useState<readonly SiteUserRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");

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
      setError(userErrorText(err, "Failed to load site users."));
    } finally {
      setLoading(false);
    }
  }, [projectId, debouncedQuery, roleFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (input: CreateUserInput): Promise<string | null> => {
    const roleErr = validateRoleList(input.roles);
    if (roleErr) return roleErr;
    try {
      const created = await createSiteUser(projectId, {
        email: input.email,
        password: input.password,
        name: input.name,
        roles: input.roles,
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
      toast.success(`Created account for ${created.email}`);
      return null;
    } catch (err: unknown) {
      return userErrorText(err, "Failed to create site user.");
    }
  };

  const handleChangeRoles = async (
    user: ManagedUserItem,
    nextRoles: readonly string[],
  ): Promise<void> => {
    if (disabled || busyUserId) return;
    setBusyUserId(user.id);
    setError(null);
    try {
      const updated = await updateSiteUser(projectId, user.id, { roles: nextRoles });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      toast.success(`Updated roles for ${updated.email}`);
    } catch (err: unknown) {
      setError(userErrorText(err, "Failed to update user roles."));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleToggleVerified = async (user: ManagedUserItem): Promise<void> => {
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
      setError(userErrorText(err, "Failed to update verification status."));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleSaveName = async (
    user: ManagedUserItem,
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
      setError(userErrorText(err, "Failed to update display name."));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleResetPassword = async (
    user: ManagedUserItem,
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
      setError(userErrorText(err, "Failed to reset password."));
      return false;
    } finally {
      setBusyUserId(null);
    }
  };

  const handleRevokeSessions = async (user: ManagedUserItem): Promise<void> => {
    if (disabled || busyUserId) return;
    setBusyUserId(user.id);
    setError(null);
    try {
      const updated = await revokeSiteUserSessions(projectId, user.id);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      toast.success(`Signed out ${updated.email} everywhere`);
    } catch (err: unknown) {
      setError(userErrorText(err, "Failed to revoke sessions."));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleDeleteUser = async (user: ManagedUserItem): Promise<boolean> => {
    if (disabled || busyUserId) return false;
    setBusyUserId(user.id);
    setError(null);
    try {
      await deleteSiteUser(projectId, user.id);
      setUsers((prev) => prev.filter((u) => u.id !== user.id));
      setTotal((prev) => Math.max(0, prev - 1));
      toast.success(`Deleted ${user.email}`);
      return true;
    } catch (err: unknown) {
      setError(userErrorText(err, "Failed to delete user."));
      return false;
    } finally {
      setBusyUserId(null);
    }
  };

  const normalizedUsers = useMemo<readonly ManagedUserItem[]>(
    () =>
      users.map((u) => ({
        id: u.id,
        email: u.email,
        name: u.name,
        roles: u.roles,
        emailVerified: Boolean(u.emailVerified),
      })),
    [users],
  );

  const { t } = useTranslation();
  return (
    <UserManagerView
      title={embedded ? t("projectSettings.users.titleEmbedded") : t("projectSettings.users.titleSite")}
      description={t("projectSettings.users.desc")}
      providerLabel={t("projectSettings.users.providerBuiltIn")}
      showProviderBadge={!embedded}
      users={normalizedUsers}
      totalCount={total}
      loading={loading}
      error={error}
      readOnlyNotice={t("projectSettings.users.readOnly")}
      disabled={disabled}
      busyUserId={busyUserId}
      searchQuery={searchQuery}
      roleFilter={roleFilter}
      hasActiveFilters={Boolean(debouncedQuery || roleFilter !== "all")}
      onSearchQueryChange={setSearchQuery}
      onRoleFilterChange={setRoleFilter}
      onRefresh={() => void load()}
      onOpenAuthSettings={onOpenAuthSettings}
      onCreateUser={handleCreate}
      onChangeRoles={handleChangeRoles}
      onToggleVerified={handleToggleVerified}
      onSaveName={handleSaveName}
      onResetPassword={handleResetPassword}
      onRevokeSessions={handleRevokeSessions}
      onDeleteUser={handleDeleteUser}
    />
  );
}
