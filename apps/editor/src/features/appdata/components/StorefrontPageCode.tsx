import React from "react";
import { toast } from "sonner";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SHOP_PAGE_NOTES, shopPages, type ShopPage } from "../lib/shop-pages";

/** Copies the storefront and product detail page code, to paste into a page's code view. */
export function StorefrontPageCode({ showNotes = false }: { readonly showNotes?: boolean }): React.JSX.Element {
  const pages = shopPages();
  const copy = (page: ShopPage): void => {
    navigator.clipboard.writeText(page.source).then(
      () => toast.success(`${page.title} copied. Paste it into a page at ${page.suggestedPath}.`),
      () => toast.error("Could not copy"),
    );
  };
  return (
    <div className="flex flex-col gap-1.5">
      {pages.map((page) => (
        <Button key={page.id} type="button" variant="outline" size="sm" onClick={() => copy(page)}>
          <Copy className="size-3.5" /> Copy {page.id === "shop" ? "storefront" : "product detail"} code
        </Button>
      ))}
      {showNotes && (
        <ul className="list-disc pl-4 text-left text-[11px] text-muted-foreground">
          {SHOP_PAGE_NOTES.map((note) => <li key={note}>{note}</li>)}
        </ul>
      )}
    </div>
  );
}
