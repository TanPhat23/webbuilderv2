import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ChangeClass, SchemaPlan } from "../interfaces/appdata.interface";

interface Props {
  readonly open: boolean;
  readonly plan: SchemaPlan | null;
  readonly isApplying: boolean;
  readonly onClose: () => void;
  readonly onApply: (confirmDestructive: boolean) => void;
}

const CLASS_STYLE: Record<
  ChangeClass,
  {
    readonly label: string;
    readonly badgeClass: string;
    readonly cardClass: string;
    readonly icon: React.ComponentType<{ className?: string }>;
  }
> = {
  safe: {
    label: "Safe",
    badgeClass: "bg-emerald-500/15 text-emerald-500 border-emerald-500/30",
    cardClass: "border-border/60 bg-card/50",
    icon: CheckCircle2,
  },
  guarded: {
    label: "Guarded",
    badgeClass: "bg-amber-500/15 text-amber-500 border-amber-500/30",
    cardClass: "border-amber-500/30 bg-amber-500/5",
    icon: AlertTriangle,
  },
  destructive: {
    label: "Destructive",
    badgeClass: "bg-destructive/15 text-destructive border-destructive/30",
    cardClass: "border-destructive/35 bg-destructive/5",
    icon: ShieldAlert,
  },
};

export function MigrationPlanDialog({
  open,
  plan,
  isApplying,
  onClose,
  onApply,
}: Props): React.ReactElement {
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    if (!open) setConfirmed(false);
  }, [open, plan]);

  const isDestructive = plan?.highest === "destructive";
  const stepCount = plan?.steps.length ?? 0;
  const highestMeta = plan ? CLASS_STYLE[plan.highest] : CLASS_STYLE.safe;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !isApplying && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <DialogTitle>Review schema migration</DialogTitle>
            {plan && (
              <Badge variant="outline" className={cn("text-[11px]", highestMeta.badgeClass)}>
                {highestMeta.label}
              </Badge>
            )}
          </div>
          <DialogDescription>
            {plan
              ? stepCount === 0
                ? `Schema v${plan.fromVersion} already matches your draft.`
                : `Migrating schema v${plan.fromVersion} → v${plan.fromVersion + 1} (${stepCount} ${stepCount === 1 ? "step" : "steps"}).`
              : "Review the exact database changes before applying them."}
          </DialogDescription>
        </DialogHeader>

        {plan && stepCount > 0 && (
          <div className="flex max-h-72 flex-col gap-2 overflow-y-auto pr-1">
            {plan.steps.map((step, index) => {
              const meta = CLASS_STYLE[step.class];
              const Icon = meta.icon;
              return (
                <div
                  key={`${step.kind}-${index}-${step.description}`}
                  className={cn("flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs", meta.cardClass)}
                >
                  <Icon
                    className={cn(
                      "mt-0.5 size-4 shrink-0",
                      step.class === "safe" && "text-emerald-500",
                      step.class === "guarded" && "text-amber-500",
                      step.class === "destructive" && "text-destructive",
                    )}
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium text-foreground">{step.description}</span>
                      {step.affectedRows !== undefined && (
                        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                          {step.affectedRows} {step.affectedRows === 1 ? "row" : "rows"}
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[10px] text-muted-foreground">{step.kind}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {isDestructive && (
          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs">
            <Checkbox
              checked={confirmed}
              onCheckedChange={(v) => setConfirmed(v === true)}
              className="mt-0.5"
            />
            <span className="text-foreground">
              I understand this migration includes destructive changes that hide or remove data from the listed tables or columns.
            </span>
          </label>
        )}

        <DialogFooter>
          <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={isApplying}>
            Cancel
          </Button>
          {plan && stepCount > 0 && (
            <Button
              type="button"
              size="sm"
              variant={isDestructive ? "destructive" : "default"}
              disabled={isApplying || (isDestructive && !confirmed)}
              onClick={() => onApply(isDestructive)}
            >
              {isApplying
                ? "Applying…"
                : `Apply migration (v${plan.fromVersion} → v${plan.fromVersion + 1})`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
