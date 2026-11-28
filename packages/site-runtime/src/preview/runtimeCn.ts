import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** `cn` for compiled page code. Kept apart from the module table so the render path does not load lucide, zod, sonner and lodash. */
export function runtimeCn(...inputs: ClassValue[]): string {
  return twMerge(clsx(...inputs));
}
