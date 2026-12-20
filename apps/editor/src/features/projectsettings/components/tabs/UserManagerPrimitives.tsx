import { useState, type FormEvent, type ReactElement } from "react";
import { KeyRound, LogOut, Search, X } from "lucide-react";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import {
  PRESET_ROLES,
  parseRoleList,
  toggleRoleInList,
} from "./userManagerHelpers";

const FILTER_OPTIONS = ["all", ...PRESET_ROLES] as const;

interface UserToolbarProps {
  readonly searchQuery: string;
  readonly onSearchQueryChange: (value: string) => void;
  readonly roleFilter: string;
  readonly onRoleFilterChange: (role: string) => void;
  readonly countLabel?: string;
}

export function UserToolbar({
  searchQuery,
  onSearchQueryChange,
  roleFilter,
  onRoleFilterChange,
  countLabel,
}: UserToolbarProps): ReactElement {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div className="relative flex-1 sm:max-w-xs">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={searchQuery}
          placeholder="Search by email or name…"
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

      <div className="flex flex-wrap items-center gap-1">
        {FILTER_OPTIONS.map((option) => (
          <Button
            key={option}
            type="button"
            size="xs"
            variant={roleFilter === option ? "secondary" : "ghost"}
            className="h-6 px-2 font-mono text-[10px] capitalize"
            onClick={() => onRoleFilterChange(option)}
          >
            {option}
          </Button>
        ))}
        {countLabel && (
          <span className="ml-1 text-[11px] tabular-nums text-muted-foreground">
            {countLabel}
          </span>
        )}
      </div>
    </div>
  );
}

interface CreateRoleSelectorProps {
  readonly inputId: string;
  readonly value: string;
  readonly disabled: boolean;
  readonly onChange: (value: string) => void;
}

export function CreateRoleSelector({
  inputId,
  value,
  disabled,
  onChange,
}: CreateRoleSelectorProps): ReactElement {
  const selected = parseRoleList(value);
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={inputId} className="text-xs">
        Roles
      </Label>
      <div className="flex flex-wrap items-center gap-1">
        {PRESET_ROLES.map((role) => {
          const active = selected.includes(role);
          return (
            <Button
              key={role}
              type="button"
              size="xs"
              variant={active ? "default" : "outline"}
              disabled={disabled}
              className="h-6 px-2 font-mono text-[10px]"
              onClick={() => onChange(toggleRoleInList(selected, role).join(", "))}
            >
              {role}
            </Button>
          );
        })}
      </div>
      <Input
        id={inputId}
        type="text"
        value={value}
        disabled={disabled}
        placeholder="admin, staff"
        className="h-8 font-mono text-xs"
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

interface UserInlineEditorProps {
  readonly userId: string;
  readonly initialName: string;
  readonly email: string;
  readonly disabled: boolean;
  readonly busy: boolean;
  readonly onSaveName: (name: string) => Promise<void>;
  readonly onResetPassword: (password: string) => Promise<boolean>;
  readonly onRevokeSessions?: () => Promise<void>;
  readonly onClose: () => void;
}

export function UserInlineEditor({
  userId,
  initialName,
  email,
  disabled,
  busy,
  onSaveName,
  onResetPassword,
  onRevokeSessions,
  onClose,
}: UserInlineEditorProps): ReactElement {
  const [nameDraft, setNameDraft] = useState(initialName);
  const [passwordDraft, setPasswordDraft] = useState("");

  const handleNameSubmit = (e: FormEvent): void => {
    e.preventDefault();
    if (disabled || busy) return;
    void onSaveName(nameDraft.trim());
  };

  const handlePasswordSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (disabled || busy || passwordDraft.length < 6) return;
    const ok = await onResetPassword(passwordDraft);
    if (ok) {
      setPasswordDraft("");
    }
  };

  return (
    <div className="mt-2 grid gap-3 rounded-md border border-border/80 bg-muted/30 p-3 sm:grid-cols-2">
      <form
        onSubmit={handleNameSubmit}
        className="flex flex-col gap-1.5"
      >
        <Label htmlFor={`edit-name-${userId}`} className="text-[11px]">
          Display name
        </Label>
        <div className="flex items-center gap-1.5">
          <Input
            id={`edit-name-${userId}`}
            type="text"
            value={nameDraft}
            maxLength={160}
            disabled={disabled || busy}
            placeholder="Full name"
            className="h-8 text-xs"
            onChange={(e) => setNameDraft(e.target.value)}
          />
          <Button
            type="submit"
            size="xs"
            variant="secondary"
            disabled={disabled || busy || nameDraft.trim() === initialName.trim()}
            className="h-8 shrink-0"
          >
            {busy ? <Spinner className="size-3" /> : "Save"}
          </Button>
        </div>
      </form>

      <form
        onSubmit={(e) => void handlePasswordSubmit(e)}
        className="flex flex-col gap-1.5"
      >
        <Label htmlFor={`edit-password-${userId}`} className="text-[11px]">
          Set new password (min 6 chars)
        </Label>
        <div className="flex items-center gap-1.5">
          <Input
            id={`edit-password-${userId}`}
            type="password"
            value={passwordDraft}
            minLength={6}
            maxLength={72}
            disabled={disabled || busy}
            placeholder="New password"
            autoComplete="new-password"
            className="h-8 text-xs"
            onChange={(e) => setPasswordDraft(e.target.value)}
          />
          <Button
            type="submit"
            size="xs"
            variant="outline"
            disabled={disabled || busy || passwordDraft.length < 6}
            className="h-8 shrink-0 gap-1"
          >
            <KeyRound className="size-3" />
            Reset
          </Button>
        </div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2 sm:col-span-2">
        <span className="truncate text-[11px] text-muted-foreground">
          {onRevokeSessions
            ? `Changing password or roles signs out ${email} automatically.`
            : `Updating password takes effect immediately for ${email}.`}
        </span>
        <div className="flex items-center gap-1.5">
          {onRevokeSessions && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={disabled || busy}
              className="h-7 gap-1 text-[11px]"
              onClick={() => void onRevokeSessions()}
            >
              <LogOut className="size-3" />
              Sign out everywhere
            </Button>
          )}
          <Button
            type="button"
            size="xs"
            variant="ghost"
            className="h-7 text-[11px]"
            onClick={onClose}
          >
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}

interface UserDeleteConfirmDialogProps {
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
    <AlertDialog open={email !== null} onOpenChange={(open) => { if (!open && !busy) onCancel(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete user account?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently deletes <strong className="font-mono text-foreground">{email}</strong> and
            revokes their access to your site. This cannot be undone.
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
            {busy ? <Spinner className="mr-1 size-3.5" /> : null}
            Delete user
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
