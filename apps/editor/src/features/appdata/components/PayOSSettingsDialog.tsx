import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { errorMessage } from "@webbuilder/site-runtime/api-error";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTranslation } from "@/features/i18n";
import { deletePayOSConfig, getPayOSStatus, savePayOSConfig } from "../api/appdata.api";

interface Props {
  readonly projectId: string;
  readonly canEdit: boolean;
}

export function PayOSSettingsDialog({ projectId, canEdit }: Props): React.JSX.Element {
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [clientId, setClientId] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [checksumKey, setChecksumKey] = useState("");

  const queryKey = ["appdata", projectId, "payos"] as const;
  const status = useQuery({
    queryKey,
    queryFn: () => getPayOSStatus({ data: { projectId } }),
    enabled: open,
  });

  const save = useMutation({
    mutationFn: () =>
      savePayOSConfig({ data: { projectId, clientId: clientId.trim(), apiKey: apiKey.trim(), checksumKey: checksumKey.trim() } }),
    onSuccess: () => {
      toast.success(t("appdata.payos.savedToast"));
      setClientId("");
      setApiKey("");
      setChecksumKey("");
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: (err) => toast.error(errorMessage(err, t("appdata.payos.saveError"))),
  });

  const remove = useMutation({
    mutationFn: () => deletePayOSConfig({ data: { projectId } }),
    onSuccess: () => {
      toast.success(t("appdata.payos.disconnectedToast"));
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: (err) => toast.error(errorMessage(err, t("appdata.payos.disconnectError"))),
  });

  const handleSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    if (!clientId.trim() || !apiKey.trim() || !checksumKey.trim()) {
      toast.error(t("appdata.payos.requiredError"));
      return;
    }
    save.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="justify-start">
          <CreditCard className="size-3.5" /> {t("appdata.payos.trigger")}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("appdata.payos.title")}</DialogTitle>
          <DialogDescription>
            {t("appdata.payos.desc")}
          </DialogDescription>
        </DialogHeader>

        {status.data?.configured ? (
          <div className="flex items-center justify-between rounded-md border border-border/70 bg-muted/40 px-3 py-2 text-xs">
            <span>
              {t("appdata.payos.connected")} <span className="font-mono">{status.data.clientIdHint}</span>)
            </span>
            {canEdit && (
              <Button type="button" variant="ghost" size="xs" disabled={remove.isPending} onClick={() => remove.mutate()}>
                <Trash2 className="size-3.5 text-destructive" /> {t("appdata.payos.disconnect")}
              </Button>
            )}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">{t("appdata.payos.notConnected")}</p>
        )}

        {canEdit && (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor="payos-client-id" className="text-xs">Client ID</Label>
              <Input id="payos-client-id" value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="x-client-id" />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="payos-api-key" className="text-xs">API Key</Label>
              <Input id="payos-api-key" type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="x-api-key" />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="payos-checksum-key" className="text-xs">Checksum Key</Label>
              <Input id="payos-checksum-key" type="password" value={checksumKey} onChange={(e) => setChecksumKey(e.target.value)} placeholder="Checksum key" />
            </div>
            <DialogFooter>
              <Button type="submit" size="sm" disabled={save.isPending}>
                {save.isPending
                  ? t("appdata.payos.saving")
                  : status.data?.configured
                    ? t("appdata.payos.replaceKeys")
                    : t("appdata.payos.saveKeys")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
