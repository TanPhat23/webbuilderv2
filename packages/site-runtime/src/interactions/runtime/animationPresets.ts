export type AnimationPresetName =
  | "fadeIn"
  | "slideIn"
  | "bounce"
  | "pulse"
  | "shake"
  | "spin";

export interface AnimationPresetSpec {
  readonly keyframes: ReadonlyArray<Keyframe>;
  readonly easing: "ease" | "linear";
}

export const ANIMATION_PRESETS: Readonly<
  Record<AnimationPresetName, AnimationPresetSpec>
> = {
  fadeIn: {
    keyframes: [{ opacity: 0 }, { opacity: 1 }],
    easing: "ease",
  },
  slideIn: {
    keyframes: [
      { opacity: 0, transform: "translateY(1rem)" },
      { opacity: 1, transform: "translateY(0)" },
    ],
    easing: "ease",
  },
  bounce: {
    keyframes: [
      { offset: 0, transform: "translateY(0)" },
      { offset: 0.4, transform: "translateY(-1rem)" },
      { offset: 0.7, transform: "translateY(-0.4rem)" },
      { offset: 1, transform: "translateY(0)" },
    ],
    easing: "ease",
  },
  pulse: {
    keyframes: [
      { offset: 0, opacity: 1 },
      { offset: 0.5, opacity: 0.5 },
      { offset: 1, opacity: 1 },
    ],
    easing: "ease",
  },
  shake: {
    keyframes: [
      { offset: 0, transform: "translateX(0)" },
      { offset: 0.2, transform: "translateX(-0.5rem)" },
      { offset: 0.4, transform: "translateX(0.5rem)" },
      { offset: 0.6, transform: "translateX(-0.5rem)" },
      { offset: 0.8, transform: "translateX(0.5rem)" },
      { offset: 1, transform: "translateX(0)" },
    ],
    easing: "ease",
  },
  spin: {
    keyframes: [
      { transform: "rotate(0deg)" },
      { transform: "rotate(360deg)" },
    ],
    easing: "linear",
  },
};

const PRESET_MAP: ReadonlyMap<string, AnimationPresetSpec> = new Map(
  Object.entries(ANIMATION_PRESETS),
);

export function getAnimationPreset(
  name: string,
): AnimationPresetSpec | undefined {
  return PRESET_MAP.get(name);
}
