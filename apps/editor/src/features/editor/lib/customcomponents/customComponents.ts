import { EditorElement, ElementTemplate } from "@webbuilder/site-runtime/types/global.type";
import {
  navbarComponent,
  navbarComponent2,
  navbarComponent3,
  navbarComponent4,
  navbarComponent5,
} from "./navbar/navbarComponents";
import { siteTemplates } from "./sitetemplates/siteTemplateComponents";
import {
  footerComponent,
  footerComponent2,
  footerComponent3,
  footerComponent4,
} from "./footer/footerComponents";
import {
  headerComponent,
  headerComponent2,
  headerComponent3,
} from "./header/headerComponents";
import {
  sidebarLeftComponent,
  sidebarLeftComponent2,
  sidebarLeftComponent3,
  sidebarLeftComponent4,
} from "./sidebar/sidebarLeftComponents";
import {
  sidebarRightComponent,
  sidebarRightComponent2,
  sidebarRightComponent3,
  sidebarRightComponent4,
} from "./sidebar/sidebarRightComponents";
import { formComponent1, formComponent2 } from "./form/formComponents";
import {
  changePasswordFormComponent,
  forgotPasswordFormComponent,
  githubSignInButtonComponent,
  googleSignInButtonComponent,
  loginFormComponent,
  magicLinkFormComponent,
  resetPasswordFormComponent,
  signupFormComponent,
  socialLoginSectionComponent,
  updateProfileFormComponent,
} from "./form/authFormComponents";
import { landingPageSections } from "./landingpage/landingPageComponents";
import { ecommerceComponents } from "./ecommerce/ecommerceComponents";
import { dashboardComponents } from "./dashboard/dashboardComponents";
import { marketingComponents } from "./marketing/marketingComponents";
import { accountComponents } from "./account/accountComponents";

import type { CustomComponent } from "./types";

export type { CustomComponent };

const customComponents: CustomComponent[] = [
  navbarComponent,
  navbarComponent2,
  navbarComponent3,
  navbarComponent4,
  navbarComponent5,
  footerComponent,
  footerComponent2,
  footerComponent3,
  footerComponent4,
  headerComponent,
  headerComponent2,
  headerComponent3,
  sidebarLeftComponent,
  sidebarLeftComponent2,
  sidebarLeftComponent3,
  sidebarLeftComponent4,
  sidebarRightComponent,
  sidebarRightComponent2,
  sidebarRightComponent3,
  sidebarRightComponent4,
  formComponent1,
  formComponent2,
  loginFormComponent,
  signupFormComponent,
  magicLinkFormComponent,
  forgotPasswordFormComponent,
  resetPasswordFormComponent,
  updateProfileFormComponent,
  changePasswordFormComponent,
  googleSignInButtonComponent,
  githubSignInButtonComponent,
  socialLoginSectionComponent,
  ...landingPageSections,
  ...ecommerceComponents,
  ...dashboardComponents,
  ...marketingComponents,
  ...accountComponents,
  ...siteTemplates,
];

export const customComps = customComponents
  .flat()
  .map((customComp) => customComp.component);

export type SectionTemplateGroup = {
  id: string;
  label: string;
  templates: ElementTemplate[];
};

const templatesOf = (items: CustomComponent[]): ElementTemplate[] =>
  items.map((c) => c.component);

/** Section templates grouped for the wireframe Sections library. Whole-site templates are excluded. */
export const sectionTemplateGroups: SectionTemplateGroup[] = [
  { id: "ecommerce", label: "E-commerce & Product", templates: templatesOf(ecommerceComponents) },
  { id: "dashboard", label: "Dashboard & Admin", templates: templatesOf(dashboardComponents) },
  { id: "marketing", label: "Marketing & Landing", templates: templatesOf(marketingComponents) },
  { id: "account", label: "Account & Auth", templates: templatesOf(accountComponents) },
  { id: "navigation", label: "Navigation", templates: templatesOf([navbarComponent, navbarComponent2, navbarComponent3, navbarComponent4, navbarComponent5]) },
  { id: "header", label: "Header", templates: templatesOf([headerComponent, headerComponent2, headerComponent3]) },
  { id: "landing", label: "Hero & landing", templates: templatesOf(landingPageSections) },
  { id: "sidebar", label: "Sidebar", templates: templatesOf([sidebarLeftComponent, sidebarLeftComponent2, sidebarLeftComponent3, sidebarLeftComponent4, sidebarRightComponent, sidebarRightComponent2, sidebarRightComponent3, sidebarRightComponent4]) },
  { id: "form", label: "Form", templates: templatesOf([formComponent1, formComponent2, loginFormComponent, signupFormComponent, magicLinkFormComponent, forgotPasswordFormComponent, resetPasswordFormComponent, updateProfileFormComponent, changePasswordFormComponent, googleSignInButtonComponent, githubSignInButtonComponent, socialLoginSectionComponent]) },
  { id: "footer", label: "Footer", templates: templatesOf([footerComponent, footerComponent2, footerComponent3, footerComponent4]) },
];
