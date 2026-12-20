import { useEffect, useState, type FormEvent, type ReactElement } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  PRESET_ROLES,
  addCustomRoleToList,
  getUserInitials,
  toggleRoleInList,
} from "./userManagerHelpers";

const FILTER_OPTIONS = ["all", ...PRESET_ROLES] as const;

export interface ManagedUserItem {
  readonly id: string;
  readonly email: string;
  readonly name?: string;
  readonly roles: readonly string[];
  readonly emailVerified: boolean;
}

export interface CreateUserInput {
  readonly email: string;
  readonly name?: string;
  readonly password: string;
  readonly roles: readonly string[];
  readonly emailVerified?: boolean;
}

interface RolePillProps {
  readonly role: string;
}

function RolePill({ role }: RolePillProps): ReactElement {
  const isAdmin = role === "admin";
  return (
    <Badge
      variant={isAdmin ? "default" : "secondary"}
      className={cn(
        "h-5 gap-1 px-1.5 font-mono text-[10px] font-medium",
        !isAdmin && "border border-border/60 bg-muted/60 text-foreground",
      )}
    >
      {isAdmin && <Shield className="size-2.5" />}
      {role}
    </Badge>
  );
}

interface RoleSelectorChipsProps {
  readonly roles: readonly string[];
  readonly disabled: boolean;
  readonly onChange: (nextRoles: string[]) => void;
}

