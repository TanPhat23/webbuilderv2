import type { InputSettings } from "@webbuilder/site-runtime/types/elements";
import type { ElementTemplate } from "@webbuilder/site-runtime/types/global.type";
import type { CustomComponent } from "../types";

export const loginFormComponent: CustomComponent = {
  component: {
    type: "Form",
    name: "Supabase Login Form",
    content: "",
    tailwindStyles:
      "w-full max-w-md mx-auto rounded-xl border border-zinc-200 bg-white p-6 md:p-8 shadow-sm flex flex-col gap-4",
    settings: {
      authAction: "login",
      method: "post",
    },
    elements: [
      {
        type: "Heading",
        name: "LoginHeading",
        content: "Sign in to your account",
        tailwindStyles: "text-2xl font-semibold tracking-tight text-zinc-900",
        settings: { level: 2 },
      },
      {
        type: "Text",
        name: "LoginSubtitle",
        content: "Enter your email and password to continue.",
        tailwindStyles: "text-sm text-zinc-500 -mt-2",
      },
      {
        type: "Frame",
        name: "EmailField",
        content: "",
        tailwindStyles: "flex flex-col gap-1.5 w-full",
        elements: [
          {
            type: "Label",
            content: "Email",
            tailwindStyles: "text-sm font-medium text-zinc-700",
          },
          {
            type: "Input",
            content: "",
            tailwindStyles:
              "w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900",
            settings: {
              name: "email",
              type: "email",
              placeholder: "you@example.com",
              required: true,
              autoComplete: "email",
            },
          },
        ],
      },
      {
        type: "Frame",
        name: "PasswordField",
        content: "",
        tailwindStyles: "flex flex-col gap-1.5 w-full",
        elements: [
          {
            type: "Label",
            content: "Password",
            tailwindStyles: "text-sm font-medium text-zinc-700",
          },
          {
            type: "Input",
            content: "",
            tailwindStyles:
              "w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900",
            settings: {
              name: "password",
              type: "password",
              placeholder: "••••••••",
              required: true,
              autoComplete: "current-password",
            },
          },
        ],
      },
      {
        type: "Button",
        name: "LoginSubmit",
        content: "Sign In",
        tailwindStyles:
          "w-full rounded-md bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-zinc-800 transition-colors cursor-pointer",
        settings: {
          buttonType: "submit",
        },
      },
    ],
  },
};

export const signupFormComponent: CustomComponent = {
  component: {
    type: "Form",
    name: "Supabase Sign Up Form",
    content: "",
    tailwindStyles:
      "w-full max-w-md mx-auto rounded-xl border border-zinc-200 bg-white p-6 md:p-8 shadow-sm flex flex-col gap-4",
    settings: {
      authAction: "signup",
      method: "post",
      successMessage: "Check your email to confirm your account.",
    },
    elements: [
      {
        type: "Heading",
        name: "SignupHeading",
        content: "Create your account",
        tailwindStyles: "text-2xl font-semibold tracking-tight text-zinc-900",
        settings: { level: 2 },
      },
      {
        type: "Text",
        name: "SignupSubtitle",
        content: "Sign up with your email to get started.",
        tailwindStyles: "text-sm text-zinc-500 -mt-2",
      },
      {
        type: "Frame",
        name: "NameField",
        content: "",
        tailwindStyles: "flex flex-col gap-1.5 w-full",
        elements: [
          {
            type: "Label",
            content: "Full name",
            tailwindStyles: "text-sm font-medium text-zinc-700",
          },
          {
            type: "Input",
            content: "",
            tailwindStyles:
              "w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900",
            settings: {
              name: "name",
              type: "text",
              placeholder: "Ada Lovelace",
              autoComplete: "name",
            },
          },
        ],
      },
      {
        type: "Frame",
        name: "EmailField",
        content: "",
        tailwindStyles: "flex flex-col gap-1.5 w-full",
        elements: [
          {
            type: "Label",
            content: "Email",
            tailwindStyles: "text-sm font-medium text-zinc-700",
          },
          {
            type: "Input",
            content: "",
            tailwindStyles:
              "w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900",
            settings: {
              name: "email",
              type: "email",
              placeholder: "you@example.com",
              required: true,
              autoComplete: "email",
            },
          },
        ],
      },
      {
        type: "Frame",
        name: "PasswordField",
        content: "",
        tailwindStyles: "flex flex-col gap-1.5 w-full",
        elements: [
          {
            type: "Label",
            content: "Password",
            tailwindStyles: "text-sm font-medium text-zinc-700",
          },
          {
            type: "Input",
            content: "",
            tailwindStyles:
              "w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900",
            settings: {
              name: "password",
              type: "password",
              placeholder: "At least 6 characters",
              required: true,
              autoComplete: "new-password",
            },
          },
        ],
      },
      {
        type: "Button",
        name: "SignupSubmit",
        content: "Create Account",
        tailwindStyles:
          "w-full rounded-md bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-zinc-800 transition-colors cursor-pointer",
        settings: {
          buttonType: "submit",
        },
      },
    ],
  },
};

