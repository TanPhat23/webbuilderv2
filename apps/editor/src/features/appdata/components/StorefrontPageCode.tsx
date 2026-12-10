import React from "react";
import { toast } from "sonner";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SHOP_PAGE_NOTES, shopPages } from "../lib/shop-pages";

/** Copies the storefront's page code, to paste into a page's code view. */
export function StorefrontPageCode({ showNotes = false }: { readonly showNotes?: boolean }): React.JSX.Element {
  const copy = (): void => {
    const [page] = shopPages();
    navigator.clipboard.writeText(page!.source).then(
      () => toast.success("Storefront copied. Paste it into a page's code view."),
      () => toast.error("Could not copy"),
    );
  };
  return (
    <div className="flex flex-col gap-1.5">
      <Button type="button" variant="outline" size="sm" onClick={copy}>
        <Copy className="size-3.5" /> Copy storefront page code
      </Button>
      {showNotes && (
        <ul className="list-disc pl-4 text-left text-[11px] text-muted-foreground">
          {SHOP_PAGE_NOTES.map((note) => <li key={note}>{note}</li>)}
        </ul>
      )}
    </div>
  );
}