function RoleSelectorChips({
  roles,
  disabled,
  onChange,
}: RoleSelectorChipsProps): ReactElement {
  const [customDraft, setCustomDraft] = useState("");
  const [customError, setCustomError] = useState<string | null>(null);

  const extraRoles = roles.filter(
    (role) => !(PRESET_ROLES as readonly string[]).includes(role),
  );
  const visibleRoles = [...PRESET_ROLES, ...extraRoles];

  const handleAddCustom = (): void => {
    const result = addCustomRoleToList(roles, customDraft);
    if (!result.ok) {
      setCustomError(result.error);
      return;
    }
    setCustomError(null);
    setCustomDraft("");
    onChange(result.roles);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1.5">
        {visibleRoles.map((role) => {
          const active = roles.includes(role);
          return (
            <button
              key={role}
              type="button"
              disabled={disabled}
              onClick={() => onChange(toggleRoleInList(roles, role))}
              className={cn(
                "inline-flex h-7 items-center gap-1 rounded-md border px-2.5 font-mono text-[11px] font-medium transition-colors disabled:opacity-50",
                active
                  ? role === "admin"
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-primary/60 bg-secondary text-foreground"
                  : "border-border/80 bg-background text-muted-foreground hover:border-border hover:text-foreground",
              )}
            >
              {active ? <Check className="size-3" /> : <Plus className="size-3 opacity-60" />}
              {role}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-1.5">
        <Input
          type="text"
          value={customDraft}
          disabled={disabled}
          placeholder="Add custom role (e.g. manager)"
          aria-label="Add custom role"
          className="h-8 font-mono text-xs"
          onChange={(e) => {
            setCustomDraft(e.target.value);
            if (customError) setCustomError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleAddCustom();
            }
          }}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled || !customDraft.trim()}
          className="h-8 shrink-0 px-2.5 text-xs"
          onClick={handleAddCustom}
        >
          Add
        </Button>
      </div>
      {customError && <p className="text-[11px] text-destructive">{customError}</p>}
    </div>
  );
}

interface RolePickerPopoverProps {
  readonly user: ManagedUserItem;
  readonly disabled: boolean;
  readonly busy: boolean;
  readonly onChangeRoles: (nextRoles: readonly string[]) => Promise<void>;
}

function RolePickerPopover({
  user,
  disabled,
  busy,
  onChangeRoles,
}: RolePickerPopoverProps): ReactElement {
  const [open, setOpen] = useState(false);
  const [customDraft, setCustomDraft] = useState("");
  const [customError, setCustomError] = useState<string | null>(null);

  const extraRoles = user.roles.filter(
    (role) => !(PRESET_ROLES as readonly string[]).includes(role),
  );
  const allRoles = [...PRESET_ROLES, ...extraRoles];

  const handleToggle = async (role: string): Promise<void> => {
    await onChangeRoles(toggleRoleInList(user.roles, role));
  };

  const handleAddCustom = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    const result = addCustomRoleToList(user.roles, customDraft);
    if (!result.ok) {
      setCustomError(result.error);
      return;
    }
    setCustomError(null);
    setCustomDraft("");
    await onChangeRoles(result.roles);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled || busy}
          className="group inline-flex flex-wrap items-center gap-1 rounded-md px-1 py-0.5 -mx-1 transition-colors hover:bg-muted/70 disabled:opacity-60"
          aria-label={`Change roles for ${user.email}`}
        >
          {user.roles.map((role) => (
            <RolePill key={role} role={role} />
          ))}
          {!disabled && (
            <ChevronDown className="ml-0.5 size-3 text-muted-foreground opacity-50 transition-opacity group-hover:opacity-100" />
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-60 p-2">
        <p className="px-2 pb-1.5 text-[11px] font-medium text-muted-foreground">
          Assign roles
        </p>
        <div className="flex flex-col gap-0.5">
          {allRoles.map((role) => {
            const active = user.roles.includes(role);
            return (
              <button
                key={role}
                type="button"
                disabled={busy}
                onClick={() => void handleToggle(role)}
                className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-accent disabled:opacity-60"
              >
                <span className="flex items-center gap-2 font-mono">
                  {role === "admin" && <Shield className="size-3 text-primary" />}
                  {role}
                </span>
                <span
                  className={cn(
                    "flex size-4 items-center justify-center rounded border",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border",
                  )}
                >
                  {active && <Check className="size-3" />}
                </span>
              </button>
            );
          })}
        </div>

        <form
          onSubmit={(e) => void handleAddCustom(e)}
          className="mt-2 border-t border-border/60 pt-2"
        >
          <div className="flex items-center gap-1">
            <Input
              value={customDraft}
              disabled={busy}
              placeholder="Custom role…"
              className="h-7 font-mono text-[11px]"
              onChange={(e) => {
                setCustomDraft(e.target.value);
                if (customError) setCustomError(null);
              }}
            />
            <Button
              type="submit"
              size="xs"
              variant="secondary"
              disabled={busy || !customDraft.trim()}
              className="h-7 px-2"
            >
              Add
            </Button>
          </div>
          {customError && (
            <p className="mt-1 px-0.5 text-[10px] text-destructive">{customError}</p>
          )}
        </form>
      </PopoverContent>
    </Popover>
  );
}

interface PasswordInputProps {
  readonly id: string;
  readonly value: string;
  readonly disabled: boolean;
  readonly placeholder: string;
  readonly required?: boolean;
  readonly onChange: (value: string) => void;
}

function PasswordInput({
  id,
  value,
  disabled,
  placeholder,
  required = false,
  onChange,
}: PasswordInputProps): ReactElement {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <Input
        id={id}
        type={visible ? "text" : "password"}
        required={required}
        minLength={6}
        maxLength={72}
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        autoComplete="new-password"
        className="h-9 pr-9 text-xs"
        onChange={(e) => onChange(e.target.value)}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={visible ? "Hide password" : "Show password"}
        onClick={() => setVisible((prev) => !prev)}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
      >
        {visible ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
      </button>
    </div>
  );
}

interface AddUserDialogProps {
  readonly open: boolean;
  readonly providerLabel: string;
  readonly supportsPreVerify: boolean;
  readonly disabled: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onCreate: (input: CreateUserInput) => Promise<string | null>;
}

function AddUserDialog({
  open,
  providerLabel,
  supportsPreVerify,
  disabled,
  onOpenChange,
  onCreate,
}: AddUserDialogProps): ReactElement {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [roles, setRoles] = useState<string[]>(["admin"]);
  const [emailVerified, setEmailVerified] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setEmail("");
      setName("");
      setPassword("");
      setRoles(["admin"]);
      setEmailVerified(true);
      setSubmitError(null);
    }
  }, [open]);

  const handleSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (disabled || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    const err = await onCreate({
      email: email.trim(),
      name: name.trim() || undefined,
      password,
      roles: roles.length > 0 ? roles : ["customer"],
      ...(supportsPreVerify ? { emailVerified } : {}),
    });
    setSubmitting(false);
    if (err) {
      setSubmitError(err);
      return;
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!submitting) onOpenChange(next); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add user</DialogTitle>
          <DialogDescription>
            Create a new account in {providerLabel} and choose their access level.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
          {submitError && (
            <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="add-user-email" className="text-xs">
              Email address
            </Label>
            <Input
              id="add-user-email"
              type="email"
              required
              autoFocus
              value={email}
              disabled={submitting || disabled}
              placeholder="admin@store.com"
              className="h-9 text-xs"
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="add-user-name" className="text-xs">
                Name <span className="text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="add-user-name"
                type="text"
                maxLength={160}
                value={name}
                disabled={submitting || disabled}
                placeholder="Store Admin"
                className="h-9 text-xs"
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="add-user-password" className="text-xs">
                Password <span className="text-muted-foreground">(6+ chars)</span>
              </Label>
              <PasswordInput
                id="add-user-password"
                required
                value={password}
                disabled={submitting || disabled}
                placeholder="Min. 6 characters"
                onChange={setPassword}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label className="text-xs">Roles</Label>
            <RoleSelectorChips
              roles={roles}
              disabled={submitting || disabled}
              onChange={setRoles}
            />
          </div>

          {supportsPreVerify && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/25 px-3 py-2.5">
              <div className="flex flex-col gap-0.5">
                <span className="text-xs font-medium">Verify email immediately</span>
                <span className="text-[11px] text-muted-foreground">
                  Allow sign-in without a confirmation email.
                </span>
              </div>
              <Switch
                checked={emailVerified}
                disabled={submitting || disabled}
                onCheckedChange={setEmailVerified}
                aria-label="Verify email immediately"
              />
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={submitting}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={submitting || disabled}>
              {submitting ? (
                <Spinner className="mr-1.5 size-3.5" />
              ) : (
                <Plus className="mr-1.5 size-3.5" />
              )}
              Create user
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface EditUserDialogProps {
  readonly user: ManagedUserItem | null;
  readonly disabled: boolean;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onSaveName: (user: ManagedUserItem, name: string) => Promise<void>;
  readonly onChangeRoles: (user: ManagedUserItem, roles: readonly string[]) => Promise<void>;
  readonly onToggleVerified: (user: ManagedUserItem) => Promise<void>;
  readonly onResetPassword: (user: ManagedUserItem, password: string) => Promise<boolean>;
  readonly onRevokeSessions?: (user: ManagedUserItem) => Promise<void>;
}

function EditUserDialog({
  user,
  disabled,
  busy,
  onClose,
  onSaveName,
  onChangeRoles,
  onToggleVerified,
  onResetPassword,
  onRevokeSessions,
}: EditUserDialogProps): ReactElement {
  const [nameDraft, setNameDraft] = useState("");
  const [passwordDraft, setPasswordDraft] = useState("");

  useEffect(() => {
    setNameDraft(user?.name ?? "");
    setPasswordDraft("");
  }, [user?.id, user?.name]);

  const handleNameSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (!user || disabled || busy) return;
    await onSaveName(user, nameDraft.trim());
  };

  const handlePasswordSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (!user || disabled || busy || passwordDraft.length < 6) return;
    const ok = await onResetPassword(user, passwordDraft);
    if (ok) setPasswordDraft("");
  };

  return (
    <Dialog open={user !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        {user && (
          <>
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                  {getUserInitials(user.name, user.email)}
                </div>
                <div className="min-w-0">
                  <DialogTitle className="truncate text-sm">
                    {user.name || user.email}
                  </DialogTitle>
                  <DialogDescription className="truncate text-xs">
                    {user.email}
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <div className="flex flex-col gap-4">
              <form onSubmit={(e) => void handleNameSubmit(e)} className="flex flex-col gap-1.5">
                <Label htmlFor="edit-user-name" className="text-xs">
                  Display name
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="edit-user-name"
                    type="text"
                    maxLength={160}
                    value={nameDraft}
                    disabled={disabled || busy}
                    placeholder="Full name"
                    className="h-9 text-xs"
                    onChange={(e) => setNameDraft(e.target.value)}
                  />
                  <Button
                    type="submit"
                    size="sm"
                    variant="secondary"
                    disabled={disabled || busy || nameDraft.trim() === (user.name ?? "").trim()}
                    className="h-9 shrink-0"
                  >
                    Save
                  </Button>
                </div>
              </form>

              <div className="flex flex-col gap-1.5">
                <Label className="text-xs">Roles</Label>
                <RoleSelectorChips
                  roles={user.roles}
                  disabled={disabled || busy}
                  onChange={(nextRoles) => void onChangeRoles(user, nextRoles)}
                />
              </div>

              <div className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/25 px-3 py-2.5">
                <div className="flex flex-col gap-0.5">
                  <span className="text-xs font-medium">Email verified</span>
                  <span className="text-[11px] text-muted-foreground">
                    {user.emailVerified
                      ? "Confirmed and ready to sign in."
                      : "Marked unverified until confirmed."}
                  </span>
                </div>
                <Switch
                  checked={user.emailVerified}
                  disabled={disabled || busy}
                  onCheckedChange={() => void onToggleVerified(user)}
                  aria-label="Email verified"
                />
              </div>

              <form
                onSubmit={(e) => void handlePasswordSubmit(e)}
                className="flex flex-col gap-1.5 border-t border-border/60 pt-4"
              >
                <Label htmlFor="edit-user-password" className="text-xs">
                  Reset password
                </Label>
                <div className="flex items-center gap-2">
                  <div className="flex-1">
                    <PasswordInput
                      id="edit-user-password"
                      value={passwordDraft}
                      disabled={disabled || busy}
                      placeholder="New password (min. 6 chars)"
                      onChange={setPasswordDraft}
                    />
                  </div>
                  <Button
                    type="submit"
                    size="sm"
                    variant="outline"
                    disabled={disabled || busy || passwordDraft.length < 6}
                    className="h-9 shrink-0 gap-1.5"
                  >
                    <KeyRound className="size-3.5" />
                    Update
                  </Button>
                </div>
              </form>
            </div>

            <DialogFooter className="flex-row items-center justify-between sm:justify-between">
              {onRevokeSessions ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={disabled || busy}
                  className="gap-1.5 text-xs"
                  onClick={() => void onRevokeSessions(user)}
                >
                  <LogOut className="size-3.5" />
                  Sign out everywhere
                </Button>
              ) : (
                <span />
              )}
              <Button type="button" size="sm" onClick={onClose}>
                Done
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export interface UserDeleteConfirmDialogProps {
  readonly email: string | null;
  readonly busy: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}

export function UserDeleteConfirmDialog({
  email,
  busy,
  onCancel,
  onConfirm,
}: UserDeleteConfirmDialogProps): ReactElement {
  return (
    <AlertDialog
      open={email !== null}
      onOpenChange={(open) => {
        if (!open && !busy) onCancel();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete user account?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently deletes{" "}
            <strong className="font-mono text-foreground">{email}</strong> and revokes
            their access to your site. This cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy} onClick={onCancel}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={busy}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={(e) => {
              e.preventDefault();
              onConfirm();
            }}
          >
            {busy ? <Spinner className="mr-1.5 size-3.5" /> : null}
            Delete user
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export interface UserManagerViewProps {
  readonly title?: string;
  readonly description?: string;
  readonly providerLabel: string;
  readonly showProviderBadge?: boolean;
  readonly users: readonly ManagedUserItem[];
  readonly totalCount: number;
  readonly loading: boolean;
  readonly error: string | null;
  readonly readOnlyNotice?: string;
  readonly disabled: boolean;
  readonly actionDisabled?: boolean;
  readonly busyUserId: string | null;
  readonly searchQuery: string;
  readonly roleFilter: string;
  readonly hasActiveFilters: boolean;
  readonly supportsPreVerify?: boolean;
  readonly emptyConfigurationNotice?: string;
  readonly onSearchQueryChange: (value: string) => void;
  readonly onRoleFilterChange: (role: string) => void;
  readonly onRefresh: () => void;
  readonly onOpenAuthSettings?: () => void;
  readonly onCreateUser: (input: CreateUserInput) => Promise<string | null>;
  readonly onChangeRoles: (user: ManagedUserItem, nextRoles: readonly string[]) => Promise<void>;
  readonly onToggleVerified: (user: ManagedUserItem) => Promise<void>;
  readonly onSaveName: (user: ManagedUserItem, name: string) => Promise<void>;
  readonly onResetPassword: (user: ManagedUserItem, password: string) => Promise<boolean>;
  readonly onRevokeSessions?: (user: ManagedUserItem) => Promise<void>;
  readonly onDeleteUser: (user: ManagedUserItem) => Promise<boolean>;
}

export function UserManagerView({
  title = "Users",
  description = "Manage visitor and admin accounts for your site.",
  providerLabel,
  showProviderBadge = true,
  users,
  totalCount,
  loading,
  error,
  readOnlyNotice,
  disabled,
  actionDisabled = false,
  busyUserId,
  searchQuery,
  roleFilter,
  hasActiveFilters,
  supportsPreVerify = false,
  emptyConfigurationNotice,
  onSearchQueryChange,
  onRoleFilterChange,
  onRefresh,
  onOpenAuthSettings,
  onCreateUser,
  onChangeRoles,
  onToggleVerified,
  onSaveName,
  onResetPassword,
  onRevokeSessions,
  onDeleteUser,
}: UserManagerViewProps): ReactElement {
  const [addOpen, setAddOpen] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ManagedUserItem | null>(null);

  const editingUser = editingUserId
    ? users.find((u) => u.id === editingUserId) ?? null
    : null;

  const countText =
    totalCount > users.length ? `${users.length} of ${totalCount}` : `${totalCount}`;

  const handleConfirmDelete = async (): Promise<void> => {
    if (!pendingDelete) return;
    const deleted = await onDeleteUser(pendingDelete);
    if (deleted) {
      if (editingUserId === pendingDelete.id) setEditingUserId(null);
      setPendingDelete(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-foreground">{title}</h3>
            {showProviderBadge && (
              <Badge variant="outline" className="h-5 text-[10px] font-medium text-muted-foreground">
                {providerLabel}
              </Badge>
            )}
            {!loading && !emptyConfigurationNotice && (
              <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
                {countText}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
        </div>

        <div className="flex items-center gap-1.5">
          {onOpenAuthSettings && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs"
              onClick={onOpenAuthSettings}
            >
              <Settings2 className="size-3.5" />
              Auth settings
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 w-8 p-0"
            disabled={loading || actionDisabled}
            onClick={onRefresh}
            aria-label="Refresh users"
            title="Refresh users"
          >
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            disabled={disabled || actionDisabled}
            onClick={() => setAddOpen(true)}
          >
            <UserPlus className="size-3.5" />
            Add user
          </Button>
        </div>
      </div>

      {disabled && readOnlyNotice && (
        <p className="rounded-lg border border-border/70 bg-muted/35 px-3 py-2 text-xs text-muted-foreground">
          {readOnlyNotice}
        </p>
      )}

      {emptyConfigurationNotice ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/15 px-6 py-10 text-center">
          <p className="text-xs text-muted-foreground">{emptyConfigurationNotice}</p>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={searchQuery}
                placeholder="Search by name or email…"
                aria-label="Search users"
                className="h-8 pl-8 pr-7 text-xs"
                onChange={(e) => onSearchQueryChange(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => onSearchQueryChange("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            <div className="inline-flex w-fit items-center rounded-lg border border-border/70 bg-muted/30 p-0.5">
              {FILTER_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => onRoleFilterChange(option)}
                  className={cn(
                    "h-6 rounded-md px-2.5 text-[11px] font-medium capitalize transition-colors",
                    roleFilter === option
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="flex items-start justify-between gap-3 rounded-lg border border-destructive/35 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                <span>{error}</span>
              </div>
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={loading}
                onClick={onRefresh}
                className="shrink-0 border-destructive/30 text-destructive hover:bg-destructive/10"
              >
                Retry
              </Button>
            </div>
          )}

          <div className="overflow-hidden rounded-xl border border-border/80 bg-card">
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted-foreground">
                <Spinner className="size-4" />
                Loading users…
              </div>
            ) : users.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
                <div className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <Users className="size-5" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-medium text-foreground">
                    {hasActiveFilters ? "No matching users" : "No users yet"}
                  </p>
                  <p className="max-w-xs text-xs text-muted-foreground">
                    {hasActiveFilters
                      ? "Try clearing your search or switching the role filter."
                      : "Visitors who sign up appear here automatically, or add an admin account manually."}
                  </p>
                </div>
                {hasActiveFilters ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs"
                    onClick={() => {
                      onSearchQueryChange("");
                      onRoleFilterChange("all");
                    }}
                  >
                    Clear filters
                  </Button>
                ) : (
                  !error && (
                    <Button
                      type="button"
                      size="sm"
                      className="h-8 gap-1.5 text-xs"
                      disabled={disabled || actionDisabled}
                      onClick={() => setAddOpen(true)}
                    >
                      <UserPlus className="size-3.5" />
                      Add first user
                    </Button>
                  )
                )}
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/30 hover:bg-muted/30">
                    <TableHead className="h-9 pl-4 text-[11px] font-medium text-muted-foreground">
                      User
                    </TableHead>
                    <TableHead className="h-9 text-[11px] font-medium text-muted-foreground">
                      Roles
                    </TableHead>
                    <TableHead className="h-9 text-[11px] font-medium text-muted-foreground">
                      Status
                    </TableHead>
                    <TableHead className="h-9 w-12 pr-4 text-right text-[11px] font-medium text-muted-foreground">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map((user) => {
                    const isBusy = busyUserId === user.id;
                    return (
                      <TableRow key={user.id} className={cn(isBusy && "opacity-70")}>
                        <TableCell className="py-3 pl-4">
                          <div className="flex items-center gap-2.5">
                            <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-foreground/80">
                              {getUserInitials(user.name, user.email)}
                            </div>
                            <div className="min-w-0">
                              <div className="truncate text-xs font-medium text-foreground">
                                {user.name || user.email}
                              </div>
                              {user.name && (
                                <div className="truncate text-[11px] text-muted-foreground">
                                  {user.email}
                                </div>
                              )}
                            </div>
                          </div>
                        </TableCell>

                        <TableCell className="py-3">
                          <RolePickerPopover
                            user={user}
                            disabled={disabled}
                            busy={isBusy}
                            onChangeRoles={(nextRoles) => onChangeRoles(user, nextRoles)}
                          />
                        </TableCell>

                        <TableCell className="py-3">
                          <button
                            type="button"
                            disabled={disabled || isBusy}
                            onClick={() => void onToggleVerified(user)}
                            title={
                              user.emailVerified
                                ? "Click to mark unverified"
                                : "Click to mark verified"
                            }
                            className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background px-2 py-0.5 text-[11px] font-medium transition-colors hover:bg-muted disabled:opacity-60"
                          >
                            <span
                              className={cn(
                                "size-1.5 rounded-full",
                                user.emailVerified ? "bg-emerald-500" : "bg-amber-500",
                              )}
                            />
                            <span
                              className={
                                user.emailVerified
                                  ? "text-foreground"
                                  : "text-muted-foreground"
                              }
                            >
                              {user.emailVerified ? "Verified" : "Unverified"}
                            </span>
                          </button>
                        </TableCell>

                        <TableCell className="py-3 pr-4 text-right">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                disabled={disabled || isBusy}
                                className="size-7 text-muted-foreground hover:text-foreground"
                                aria-label={`Actions for ${user.email}`}
                              >
                                {isBusy ? (
                                  <Spinner className="size-3.5" />
                                ) : (
                                  <MoreHorizontal className="size-4" />
                                )}
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-44">
                              <DropdownMenuItem
                                className="text-xs"
                                onClick={() => setEditingUserId(user.id)}
                              >
                                <Pencil className="size-3.5" />
                                Edit user
                              </DropdownMenuItem>
                              {onRevokeSessions && (
                                <DropdownMenuItem
                                  className="text-xs"
                                  onClick={() => void onRevokeSessions(user)}
                                >
                                  <LogOut className="size-3.5" />
                                  Sign out everywhere
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                variant="destructive"
                                className="text-xs"
                                onClick={() => setPendingDelete(user)}
                              >
                                <Trash2 className="size-3.5" />
                                Delete user
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </div>
        </>
      )}

      <AddUserDialog
        open={addOpen}
        providerLabel={providerLabel}
        supportsPreVerify={supportsPreVerify}
        disabled={disabled || actionDisabled}
        onOpenChange={setAddOpen}
        onCreate={onCreateUser}
      />

      <EditUserDialog
        user={editingUser}
        disabled={disabled}
        busy={editingUser !== null && busyUserId === editingUser.id}
        onClose={() => setEditingUserId(null)}
        onSaveName={onSaveName}
        onChangeRoles={onChangeRoles}
        onToggleVerified={onToggleVerified}
        onResetPassword={onResetPassword}
        onRevokeSessions={onRevokeSessions}
      />

      <UserDeleteConfirmDialog
        email={pendingDelete?.email ?? null}
        busy={pendingDelete !== null && busyUserId === pendingDelete.id}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