export const magicLinkFormComponent: CustomComponent = {
  component: {
    type: "Form",
    name: "Supabase Magic Link Form",
    content: "",
    tailwindStyles:
      "w-full max-w-md mx-auto rounded-xl border border-zinc-200 bg-white p-6 md:p-8 shadow-sm flex flex-col gap-4",
    settings: {
      authAction: "magic-link",
      method: "post",
      successMessage: "Check your inbox for your sign-in link.",
    },
    elements: [
      {
        type: "Heading",
        name: "MagicLinkHeading",
        content: "Passwordless sign in",
        tailwindStyles: "text-2xl font-semibold tracking-tight text-zinc-900",
        settings: { level: 2 },
      },
      {
        type: "Text",
        name: "MagicLinkSubtitle",
        content: "We'll email you a one-click sign-in link.",
        tailwindStyles: "text-sm text-zinc-500 -mt-2",
      },
      {
        type: "Frame",
        name: "EmailField",
        content: "",
        tailwindStyles: "flex flex-col gap-1.5 w-full",
        elements: [
          {
            type: "Label",
            content: "Email",
            tailwindStyles: "text-sm font-medium text-zinc-700",
          },
          {
            type: "Input",
            content: "",
            tailwindStyles:
              "w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900",
            settings: {
              name: "email",
              type: "email",
              placeholder: "you@example.com",
              required: true,
              autoComplete: "email",
            },
          },
        ],
      },
      {
        type: "Button",
        name: "MagicLinkSubmit",
        content: "Send Sign-In Link",
        tailwindStyles:
          "w-full rounded-md bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-zinc-800 transition-colors cursor-pointer",
        settings: {
          buttonType: "submit",
        },
      },
    ],
  },
};

const FORM_CONTAINER_CLASS =
  "w-full max-w-md mx-auto rounded-xl border border-zinc-200 bg-white p-6 md:p-8 shadow-sm flex flex-col gap-4";
const FIELD_GROUP_CLASS = "flex flex-col gap-1.5 w-full";
const LABEL_CLASS = "text-sm font-medium text-zinc-700";
const INPUT_CLASS =
  "w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900";
const SUBMIT_CLASS =
  "w-full rounded-md bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-zinc-800 transition-colors cursor-pointer";

function fieldGroup(
  name: string,
  label: string,
  inputSettings: InputSettings,
): ElementTemplate {
  return {
    type: "Frame",
    name: `${name}Field`,
    content: "",
    tailwindStyles: FIELD_GROUP_CLASS,
    elements: [
      {
        type: "Label",
        content: label,
        tailwindStyles: LABEL_CLASS,
      },
      {
        type: "Input",
        content: "",
        tailwindStyles: INPUT_CLASS,
        settings: inputSettings,
      },
    ],
  };
}

export const forgotPasswordFormComponent: CustomComponent = {
  component: {
    type: "Form",
    name: "Supabase Forgot Password Form",
    content: "",
    tailwindStyles: FORM_CONTAINER_CLASS,
    settings: {
      authAction: "forgot-password",
      method: "post",
      successMessage:
        "If an account exists for that email, a password reset link has been sent.",
    },
    elements: [
      {
        type: "Heading",
        name: "ForgotPasswordHeading",
        content: "Forgot your password?",
        tailwindStyles: "text-2xl font-semibold tracking-tight text-zinc-900",
        settings: { level: 2 },
      },
      {
        type: "Text",
        name: "ForgotPasswordSubtitle",
        content: "Enter your email and we'll send you a reset link.",
        tailwindStyles: "text-sm text-zinc-500 -mt-2",
      },
      fieldGroup("Email", "Email", {
        name: "email",
        type: "email",
        placeholder: "you@example.com",
        required: true,
        autoComplete: "email",
      }),
      {
        type: "Button",
        name: "ForgotPasswordSubmit",
        content: "Send Reset Link",
        tailwindStyles: SUBMIT_CLASS,
        settings: { buttonType: "submit" },
      },
    ],
  },
};

export const resetPasswordFormComponent: CustomComponent = {
  component: {
    type: "Form",
    name: "Supabase Reset Password Form",
    content: "",
    tailwindStyles: FORM_CONTAINER_CLASS,
    settings: {
      authAction: "reset-password",
      method: "post",
      successMessage: "Your password has been updated.",
    },
    elements: [
      {
        type: "Heading",
        name: "ResetPasswordHeading",
        content: "Set a new password",
        tailwindStyles: "text-2xl font-semibold tracking-tight text-zinc-900",
        settings: { level: 2 },
      },
      {
        type: "Text",
        name: "ResetPasswordSubtitle",
        content: "Choose a strong new password for your account.",
        tailwindStyles: "text-sm text-zinc-500 -mt-2",
      },
      fieldGroup("NewPassword", "New Password", {
        name: "password",
        type: "password",
        placeholder: "••••••••",
        required: true,
        autoComplete: "new-password",
      }),
      fieldGroup("ConfirmPassword", "Confirm Password", {
        name: "confirmPassword",
        type: "password",
        placeholder: "••••••••",
        required: true,
        autoComplete: "new-password",
      }),
      {
        type: "Button",
        name: "ResetPasswordSubmit",
        content: "Update Password",
        tailwindStyles: SUBMIT_CLASS,
        settings: { buttonType: "submit" },
      },
    ],
  },
};

