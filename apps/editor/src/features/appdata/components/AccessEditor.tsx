import React from "react";
import { Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { AccessMode, AppSchema, AppTable, TableAccess } from "../interfaces/appdata.interface";
import { setAccess, usesRoles } from "../lib/schema-editing";

const MODES: ReadonlyArray<{ value: AccessMode; label: string; hint: string }> = [
  { value: "none", label: "Only me (builders)", hint: "Visitors and signed-in users cannot do this." },
  { value: "public", label: "Anyone", hint: "No sign-in needed." },
  { value: "authenticated", label: "Signed-in users", hint: "Any user who is signed in to this site." },
  { value: "owner", label: "The row's owner", hint: "A user can only reach rows they created." },
  { value: "roles", label: "Users with a role", hint: "Signed-in users that hold one of the listed roles." },
  { value: "owner_or_roles", label: "Owner, or users with a role", hint: "The row's owner, plus signed-in users that hold one of the listed roles." },
];

const OPERATIONS: ReadonlyArray<{ key: keyof TableAccess; label: string }> = [
  { key: "read", label: "See rows" },
  { key: "create", label: "Add rows" },
  { key: "update", label: "Edit rows" },
  { key: "delete", label: "Delete rows" },
];

interface Props {
  readonly table: AppTable;
  readonly onEdit: (fn: (current: AppSchema) => AppSchema) => void;
  readonly disabled?: boolean;
  readonly onManageUsers?: () => void;
}

export function AccessEditor({ table, onEdit, disabled, onManageUsers }: Props): React.ReactElement {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          A new table is private. Open only what the site needs; the database enforces these rules, not the page.
        </p>
        {onManageUsers && (
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={onManageUsers}
            className="h-7 gap-1.5 text-xs"
          >
            <Users className="size-3.5" />
            Manage users &amp; roles
          </Button>
        )}
      </div>
      {OPERATIONS.map(({ key, label }) => {
        const rule = table.access[key];
        const mode = rule.mode ?? "none";
        return (
          <div key={key} className="flex flex-wrap items-center gap-3 rounded-lg border border-border/70 bg-card/40 p-3">
            <span className="w-24 text-xs font-medium">{label}</span>
            <Select
              value={mode}
              disabled={disabled}
              onValueChange={(m) => onEdit((s) => setAccess(s, table.id, key, m as AccessMode, rule.roles ?? []))}
            >
              <SelectTrigger className="h-8 w-56 text-xs" aria-label={`Who can ${label.toLowerCase()}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MODES.map((m) => (
                  <SelectItem key={m.value} value={m.value} className="text-xs">
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {usesRoles(mode) ? (
              <Input
                disabled={disabled}
                value={(rule.roles ?? []).join(", ")}
                placeholder="admin, editor"
                aria-label="Roles"
                onChange={(e) =>
                  onEdit((s) =>
                    setAccess(s, table.id, key, mode, e.target.value.split(",").map((r) => r.trim()).filter((r) => r !== "")),
                  )
                }
                className="h-8 min-w-40 flex-1 text-xs"
              />
            ) : (
              <span className="text-[11px] text-muted-foreground">{MODES.find((m) => m.value === mode)?.hint}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
