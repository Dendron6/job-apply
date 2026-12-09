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

export function cycleThemeChoice(choice: ThemeChoice): ThemeChoice {
  if (choice === "auto") return "light";
  if (choice === "light") return "dark";
  return "auto";
}

export function themeChoiceLabel(choice: ThemeChoice): string {
  if (choice === "light") return "Light";
  if (choice === "dark") return "Dark";
  return "Auto";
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

export function startTheme(): void {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const apply = () => {
    const choice = readChoice();
    const theme = resolveTheme(choice, media.matches, new Date().getHours());
    document.documentElement.dataset.theme = theme;
    for (const button of document.querySelectorAll<HTMLButtonElement>("[data-theme-toggle]")) {
      const label = themeChoiceLabel(choice);
      button.textContent = label;
      button.setAttribute("aria-label", `Appearance: ${label}`);
      button.title =
        choice === "auto" ? "Dark when the browser is dark, or from 7pm to 7am" : `Appearance is ${label}`;
    }
    window.clearTimeout(timer);
    timer = choice === "auto" ? window.setTimeout(apply, msUntilThemeChange(new Date())) : 0;
  };
  media.addEventListener("change", apply);
  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element) || !target.closest("[data-theme-toggle]")) return;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, cycleThemeChoice(readChoice()));
    } catch {
      return;
    }
    apply();
  });
  apply();
}

function readChoice(): ThemeChoice {
  try {
    return parseThemeChoice(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "auto";
  }
}
