import { useContext, type ReactNode } from "react";
import { Accordion } from "@/components/ui/accordion";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EditorContext } from "@/features/editor/context/EditorContext";
import { useCMSContentTypes } from "@/features/cms/hooks/useCMSContent";
import { ConfigSelectInput, ConfigSwitch, ConfigTextInput } from "./_shared/ConfigInputs";
import { useUpdateElement } from "@/features/editor";
import { useSelectedElement } from "@/features/editor";
import { FormElement, FormSettings } from "@/features/editor";
import {
  AccordionSection,
  ConfigField,
  ConfigPanel,
  ConfigSection,
  looseSettingUpdater,
  SectionDivider,
} from "./_shared";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import {
  FileText,
  Globe,
  Send,
  ShieldCheck,
  Settings2,
  ExternalLink,
  ArrowRight,
  CheckCircle2,
  Database,
  Lock,
} from "lucide-react";

interface MethodOption {
  value: string;
  label: string;
  description: string;
  icon: ReactNode;
}

const METHOD_OPTIONS: MethodOption[] = [
  {
    value: "post",
    label: "POST",
    description: "Send data in the request body",
    icon: <Send className="h-3 w-3" />,
  },
  {
    value: "get",
    label: "GET",
    description: "Send data as URL parameters",
    icon: <Globe className="h-3 w-3" />,
  },
];

const TARGET_OPTIONS = [
  { value: "_self", label: "Same tab" },
  { value: "_blank", label: "New tab" },
  { value: "_parent", label: "Parent frame" },
  { value: "_top", label: "Top frame" },
];

const ENCODING_OPTIONS = [
  { value: "application/x-www-form-urlencoded", label: "URL Encoded" },
  { value: "multipart/form-data", label: "Multipart" },
  { value: "text/plain", label: "Plain Text" },
];

