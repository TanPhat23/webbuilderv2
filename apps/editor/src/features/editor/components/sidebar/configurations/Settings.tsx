
import { Accordion } from "@/components/ui/accordion";
import { ElementType } from "@webbuilder/site-runtime/types/global.type";
import React, { Suspense } from "react";
import { useSelectedElement } from "@/features/editor";
import { DynamicTextConfiguration } from "./DynamicTextConfiguration";

// Lazy-loaded configuration panels — each panel and its dependencies are
// only loaded when the user actually selects the corresponding element type.
// This reduces the initial JS bundle for the editor sidebar significantly.

const LinkConfigurationAccordion = React.lazy(() =>
  import("./LinkConfiguration").then((m) => ({
    default: m.LinkConfigurationAccordion,
  })),
);

const FormConfigurationAccordion = React.lazy(() =>
  import("./FormConfiguration").then((m) => ({
    default: m.FormConfigurationAccordion,
  })),
);

const InputConfiguration = React.lazy(() => import("./InputConfiguration"));

const SelectConfigurationAccordion = React.lazy(() =>
  import("./SelectConfiguration").then((m) => ({
    default: m.SelectConfigurationAccordion,
  })),
);

const ImageConfiguration = React.lazy(() =>
  import("./ImageConfiguration").then((m) => ({
    default: m.ImageConfiguration,
  })),
);

const CarouselConfigurationAccordion = React.lazy(
  () => import("./CarouselConfiguration"),
);

const CMSConfiguration = React.lazy(() => import("./CMSConfiguration"));

// ── New element configuration panels ──

const HeadingConfiguration = React.lazy(() => import("./HeadingConfiguration"));

const VideoConfiguration = React.lazy(() => import("./VideoConfiguration"));

const AudioConfiguration = React.lazy(() => import("./AudioConfiguration"));

const IFrameConfiguration = React.lazy(() => import("./IFrameConfiguration"));

const TextareaConfiguration = React.lazy(
  () => import("./TextareaConfiguration"),
);

const CheckboxConfiguration = React.lazy(
  () => import("./CheckboxConfiguration"),
);

const RadioConfiguration = React.lazy(() => import("./RadioConfiguration"));

const ProgressConfiguration = React.lazy(
  () => import("./ProgressConfiguration"),
);

const BlockquoteConfiguration = React.lazy(
  () => import("./BlockquoteConfiguration"),
);

const CodeConfiguration = React.lazy(() => import("./CodeConfiguration"));

const IconConfiguration = React.lazy(() => import("./IconConfiguration"));

const TableConfiguration = React.lazy(() => import("./TableConfiguration"));

const ButtonConfiguration = React.lazy(() => import("./ButtonConfiguration"));
const SharedSectionConfiguration = React.lazy(() => import("./SharedSectionConfiguration"));
const AuthVisibilityConfiguration = React.lazy(() => import("./AuthVisibilityConfiguration"));
const AdvancedElementConfigurations = React.lazy(
  () => import("./AdvancedElementConfigurations"),
);

/**
 * Lightweight loading placeholder shown while a configuration panel chunk
 * is being fetched. Keeps the sidebar from jumping around.
 */
function ConfigurationFallback() {
  return (
    <div className="flex items-center justify-center py-6">
      <div className="h-5 w-5 animate-spin rounded-full border-2 border-muted-foreground border-t-transparent" />
    </div>
  );
}

export default function Settings() {
  const selectedElement = useSelectedElement();

  const renderChildElement = (type: ElementType): React.ReactNode => {
    if (!type) {
      return null;
    }

    switch (type) {
      case "Section":
      case "Header":
      case "Footer":
      case "Nav":
        return <SharedSectionConfiguration />;
      // Interactive
      case "Link":
        return <LinkConfigurationAccordion />;
      case "Button":
        return <ButtonConfiguration />;

      // Form
      case "Form":
        return <FormConfigurationAccordion />;
      case "Input":
        return <InputConfiguration />;
      case "Textarea":
        return <TextareaConfiguration />;
      case "Select":
        return <SelectConfigurationAccordion />;
      case "Checkbox":
        return <CheckboxConfiguration />;
      case "Radio":
        return <RadioConfiguration />;
      case "Progress":
        return <ProgressConfiguration />;

      // Media
      case "Image":
        return <ImageConfiguration />;
      case "Video":
        return <VideoConfiguration />;
      case "Audio":
        return <AudioConfiguration />;
      case "IFrame":
        return <IFrameConfiguration />;

      // Inline / Leaf
      case "Heading":
        return <HeadingConfiguration />;
      case "Blockquote":
        return <BlockquoteConfiguration />;
      case "Code":
        return <CodeConfiguration />;
      case "Icon":
        return <IconConfiguration />;

      // Table
      case "Table":
        return <TableConfiguration />;

      // Carousel
      case "Carousel":
        return <CarouselConfigurationAccordion />;

      // CMS
      case "CMSContentList":
      case "CMSContentItem":
      case "CMSContentGrid":
        return selectedElement ? <CMSConfiguration /> : null;

      // Interactive, UI Primitives, Rich Forms, Data Viz & Motion
      case "Tabs":
      case "Accordion":
      case "Collapsible":
      case "Badge":
      case "Avatar":
      case "Alert":
      case "Breadcrumb":
      case "Skeleton":
      case "Switch":
      case "Slider":
      case "Rating":
      case "FileUpload":
      case "Chart":
      case "Marquee":
      case "Countdown":
        return <AdvancedElementConfigurations />;

      default:
        return null;
    }
  };

  if (!selectedElement) {
    return null;
  }

  const content = renderChildElement(selectedElement.type);

  return (
    <div className="w-full">
      <DynamicTextConfiguration element={selectedElement} />
      <Accordion type="multiple" className="w-full">
        <Suspense fallback={<ConfigurationFallback />}>
          <React.Fragment key={selectedElement.id}>
            {content}
            <AuthVisibilityConfiguration />
          </React.Fragment>
        </Suspense>
      </Accordion>
    </div>
  );
}
