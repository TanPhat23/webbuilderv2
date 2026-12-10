import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { newEntityId } from "@webbuilder/site-runtime/lib/entity-id";
import type { ContentField, ContentType } from "../interfaces/cms.interface";

/**
 * Builds a ready-to-use responsive Section containing a Heading and a pre-bound
 * CMSContentGrid card template tailored to the collection's actual schema fields.
 */
export function buildCollectionSectionElement(
  collection: ContentType,
  fields: readonly ContentField[],
  pageId: string,
): EditorElement {
  const sectionId = newEntityId();
  const containerId = newEntityId();
  const headingId = newEntityId();
  const gridId = newEntityId();
  const cardId = newEntityId();

  const imageField = fields.find(
    (f) =>
      f.type === "image" ||
      (f.type === "url" && /img|image|photo|cover|avatar|thumb/i.test(f.name)),
  );
  const badgeField = fields.find((f) => f.type === "select");
  const priceField = fields.find(
    (f) => f.type === "number" && /price|cost|amount/i.test(f.name),
  );
  const summaryField = fields.find(
    (f) => f.type === "textarea" || (f.type === "text" && f.name !== "Title"),
  );

  const collectionSlug =
    collection.slug ||
    collection.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") ||
    "items";

  const cardChildren: EditorElement[] = [];

  if (imageField) {
    cardChildren.push({
      id: newEntityId(),
      pageId,
      parentId: cardId,
      type: "Image",
      name: imageField.name,
      content: "{{title}}",
      src: `{{${imageField.name}}}`,
      tailwindStyles: "w-full h-48 object-cover rounded-lg bg-muted",
      styles: {},
      settings: { objectFit: "cover" },
    });
  }

  if (badgeField) {
    cardChildren.push({
      id: newEntityId(),
      pageId,
      parentId: cardId,
      type: "Span",
      name: badgeField.name,
      content: `{{${badgeField.name}}}`,
      tailwindStyles:
        "inline-flex w-fit items-center rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary",
      styles: {},
      settings: {},
    });
  }

  cardChildren.push({
    id: newEntityId(),
    pageId,
    parentId: cardId,
    type: "Heading",
    name: "Title",
    content: "{{title}}",
    tailwindStyles: "text-lg font-semibold text-card-foreground leading-snug",
    styles: {},
    settings: { level: 3 },
  });

  if (priceField) {
    cardChildren.push({
      id: newEntityId(),
      pageId,
      parentId: cardId,
      type: "Text",
      name: priceField.name,
      content: `$ {{${priceField.name}}}`,
      tailwindStyles: "text-base font-bold text-primary",
      styles: {},
      settings: {},
    });
  }

  if (summaryField) {
    cardChildren.push({
      id: newEntityId(),
      pageId,
      parentId: cardId,
      type: "Text",
      name: summaryField.name,
      content: `{{${summaryField.name}}}`,
      tailwindStyles: "text-sm text-muted-foreground line-clamp-2",
      styles: {},
      settings: {},
    });
  }

  cardChildren.push({
    id: newEntityId(),
    pageId,
    parentId: cardId,
    type: "Link",
    name: "View Link",
    content: "View details →",
    href: `/${collectionSlug}/{{slug}}`,
    tailwindStyles:
      "mt-auto pt-2 text-sm font-medium text-primary hover:underline inline-flex items-center gap-1",
    styles: {},
    settings: {},
  });

  const cardElement: EditorElement = {
    id: cardId,
    pageId,
    parentId: gridId,
    type: "Frame",
    name: `${collection.name} Card`,
    content: "",
    tailwindStyles:
      "flex flex-col gap-2.5 rounded-xl border border-border bg-card p-4 shadow-sm transition-shadow hover:shadow-md",
    styles: {},
    settings: {},
    elements: cardChildren,
  };

  const gridElement: EditorElement = {
    id: gridId,
    pageId,
    parentId: containerId,
    type: "CMSContentGrid",
    name: `${collection.name} Grid`,
    content: "",
    tailwindStyles: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 w-full",
    styles: {},
    settings: {
      contentTypeId: collection.id,
      displayMode: "grid",
      fieldsToShow: fields.map((f) => f.name),
      limit: 12,
      sortBy: "createdAt",
      sortOrder: "desc",
    },
    elements: [cardElement],
  };

  return {
    id: sectionId,
    pageId,
    type: "Section",
    name: `${collection.name} Section`,
    content: "",
    tailwindStyles: "w-full py-12 px-4 sm:px-6 lg:px-8 bg-background",
    styles: {},
    settings: {},
    elements: [
      {
        id: containerId,
        pageId,
        parentId: sectionId,
        type: "Frame",
        name: "Container",
        content: "",
        tailwindStyles: "max-w-6xl mx-auto flex flex-col gap-8",
        styles: {},
        settings: {},
        elements: [
          {
            id: headingId,
            pageId,
            parentId: containerId,
            type: "Heading",
            name: "Section Title",
            content: collection.name,
            tailwindStyles: "text-3xl font-bold tracking-tight text-foreground",
            styles: {},
            settings: { level: 2 },
          },
          gridElement,
        ],
      },
    ],
  };
}
