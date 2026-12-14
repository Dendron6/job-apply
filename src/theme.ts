import { paintFavicon } from "./favicon";

export const THEME_STORAGE_KEY = "job-apply.theme.v1";
export const NIGHT_START = 19;
export const NIGHT_END = 7;

export type ThemeChoice = "auto" | "light" | "dark";
export type ThemeName = "light" | "dark";

export function parseThemeChoice(value: string | null): ThemeChoice {
  if (value === "light" || value === "dark" || value === "auto") return value;
  return "auto";
}

export function isNightHour(hour: number): boolean {
  return hour >= NIGHT_START || hour < NIGHT_END;
}

export function resolveTheme(choice: ThemeChoice, systemDark: boolean, hour: number): ThemeName {
  if (choice === "light" || choice === "dark") return choice;
  return systemDark || isNightHour(hour) ? "dark" : "light";
}

export function themeChoiceForScreen(saved: ThemeChoice, signedIn: boolean): ThemeChoice {
  return signedIn ? saved : "auto";
}

export function cycleThemeChoice(choice: ThemeChoice): ThemeChoice {
  if (choice === "auto") return "light";
  if (choice === "light") return "dark";
  return "auto";
}

export function msUntilThemeChange(now: Date): number {
  const next = new Date(now);
  const hour = now.getHours();
  next.setMinutes(0, 0, 0);
  if (hour < NIGHT_END) next.setHours(NIGHT_END);
  else if (hour < NIGHT_START) next.setHours(NIGHT_START);
  else {
    next.setDate(next.getDate() + 1);
    next.setHours(NIGHT_END);
  }
  return next.getTime() - now.getTime() + 1000;
}

let timer = 0;
let allowSavedChoice = false;
let applyTheme = (): void => {};

export function setThemeChoiceEnabled(enabled: boolean): void {
  allowSavedChoice = enabled;
  applyTheme();
}

export function startTheme(): void {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  applyTheme = () => {
    const choice = themeChoiceForScreen(readChoice(), allowSavedChoice);
    const theme = resolveTheme(choice, media.matches, new Date().getHours());
    document.documentElement.dataset.theme = theme;
    paintFavicon();
    for (const button of document.querySelectorAll<HTMLButtonElement>("[data-theme-choice]")) {
      button.setAttribute("aria-pressed", button.dataset.themeChoice === choice ? "true" : "false");
    }
    window.clearTimeout(timer);
    timer = choice === "auto" ? window.setTimeout(applyTheme, msUntilThemeChange(new Date())) : 0;
  };
  media.addEventListener("change", applyTheme);
  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const choiceButton = target.closest<HTMLElement>("[data-theme-choice]");
    const next = choiceButton?.dataset.themeChoice;
    if (next !== "auto" && next !== "light" && next !== "dark") return;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      return;
    }
    applyTheme();
  });
  applyTheme();
}

function readChoice(): ThemeChoice {
  try {
    return parseThemeChoice(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "auto";
  }
}