export const updateProfileFormComponent: CustomComponent = {
  component: {
    type: "Form",
    name: "Supabase Update Profile Form",
    content: "",
    tailwindStyles: FORM_CONTAINER_CLASS,
    settings: {
      authAction: "update-profile",
      method: "post",
      successMessage: "Your profile has been updated.",
    },
    elements: [
      {
        type: "Heading",
        name: "ProfileHeading",
        content: "Account profile",
        tailwindStyles: "text-2xl font-semibold tracking-tight text-zinc-900",
        settings: { level: 2 },
      },
      {
        type: "Text",
        name: "ProfileSubtitle",
        content: "Update your name, avatar URL, or email address.",
        tailwindStyles: "text-sm text-zinc-500 -mt-2",
      },
      fieldGroup("Name", "Full Name", {
        name: "name",
        type: "text",
        placeholder: "Ada Lovelace",
        defaultValue: "{{user.name}}",
        autoComplete: "name",
      }),
      fieldGroup("Email", "Email", {
        name: "email",
        type: "email",
        placeholder: "you@example.com",
        defaultValue: "{{user.email}}",
        autoComplete: "email",
      }),
      fieldGroup("AvatarUrl", "Avatar URL", {
        name: "avatarUrl",
        type: "url",
        placeholder: "https://example.com/avatar.png",
        defaultValue: "{{user.avatarUrl}}",
      }),
      {
        type: "Button",
        name: "ProfileSubmit",
        content: "Save Profile",
        tailwindStyles: SUBMIT_CLASS,
        settings: { buttonType: "submit" },
      },
    ],
  },
};

export const changePasswordFormComponent: CustomComponent = {
  component: {
    type: "Form",
    name: "Supabase Change Password Form",
    content: "",
    tailwindStyles: FORM_CONTAINER_CLASS,
    settings: {
      authAction: "change-password",
      method: "post",
      successMessage: "Your password has been changed.",
    },
    elements: [
      {
        type: "Heading",
        name: "ChangePasswordHeading",
        content: "Change password",
        tailwindStyles: "text-2xl font-semibold tracking-tight text-zinc-900",
        settings: { level: 2 },
      },
      {
        type: "Text",
        name: "ChangePasswordSubtitle",
        content: "Verify your current password before setting a new one.",
        tailwindStyles: "text-sm text-zinc-500 -mt-2",
      },
      fieldGroup("CurrentPassword", "Current Password", {
        name: "currentPassword",
        type: "password",
        placeholder: "••••••••",
        required: true,
        autoComplete: "current-password",
      }),
      fieldGroup("NewPassword", "New Password", {
        name: "newPassword",
        type: "password",
        placeholder: "••••••••",
        required: true,
        autoComplete: "new-password",
      }),
      fieldGroup("ConfirmPassword", "Confirm New Password", {
        name: "confirmPassword",
        type: "password",
        placeholder: "••••••••",
        required: true,
        autoComplete: "new-password",
      }),
      {
        type: "Button",
        name: "ChangePasswordSubmit",
        content: "Change Password",
        tailwindStyles: SUBMIT_CLASS,
        settings: { buttonType: "submit" },
      },
    ],
  },
};

const OAUTH_BUTTON_CLASS =
  "w-full rounded-md border border-zinc-300 bg-white px-4 py-2.5 text-sm font-medium text-zinc-900 hover:bg-zinc-50 transition-colors cursor-pointer";

export const googleSignInButtonComponent: CustomComponent = {
  component: {
    type: "Button",
    name: "Continue with Google",
    content: "Continue with Google",
    tailwindStyles: OAUTH_BUTTON_CLASS,
    settings: {
      buttonType: "button",
      authAction: "oauth",
      oauthProvider: "google",
    },
  },
};

export const githubSignInButtonComponent: CustomComponent = {
  component: {
    type: "Button",
    name: "Continue with GitHub",
    content: "Continue with GitHub",
    tailwindStyles: OAUTH_BUTTON_CLASS,
    settings: {
      buttonType: "button",
      authAction: "oauth",
      oauthProvider: "github",
    },
  },
};

export const socialLoginSectionComponent: CustomComponent = {
  component: {
    type: "Frame",
    name: "Supabase Social Login Card",
    content: "",
    tailwindStyles: FORM_CONTAINER_CLASS,
    elements: [
      loginFormComponent.component,
      {
        type: "Text",
        name: "OAuthDivider",
        content: "Or continue with",
        tailwindStyles: "text-center text-xs uppercase tracking-wider text-zinc-400",
      },
      {
        type: "Frame",
        name: "OAuthButtons",
        content: "",
        tailwindStyles: "flex flex-col gap-2 w-full",
        elements: [
          googleSignInButtonComponent.component,
          githubSignInButtonComponent.component,
        ],
      },
    ],
  },
};