export const FormConfigurationAccordion = () => {
  const editorContext = useContext(EditorContext);
  const projectId = editorContext?.projectId ?? undefined;
  const { data: contentTypes = [] } = useCMSContentTypes(projectId);
  const updateElement = useUpdateElement();
  const selectedElement = useSelectedElement();

  if (!selectedElement || selectedElement.type !== "Form") {
    return null;
  }

  const settings: Partial<FormSettings> =
    (selectedElement as FormElement).settings || {};

  const updateSetting = looseSettingUpdater(
    updateElement,
    selectedElement.id,
    settings,
  );

  const hasAction = !!settings.action && settings.action.length > 0;
  const isExternalAction =
    hasAction &&
    (settings.action!.startsWith("http://") ||
      settings.action!.startsWith("https://"));

  return (
    <ConfigPanel
      value="form-settings"
      icon={<FileText className="h-3.5 w-3.5" />}
      title="Form Settings"
      trailing={
        hasAction && <CheckCircle2 className="h-3 w-3 text-emerald-500/60" />
      }
    >
      <Accordion
        type="multiple"
        defaultValue={["general", "validation", "advanced"]}
        className="w-full"
      >
        {/* ── General ── */}
        <AccordionSection
          value="general"
          title="General"
          icon={<Globe />}
          nested
        >
          {/* Supabase Auth Flow Binding */}
          <ConfigField
            label="Supabase Auth Action"
            htmlFor="form-authAction"
            hint="Wire this form directly to Supabase Auth (configure your Supabase URL and Anon Key in Project Settings → Auth)."
          >
            <Select
              value={settings.authAction || "__none__"}
              onValueChange={(value) => {
                const nextAction = value === "__none__" ? undefined : value;
                updateElement(selectedElement.id, {
                  settings: {
                    ...settings,
                    authAction: nextAction as FormSettings["authAction"],
                    ...(nextAction ? { collectionId: "" } : {}),
                    ...(nextAction && projectId ? { projectId } : {}),
                  },
                });
              }}
            >
              <SelectTrigger
                id="form-authAction"
                className="h-7 w-[150px] px-2 text-[11px] rounded-md"
              >
                <SelectValue placeholder="None" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="__none__">None</SelectItem>
                  <SelectItem value="login">Sign In (Email &amp; Password)</SelectItem>
                  <SelectItem value="signup">Sign Up</SelectItem>
                  <SelectItem value="magic-link">Magic Link (Email)</SelectItem>
                  <SelectItem value="forgot-password">Forgot Password (Email)</SelectItem>
                  <SelectItem value="reset-password">Reset Password</SelectItem>
                  <SelectItem value="update-profile">Update Profile</SelectItem>
                  <SelectItem value="change-password">Change Password</SelectItem>
                  <SelectItem value="logout">Sign Out</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </ConfigField>

          {settings.authAction && (
            <div className="rounded-md border border-border bg-muted/40 px-2.5 py-2 text-[10px] text-muted-foreground space-y-1">
              <p className="font-medium text-foreground">Expected input names:</p>
              {settings.authAction === "login" && (
                <p>
                  <code className="font-mono">email</code> and{" "}
                  <code className="font-mono">password</code> + a Submit button.
                </p>
              )}
              {settings.authAction === "signup" && (
                <p>
                  <code className="font-mono">email</code>,{" "}
                  <code className="font-mono">password</code>, optional{" "}
                  <code className="font-mono">name</code> + a Submit button.
                </p>
              )}
              {settings.authAction === "magic-link" && (
                <p>
                  <code className="font-mono">email</code> + a Submit button.
                </p>
              )}
              {settings.authAction === "forgot-password" && (
                <p>
                  <code className="font-mono">email</code> + a Submit button.
                </p>
              )}
              {settings.authAction === "reset-password" && (
                <p>
                  <code className="font-mono">password</code> and optional{" "}
                  <code className="font-mono">confirmPassword</code> + a Submit button.
                </p>
              )}
              {settings.authAction === "update-profile" && (
                <p>
                  Any of <code className="font-mono">name</code>,{" "}
                  <code className="font-mono">avatarUrl</code>,{" "}
                  <code className="font-mono">email</code> + a Submit button.
                </p>
              )}
              {settings.authAction === "change-password" && (
                <p>
                  <code className="font-mono">currentPassword</code>,{" "}
                  <code className="font-mono">newPassword</code>, optional{" "}
                  <code className="font-mono">confirmPassword</code> + a Submit button.
                </p>
              )}
              {settings.authAction === "logout" && (
                <p>Just a Submit button — clears the visitor&apos;s session cookie.</p>
              )}
            </div>
          )}

          {settings.authAction && settings.authAction !== "login" && settings.authAction !== "logout" && (
            <ConfigTextInput
              label="Success Message"
              hint="Shown inline after completing this auth action."
              vertical
              id="form-authSuccessMessage"
              name="successMessage"
              value={settings.successMessage || ""}
              onValueChange={(value) => updateSetting("successMessage", value)}
              placeholder={
                settings.authAction === "magic-link"
                  ? "Check your email for a sign-in link."
                  : settings.authAction === "forgot-password"
                    ? "If an account exists for that email, a password reset link has been sent."
                    : settings.authAction === "reset-password"
                      ? "Your password has been updated."
                      : settings.authAction === "update-profile"
                        ? "Your profile has been updated."
                        : settings.authAction === "change-password"
                          ? "Your password has been changed."
                          : "Check your email to confirm your account."
              }
              className="h-7 w-full px-2 text-[11px] rounded-md"
            />
          )}

          <SectionDivider />

          {/* Managed CMS Collection Binding */}
          <ConfigField
            label="Submit to Collection"
            htmlFor="form-collectionId"
            hint="Automatically save submissions into a project CMS collection (enable Public Form Submissions in CMS Manager)."
          >
            <Select
              value={settings.collectionId || "__none__"}
              onValueChange={(value) => {
                const nextId = value === "__none__" ? "" : value;
                updateElement(selectedElement.id, {
                  settings: {
                    ...settings,
                    collectionId: nextId,
                    ...(nextId ? { authAction: undefined } : {}),
                    ...(nextId && projectId ? { projectId } : {}),
                  },
                });
              }}
            >
              <SelectTrigger
                id="form-collectionId"
                className="h-7 w-[150px] px-2 text-[11px] rounded-md"
              >
                <SelectValue placeholder="None (custom URL)" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="__none__">None (custom URL)</SelectItem>
                  {contentTypes.map((ct) => (
                    <SelectItem key={ct.id} value={ct.id}>
                      <div className="flex items-center gap-1.5">
                        <Database className="size-3 text-muted-foreground" />
                        <span>{ct.name}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </ConfigField>

          {settings.collectionId && (
            <ConfigTextInput
              label="Success Message"
              hint="Shown inline after a visitor submits this form."
              vertical
              id="form-successMessage"
              name="successMessage"
              value={settings.successMessage || ""}
              onValueChange={(value) => updateSetting("successMessage", value)}
              placeholder="Thanks! Your submission was received."
              className="h-7 w-full px-2 text-[11px] rounded-md"
            />
          )}

          <SectionDivider />

          {/* Action URL */}
          <ConfigTextInput
            label="Action URL"
            hint="The URL where the form data will be submitted. Use a relative path for same-origin or an absolute URL for external endpoints."
            id="form-action"
            name="action"
            value={settings.action || ""}
            onValueChange={(value) => updateSetting("action", value)}
            placeholder="/api/submit"
            className="h-7 w-full max-w-[160px] px-2 text-[11px] font-mono rounded-md"
          />

          {/* URL type indicator */}
          {hasAction && (
            <div className="flex items-center gap-1.5 pl-0.5 animate-in fade-in-0 slide-in-from-top-1 duration-150">
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium",
                  isExternalAction
                    ? "bg-blue-500/10 text-blue-600 dark:text-blue-400"
                    : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
                )}
              >
                {isExternalAction ? (
                  <>
                    <ExternalLink className="h-2.5 w-2.5" />
                    External endpoint
                  </>
                ) : (
                  <>
                    <ArrowRight className="h-2.5 w-2.5" />
                    Internal endpoint
                  </>
                )}
              </span>
            </div>
          )}

          <SectionDivider />

          {/* Method */}
          <ConfigSelectInput
            id="form-method"
            label="Method"
            hint="HTTP method for form submission. POST is recommended for data mutations."
            value={settings.method || "post"}
            onValueChange={(value) => updateSetting("method", value)}
            options={METHOD_OPTIONS}
            className="h-7 w-[100px] px-2 text-[11px] rounded-md"
            optionLabelClassName="font-mono text-[11px]"
          />

          {/* Encoding Type */}
          <ConfigSelectInput
            id="form-encType"
            label="Encoding"
            hint="How form data is encoded when sent. Use 'Multipart' for file uploads."
            value={settings.encType || "application/x-www-form-urlencoded"}
            onValueChange={(value) => updateSetting("encType", value)}
            options={ENCODING_OPTIONS}
          />

          {/* Auto Complete */}
          <ConfigField
            label="Autocomplete"
            htmlFor="form-autoComplete"
            hint="Enable or disable browser autocomplete for all form fields."
          >
            <Select
              value={settings.autoComplete || "on"}
              onValueChange={(value) => updateSetting("autoComplete", value)}
            >
              <SelectTrigger
                id="form-autoComplete"
                className="h-7 w-[80px] px-2 text-[11px] rounded-md"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="on">On</SelectItem>
                <SelectItem value="off">Off</SelectItem>
              </SelectContent>
            </Select>
          </ConfigField>

          {/* Target */}
          <ConfigField
            label="Target"
            htmlFor="form-target"
            hint="Where to display the response after form submission."
          >
            <Select
              value={settings.target || "_self"}
              onValueChange={(value) => updateSetting("target", value)}
            >
              <SelectTrigger
                id="form-target"
                className="h-7 w-[110px] px-2 text-[11px] rounded-md"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TARGET_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    <div className="flex items-center gap-1.5">
                      {opt.value === "_blank" && (
                        <ExternalLink className="h-3 w-3 text-muted-foreground" />
                      )}
                      <span>{opt.label}</span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </ConfigField>
        </AccordionSection>

        {/* ── Validation ── */}
        <AccordionSection
          value="validation"
          title="Validation"
          icon={<ShieldCheck />}
          nested
        >
          <ConfigSwitch
            label="Validate on submit"
            hint="Enable client-side validation before form submission. This will check all input rules before allowing the form to submit."
            id="validate-on-submit"
            checked={!!settings.validateOnSubmit}
            onCheckedChange={(checked) => updateSetting("validateOnSubmit", checked)}
          />

          {/* Validation status */}
          <div className="flex items-center gap-1.5 pl-0.5 animate-in fade-in-0 duration-150">
            {settings.validateOnSubmit ? (
              <>
                <ShieldCheck className="h-3 w-3 text-emerald-500/60" />
                <span className="text-[10px] text-emerald-600/60 dark:text-emerald-400/60">
                  Client-side validation active
                </span>
              </>
            ) : (
              <>
                <ShieldCheck className="h-3 w-3 text-muted-foreground/40" />
                <span className="text-[10px] text-muted-foreground/50">
                  No client-side validation — browser defaults apply
                </span>
              </>
            )}
          </div>
        </AccordionSection>

        {/* ── Advanced ── */}
        <AccordionSection
          value="advanced"
          title="Advanced"
          icon={<Settings2 />}
          nested
        >
          {/* Redirect URL */}
          <ConfigTextInput
            label="Redirect URL"
            hint="URL to redirect to after successful form submission."
            vertical
            id="form-redirectUrl"
            name="redirectUrl"
            value={settings.redirectUrl || ""}
            onValueChange={(value) => updateSetting("redirectUrl", value)}
            placeholder="/thank-you"
            className="h-7 w-full px-2 text-[11px] font-mono rounded-md"
          />

          <SectionDivider />

          {/* No Validate */}
          <ConfigSwitch
            label="No validate (HTML)"
            hint="Disable the browser's built-in form validation. Use this if you handle validation entirely in JavaScript."
            id="form-noValidate"
            checked={!!settings.noValidate}
            onCheckedChange={(checked) => updateSetting("noValidate", checked)}
          />

          {/* Custom submit */}
          <ConfigSwitch
            label="Handle submit in my code"
            hint="Use this with a form library such as React Hook Form or Formik. The exported code won't bind this form's submit interactions, so your own onSubmit runs unopposed. Adding onSubmit to the form in the Code tab turns this on."
            id="form-customSubmit"
            checked={!!settings.customSubmit}
            onCheckedChange={(checked) => updateSetting("customSubmit", checked)}
          />

          {/* Accept Charset */}
          <ConfigTextInput
            label="Charset"
            hint="Character encoding for form submission. Almost always UTF-8."
            id="form-acceptCharset"
            name="acceptCharset"
            value={settings.acceptCharset || ""}
            onValueChange={(value) => updateSetting("acceptCharset", value)}
            placeholder="UTF-8"
            className="h-7 w-[90px] px-2 text-[11px] font-mono rounded-md"
          />

          {/* Security summary */}
          <div className="flex flex-col gap-1 pt-1 animate-in fade-in-0 duration-150">
            <div className="flex items-center gap-1.5 pl-0.5">
              <Lock className="h-3 w-3 text-muted-foreground/40" />
              <span className="text-[10px] text-muted-foreground/50 leading-tight">
                {settings.noValidate
                  ? "Browser validation disabled — ensure JS validation is in place"
                  : "Browser validation enabled"}
              </span>
            </div>
            {isExternalAction && (
              <div className="flex items-center gap-1.5 pl-0.5">
                <ExternalLink className="h-3 w-3 text-amber-500/50" />
                <span className="text-[10px] text-amber-600/50 dark:text-amber-400/50 leading-tight">
                  Submitting to an external endpoint — ensure CORS is
                  configured
                </span>
              </div>
            )}
          </div>
        </AccordionSection>
      </Accordion>
    </ConfigPanel>
  );
};
