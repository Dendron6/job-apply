import {
  cloudErrorMessage,
  deleteCloudResume,
  fetchAccount,
  fetchCloudResume,
  saveCloudApplications,
  saveCloudProfile,
  saveCloudResume,
  sendMagicLink,
  sendPasswordReset,
  signIn,
  signOut,
  signUp,
  updatePassword,
} from "./account";
import { isUuid } from "./account-data";
import { accountName, keepAccountMetadata, nameFromMetadata } from "./account-name";
import { supabase } from "./supabase";
import { analyze, catalogLabels } from "./ats";
import { bookmarkletHref, captureFromHash, fieldsFromCapture } from "./capture";
import { approveAddedSkills, geminiModel, geminiModelLabel, loadGeminiKey, loadGeminiModel, loadThinkingLevel, removeGeminiKey, reviewResume, saveGeminiKey, saveGeminiModel, saveThinkingLevel, tailorResume, TailorError, testGeminiKey, thinkingLabel, thinkingLevel, type AtsReview, type GeminiModel, type TailorDraft, type ThinkingLevel } from "./gemini";
import {
  ACCENT_STORAGE_KEY,
  accentChoice,
  applyAccent,
  applyDensity,
  DEFAULT_STATUS_STORAGE_KEY,
  defaultStatusChoice,
  DENSITY_STORAGE_KEY,
  densityChoice,
  readPreference,
  storePreference,
  type Accent,
  type Density,
} from "./preferences";
import { syncLabel, type SyncState } from "./sync-label";
import { textFromPdf } from "./pdf-text";
import { coverLetter, resumeText, tailoredHeadline } from "./resume";
import { allResumes, clearResumes, decodeBytes, deleteResume, encodeBytes, getResume, putResume } from "./resume-files";
import { resumeFileName, resumePdf } from "./resume-pdf";
import { addedParts, skillPieces, type DiffPart } from "./resume-diff";
import { scoreColor } from "./score-color";
import { loadStopWords, matchStopWords, saveStopWords } from "./stop-words";
import { profileFromResumeText, profileHasContent } from "./resume-profile";
import { applicationPage, listOrder, orderedApplications, pageChoice, statusFilter, type ListOrder, type PageChoice, type StatusFilter } from "./list-page";
import { clearStatsCharts, renderStatsCharts, resizeStatsCharts } from "./charts";
import { findDuplicateApplications } from "./duplicates";
import { formatSalaryAmount, responseSplit, salaryChart, scoreAverages, statusCounts, tailorBands, tailorLift, weeklyCounts } from "./stats";
import { exportData, importData, loadApplications, loadProfile, saveApplications, saveProfile } from "./storage";
import "./style.css";
import { paintFavicon } from "./favicon";
import { setThemeChoiceEnabled, startTheme } from "./theme";
import { emptyProfile, STATUSES, type Analysis, type Application, type Profile, type Status } from "./types";

const FIELD_IDS = [
  "fullName",
  "targetTitle",
  "location",
  "email",
  "phone",
  "links",
  "summary",
  "experience",
  "projects",
  "education",
] as const;

const PAGE_SIZE_KEY = "job-apply.page-size.v1";
const STATS_STORAGE_KEY = "job-apply.show-stats.v1";
const STATUS_FILTER_KEY = "job-apply.status-filter.v1";
const LIST_ORDER_KEY = "job-apply.list-order.v1";

let skills: string[] = [];
let applications = loadApplications();
let pageChoiceValue: PageChoice = storedPageChoice();
let statusFilterValue: StatusFilter = storedStatusFilter();
let listOrderValue: ListOrder = storedListOrder();
let pageIndex = 0;
let lastAnalysis: Analysis | null = null;
let clearedFlagsFor = "";
let toastTimer = 0;
let saving = false;
let tailoring = false;
let action: "analyze" | "tailor" | "save" | "review" | null = null;
let analyzeGeneration = 0;
const ACTION_HOLD_MS = 1500;
let tailorGeneration = 0;
let tailoredDraft: TailorDraft | null = null;
let tailorAccepted = false;
let keptDraft: TailorDraft | null = null;
let reviewGeneration = 0;
let aiReview: AtsReview | null = null;
let aiReviewOfTailored = false;
let profileEditing = true;
let accountUserId: string | null = null;
let accountDisplayName = "";
let accountMetadata: Record<string, unknown> | undefined;
let gateMode: "sign-in" | "sign-up" | "forgot" | "reset" = "sign-in";
let choosingPassword = false;
let gateBusy = false;
let entering = false;
let hydrating = false;
let profileTimer = 0;
let cloudChain: Promise<void> = Promise.resolve();
const syncState: SyncState = { pending: 0, lastSynced: null, failed: false };
let keyCheck: "idle" | "checking" | "ok" | "failed" = "idle";

const skillInput = byId<HTMLInputElement>("skill-input");

const BOOKMARK_DRAGGED_KEY = "job-apply.bookmark-dragged.v1";
const BOOKMARK_HINT = "Drag this up to the bookmarks bar. On a job page, click it. On LinkedIn, open one job on the right first.";
const BOOKMARK_HINT_DONE = "Now click it on an open job page. On LinkedIn, open one job on the right first.";

startTheme();
startGateField();
byId<HTMLInputElement>("gemini-key").value = loadGeminiKey();
fillSkillList();
wireEvents();
installBookmark();
const savedProfile = loadProfile();
if (profileHasContent(savedProfile)) fillProfile(savedProfile);
renderProfileSummary();
applyIncomingJob();
void startAccount();

function wireEvents(): void {
  wireSecretToggles();
  byId<HTMLFormElement>("profile-form").addEventListener("submit", (event) => event.preventDefault());
  byId<HTMLFormElement>("job-form").addEventListener("submit", (event) => event.preventDefault());
  byId<HTMLFormElement>("profile-form").addEventListener("input", (event) => {
    if ((event.target as HTMLElement).id === "skill-input") return;
    persistProfile();
    dropTailorAfterEdit("profile");
    renderProfileSummary();
  });
  byId("edit-profile").addEventListener("click", () => {
    commitSkillInput(true);
    profileEditing = !profileEditing;
    renderProfileSummary();
    if (profileEditing) byId<HTMLInputElement>("fullName").focus();
  });
  skillInput.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    commitSkillInput(true);
  });
  skillInput.addEventListener("input", () => {
    if (skillInput.value.includes(",")) commitSkillInput(false);
  });
  byId("load-pdf").addEventListener("click", () => byId<HTMLInputElement>("pdf-file").click());
  byId<HTMLInputElement>("pdf-file").addEventListener("change", () => {
    const input = byId<HTMLInputElement>("pdf-file");
    const file = input.files?.[0];
    input.value = "";
    if (file) void loadProfileFromPdf(file);
  });
  byId<HTMLTextAreaElement>("jd").addEventListener("input", () => {
    clearedFlagsFor = "";
    dropTailorAfterEdit("job description");
  });
  byId<HTMLFormElement>("job-form").addEventListener("input", (event) => {
    const id = (event.target as HTMLElement).id;
    if (id === "company" || id === "role" || id === "url") discardAiReview();
  });
  byId<HTMLInputElement>("gemini-key").addEventListener("input", () => {
    saveGeminiKey(byId<HTMLInputElement>("gemini-key").value);
    keyCheck = "idle";
    renderKeyStatus();
  });
  byId("analyze").addEventListener("click", () => {
    void runAnalysis();
  });
  byId("tailor").addEventListener("click", () => {
    void tailorCurrentJob();
  });
  byId("ai-review-button").addEventListener("click", () => {
    void reviewCurrentJob();
  });
  byId("reject-tailor").addEventListener("click", rejectTailor);
  byId("accept-tailor").addEventListener("click", acceptTailor);
  byId("view-tailor").addEventListener("click", () => {
    if (tailoredDraft) openTailorReview(readProfile(), byId<HTMLTextAreaElement>("jd").value);
  });
  byId("discard-tailor").addEventListener("click", () => {
    clearTailor();
    toast("Tailored resume discarded. Step 4 saves the profile resume.");
  });
  byId("copy-headline").addEventListener("click", () => copyText(currentHeadline()));
  byId("copy-resume").addEventListener("click", () => copyText(currentResume()));
  byId("copy-letter").addEventListener("click", () => copyText(currentLetter()));
  byId("save-app").addEventListener("click", saveApplication);
  byId<HTMLSelectElement>("status-filter").addEventListener("change", () => {
    statusFilterValue = statusFilter(byId<HTMLSelectElement>("status-filter").value);
    pageIndex = 0;
    storeChoice(STATUS_FILTER_KEY, statusFilterValue);
    renderApplications();
  });
  byId<HTMLSelectElement>("list-order").addEventListener("change", () => {
    listOrderValue = listOrder(byId<HTMLSelectElement>("list-order").value);
    pageIndex = 0;
    storeChoice(LIST_ORDER_KEY, listOrderValue);
    renderApplications();
  });
  byId<HTMLSelectElement>("page-size").addEventListener("change", () => {
    pageChoiceValue = pageChoice(byId<HTMLSelectElement>("page-size").value);
    pageIndex = 0;
    storeChoice(PAGE_SIZE_KEY, pageChoiceValue);
    renderApplications();
  });
  byId("page-prev").addEventListener("click", () => {
    pageIndex -= 1;
    renderApplications();
  });
  byId("page-next").addEventListener("click", () => {
    pageIndex += 1;
    renderApplications();
  });
  byId<HTMLFormElement>("sign-in-form").addEventListener("submit", (event) => {
    event.preventDefault();
    if (gateMode === "sign-up") void submitSignUp();
    else if (gateMode === "forgot") void submitPasswordReset();
    else if (gateMode === "reset") void submitNewPassword();
    else void submitSignIn();
  });
  byId("sign-up").addEventListener("click", () => {
    setGateMode(gateMode === "sign-in" ? "sign-up" : "sign-in");
  });
  byId("forgot-password").addEventListener("click", () => {
    setGateMode("forgot");
  });
  byId("magic-link").addEventListener("click", () => {
    void submitMagicLink();
  });
  byId("sign-out").addEventListener("click", () => {
    closeSettings();
    closeBookmark();
    void submitSignOut();
  });
  wireSettings();
  byId("export-data").addEventListener("click", downloadBackup);
  byId("import-data").addEventListener("click", () => byId<HTMLInputElement>("import-file").click());
  byId<HTMLInputElement>("import-file").addEventListener("change", importBackup);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeSettings();
      closeBookmark();
    }
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      void runAnalysis();
    }
    if ((event.ctrlKey || event.metaKey) && event.key === "," && !byId("workspace").hidden) {
      event.preventDefault();
      openSettingsWindow("general");
    }
  });
  document.addEventListener("click", (event) => {
    const menu = byId("account-menu");
    if (menu.hidden) return;
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (menu.contains(target) || byId("open-settings").contains(target)) return;
    closeAccountMenu();
  });
}

function wireSettings(): void {
  const statsToggle = byId<HTMLInputElement>("show-stats");
  statsToggle.checked = storedStatsVisible();
  applyStatsVisible(statsToggle.checked);
  statsToggle.addEventListener("change", () => {
    storeStatsVisible(statsToggle.checked);
    applyStatsVisible(statsToggle.checked);
  });
  applyThinkingChoice(loadThinkingLevel());
  applyModelChoice(loadGeminiModel());
  applyAccentChoice(accentChoice(readPreference(ACCENT_STORAGE_KEY)));
  applyDensityChoice(densityChoice(readPreference(DENSITY_STORAGE_KEY)));
  renderStopWords();
  const stopWordInput = byId<HTMLInputElement>("stop-word-input");
  stopWordInput.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    commitStopWordInput(true);
  });
  stopWordInput.addEventListener("input", () => {
    if (stopWordInput.value.includes(",")) commitStopWordInput(false);
  });
  const defaultStatus = byId<HTMLSelectElement>("default-status");
  defaultStatus.value = defaultStatusChoice(readPreference(DEFAULT_STATUS_STORAGE_KEY));
  byId<HTMLSelectElement>("status").value = defaultStatus.value;
  defaultStatus.addEventListener("change", () => {
    const status = defaultStatusChoice(defaultStatus.value);
    storePreference(DEFAULT_STATUS_STORAGE_KEY, status);
    byId<HTMLSelectElement>("status").value = status;
  });
  renderKeyStatus();
  byId("test-key").addEventListener("click", () => {
    void checkGeminiKey();
  });
  byId("remove-key").addEventListener("click", () => {
    removeGeminiKey();
    byId<HTMLInputElement>("gemini-key").value = "";
    keyCheck = "idle";
    renderKeyStatus();
  });

  byId("settings-panel").addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const thinking = target.closest<HTMLButtonElement>("[data-thinking]");
    if (thinking) {
      const level = thinkingLevel(thinking.dataset.thinking ?? null);
      saveThinkingLevel(level);
      applyThinkingChoice(level);
    }
    const model = target.closest<HTMLButtonElement>("[data-model]");
    if (model) {
      const choice = geminiModel(model.dataset.model ?? null);
      saveGeminiModel(choice);
      applyModelChoice(choice);
      if (keyCheck === "ok" || keyCheck === "failed") {
        keyCheck = "idle";
        renderKeyStatus();
      }
    }
    const accent = target.closest<HTMLButtonElement>("[data-accent-choice]");
    if (accent) {
      const choice = accentChoice(accent.dataset.accentChoice ?? null);
      storePreference(ACCENT_STORAGE_KEY, choice);
      applyAccentChoice(choice);
    }
    const density = target.closest<HTMLButtonElement>("[data-density-choice]");
    if (density) {
      const choice = densityChoice(density.dataset.densityChoice ?? null);
      storePreference(DENSITY_STORAGE_KEY, choice);
      applyDensityChoice(choice);
    }
    const tab = target.closest<HTMLButtonElement>("[data-settings-tab]");
    if (tab) showSettingsTab(settingsTab(tab.dataset.settingsTab));
  });
  byId("settings-layer").addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("[data-close-settings]")) closeSettingsWindow();
  });
  byId("settings-panel").addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    if (!(event.target instanceof HTMLElement) || !event.target.matches("[data-settings-tab]")) return;
    event.preventDefault();
    const index = SETTINGS_TABS.indexOf(settingsTab(event.target.dataset.settingsTab));
    const next = SETTINGS_TABS[(index + (event.key === "ArrowDown" ? 1 : SETTINGS_TABS.length - 1)) % SETTINGS_TABS.length];
    showSettingsTab(next);
    byId(`tab-${next}`).focus();
  });

  byId("open-settings").addEventListener("click", () => {
    closeBookmark();
    if (byId("account-menu").hidden) openAccountMenu();
    else closeAccountMenu();
  });
  byId("account-menu").addEventListener("click", (event) => {
    const item = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("[data-open-settings]") : null;
    if (item) openSettingsWindow(settingsTab(item.dataset.openSettings));
  });
  window.setInterval(renderSync, 30_000);
}

const SETTINGS_TABS = ["general", "flags", "ai", "data", "shortcuts", "guide"] as const;
type SettingsTab = (typeof SETTINGS_TABS)[number];

function settingsTab(value: string | undefined): SettingsTab {
  return (SETTINGS_TABS as readonly string[]).includes(value ?? "") ? (value as SettingsTab) : "general";
}

function openAccountMenu(): void {
  renderSync();
  byId("account-menu").hidden = false;
  byId("open-settings").setAttribute("aria-expanded", "true");
  byId("account-menu").querySelector<HTMLButtonElement>("[role=menuitem]")?.focus();
}

function closeAccountMenu(): void {
  byId("account-menu").hidden = true;
  byId("open-settings").setAttribute("aria-expanded", "false");
}

function openSettingsWindow(tab: SettingsTab): void {
  closeAccountMenu();
  closeBookmark();
  renderSync();
  renderKeyStatus();
  showSettingsTab(tab);
  byId("settings-layer").hidden = false;
  document.documentElement.classList.add("is-settings");
  byId(`tab-${tab}`).focus();
}

function closeSettingsWindow(): void {
  if (byId("settings-layer").hidden) return;
  byId("settings-layer").hidden = true;
  document.documentElement.classList.remove("is-settings");
  byId("open-settings").focus();
}

function showSettingsTab(tab: SettingsTab): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-settings-tab]")) {
    const selected = button.dataset.settingsTab === tab;
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
    if (selected) {
      const nav = button.parentElement;
      requestAnimationFrame(() => nav?.scrollTo({ left: Math.max(0, button.offsetLeft - 12) }));
    }
  }
  for (const section of document.querySelectorAll<HTMLElement>("[data-settings-section]")) {
    section.hidden = section.dataset.settingsSection !== tab;
  }
}

function applyAccentChoice(accent: Accent): void {
  applyAccent(accent);
  paintFavicon();
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-accent-choice]")) {
    button.setAttribute("aria-pressed", String(button.dataset.accentChoice === accent));
  }
}

function applyDensityChoice(density: Density): void {
  applyDensity(density);
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-density-choice]")) {
    button.setAttribute("aria-pressed", String(button.dataset.densityChoice === density));
  }
}

function renderKeyStatus(): void {
  const status = byId("key-status");
  const hasKey = byId<HTMLInputElement>("gemini-key").value.trim().length > 0;
  const state = !hasKey ? "empty" : keyCheck === "idle" ? "saved" : keyCheck;
  const labels = { empty: "Not set", saved: "Saved", checking: "Checking…", ok: "Works", failed: "Rejected" };
  status.dataset.state = state;
  status.textContent = labels[state];
  byId<HTMLButtonElement>("test-key").disabled = !hasKey || keyCheck === "checking";
  byId<HTMLButtonElement>("remove-key").disabled = !hasKey;
}

async function checkGeminiKey(): Promise<void> {
  const key = byId<HTMLInputElement>("gemini-key").value;
  keyCheck = "checking";
  renderKeyStatus();
  try {
    await testGeminiKey(key, fetch, loadGeminiModel());
    if (byId<HTMLInputElement>("gemini-key").value !== key) return;
    keyCheck = "ok";
    toast("The Gemini key works");
  } catch (error) {
    if (byId<HTMLInputElement>("gemini-key").value !== key) return;
    keyCheck = "failed";
    toast(error instanceof Error ? error.message : "Could not check the key");
  } finally {
    renderKeyStatus();
  }
}

function renderSync(): void {
  const label = syncLabel(syncState, Date.now());
  const state = syncState.pending > 0 ? "saving" : syncState.failed ? "failed" : syncState.lastSynced === null ? "idle" : "ok";
  for (const id of ["menu-sync-label", "settings-sync-label"]) byId(id).textContent = label;
  for (const dot of document.querySelectorAll<HTMLElement>(".sync-dot")) dot.dataset.state = state;
}

function storedStatsVisible(): boolean {
  try {
    return localStorage.getItem(STATS_STORAGE_KEY) !== "0";
  } catch {
    return true;
  }
}

function storeStatsVisible(visible: boolean): void {
  try {
    localStorage.setItem(STATS_STORAGE_KEY, visible ? "1" : "0");
  } catch {
    /* the choice still applies until the page is closed */
  }
}

function applyStatsVisible(visible: boolean): void {
  byId("stats").hidden = !visible;
  if (visible) resizeStatsCharts();
}

function applyThinkingChoice(level: ThinkingLevel): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-thinking]")) {
    button.setAttribute("aria-pressed", String(button.dataset.thinking === level));
  }
}

function applyModelChoice(model: GeminiModel): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-model]")) {
    button.setAttribute("aria-pressed", String(button.dataset.model === model));
  }
}

function closeSettings(): void {
  closeAccountMenu();
  closeSettingsWindow();
}

function installBookmark(): void {
  const link = byId<HTMLAnchorElement>("send-bookmark");
  const hint = byId("bookmark-hint");
  link.href = bookmarkletHref(location.href);
  const markDragged = () => {
    hint.textContent = BOOKMARK_HINT_DONE;
    try {
      localStorage.setItem(BOOKMARK_DRAGGED_KEY, "1");
    } catch {
      return;
    }
  };
  try {
    if (localStorage.getItem(BOOKMARK_DRAGGED_KEY) === "1") hint.textContent = BOOKMARK_HINT_DONE;
    else hint.textContent = BOOKMARK_HINT;
  } catch {
    hint.textContent = BOOKMARK_HINT;
  }
  link.addEventListener("dragstart", markDragged);
  link.addEventListener("click", (event) => {
    event.preventDefault();
    toast("Drag this up to the bookmarks bar, then click it on a job page");
  });
  byId("open-bookmark").addEventListener("click", () => {
    closeSettings();
    setBookmarkOpen(true);
  });
  byId("bookmark-backdrop").addEventListener("click", () => closeBookmark());
}

function setBookmarkOpen(open: boolean): void {
  const layer = byId("bookmark-layer");
  layer.hidden = !open;
  byId("open-bookmark").setAttribute("aria-expanded", String(open));
  if (!open) return;
  const orb = byId("open-bookmark").getBoundingClientRect();
  const focus = layer.querySelector(".bookmark-focus");
  if (!(focus instanceof HTMLElement)) return;
  focus.style.top = `${orb.top}px`;
  focus.style.right = `${window.innerWidth - orb.right}px`;
}

function closeBookmark(): void {
  setBookmarkOpen(false);
}

function applyIncomingJob(): void {
  const capture = captureFromHash(location.hash);
  if (!capture) return;
  history.replaceState(null, "", location.pathname + location.search);
  const fields = fieldsFromCapture(capture);
  if (!fields.text && !fields.url) return;
  if (fields.company) byId<HTMLInputElement>("company").value = fields.company;
  if (fields.role) byId<HTMLInputElement>("role").value = fields.role;
  if (fields.url) byId<HTMLInputElement>("url").value = fields.url;
  byId<HTMLInputElement>("salary").value = fields.salary;
  if (fields.text) byId<HTMLTextAreaElement>("jd").value = fields.text;
  clearTailor();
  scoreOpenJob();
  toast("Job loaded from the page");
}

function scoreOpenJob(): void {
  const description = byId<HTMLTextAreaElement>("jd").value.trim();
  if (!description || !profileHasContent(readProfile())) return;
  void runAnalysis();
}

async function runAnalysis(): Promise<void> {
  if (action === "tailor" || action === "save" || action === "review" || action === "analyze" || entering) return;
  const generation = ++analyzeGeneration;
  action = "analyze";
  try {
    commitSkillInput(true);
    const description = byId<HTMLTextAreaElement>("jd").value;
    const flags = matchStopWords(description, loadStopWords());
    const jobKey = description.trim();
    if (flags.length > 0 && jobKey !== clearedFlagsFor) {
      const choice = await askAboutFlags(flags);
      if (generation !== analyzeGeneration) return;
      if (choice === "reject") {
        rejectFlaggedJob(flags);
        return;
      }
      if (choice !== "continue") return;
      clearedFlagsFor = jobKey;
    }
    const analysis = analyze(readProfile(), description);
    byId("result").hidden = true;
    byId("step-check").classList.remove("is-done");
    showAction("Analyzing", "Comparing the resume with this job.");
    await wait(ACTION_HOLD_MS);
    if (generation !== analyzeGeneration) return;
    lastAnalysis = analysis;
    renderAnalysis(analysis);
  } finally {
    if (generation !== analyzeGeneration || action !== "analyze") return;
    action = null;
    hideAction();
  }
}

function renderStopWords(): void {
  const words = loadStopWords();
  const box = byId("stop-word-chips");
  box.replaceChildren();
  for (const word of words) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.textContent = `${word} ×`;
    chip.addEventListener("click", () => {
      saveStopWords(words.filter((item) => item !== word));
      clearedFlagsFor = "";
      renderStopWords();
    });
    box.append(chip);
  }
}

function commitStopWordInput(forceAll: boolean): void {
  const input = byId<HTMLInputElement>("stop-word-input");
  const raw = input.value;
  if (!forceAll && !raw.includes(",")) return;
  const parts = raw.split(",").map((part) => part.trim()).filter(Boolean);
  if (!forceAll && !raw.trim().endsWith(",")) input.value = parts.pop() ?? "";
  else input.value = "";
  if (parts.length === 0) return;
  saveStopWords([...loadStopWords(), ...parts]);
  clearedFlagsFor = "";
  renderStopWords();
}

function askAboutDuplicate(matches: Application[]): Promise<"add" | "cancel"> {
  const list = byId("duplicate-list");
  list.replaceChildren();
  for (const match of matches) {
    const item = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = [match.company, match.role].filter(Boolean).join(" · ") || "Saved application";
    const meta = document.createElement("span");
    const status = STATUSES.find((item) => item.id === match.status)?.label ?? match.status;
    const date = new Date(match.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    meta.textContent = `${status} · ${date}`;
    item.append(title, meta);
    list.append(item);
  }
  const layer = byId("duplicate-layer");
  layer.hidden = false;
  document.documentElement.classList.add("is-reviewing");
  byId<HTMLButtonElement>("duplicate-cancel").focus();
  return new Promise((resolve) => {
    const finish = (choice: "add" | "cancel") => {
      layer.hidden = true;
      document.documentElement.classList.remove("is-reviewing");
      layer.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
      resolve(choice);
    };
    const onClick = (event: Event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      if (target.closest("#duplicate-add")) finish("add");
      else if (target.closest("#duplicate-cancel") || target.classList.contains("review-backdrop")) finish("cancel");
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      finish("cancel");
    };
    layer.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
  });
}

function askAboutFlags(flags: string[]): Promise<"continue" | "reject" | "dismiss"> {
  const layer = byId("flag-layer");
  const list = byId("flag-list");
  list.replaceChildren();
  for (const flag of flags) {
    const item = document.createElement("li");
    item.textContent = flag;
    list.append(item);
  }
  layer.hidden = false;
  document.documentElement.classList.add("is-reviewing");
  byId<HTMLButtonElement>("flag-continue").focus();
  return new Promise((resolve) => {
    const finish = (choice: "continue" | "reject" | "dismiss") => {
      layer.hidden = true;
      document.documentElement.classList.remove("is-reviewing");
      layer.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
      resolve(choice);
    };
    const onClick = (event: Event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      if (target.closest("#flag-continue")) finish("continue");
      else if (target.closest("#flag-reject")) finish("reject");
      else if (target.classList.contains("review-backdrop")) finish("dismiss");
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      finish("dismiss");
    };
    layer.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
  });
}

function rejectFlaggedJob(flags: string[]): void {
  const company = value("company").trim();
  const role = value("role").trim();
  if (!company && !role) {
    toast("Enter a company or a role to save the rejection");
    return;
  }
  const note = value("notes").trim();
  const flagged = `Red flags: ${flags.join(", ")}`;
  const application: Application = {
    id: createId(),
    company,
    role,
    url: value("url").trim(),
    salary: value("salary").trim(),
    status: "rejected",
    createdAt: new Date().toISOString(),
    score: null,
    tailoredScore: null,
    aiScore: null,
    notes: note ? `${note}\n${flagged}` : flagged,
    headline: "",
    resumeName: "",
  };
  applications = [application, ...applications];
  persistApplications();
  pageIndex = 0;
  renderApplications();
  clearJobDraft();
  toast("Job saved as Rejected");
}

function clearJobDraft(): void {
  for (const id of ["company", "role", "url", "salary", "jd", "notes"]) {
    byId<HTMLInputElement | HTMLTextAreaElement>(id).value = "";
  }
  clearedFlagsFor = "";
  lastAnalysis = null;
  aiReview = null;
  byId("result").hidden = true;
  byId("step-check").classList.remove("is-done");
  clearTailor();
}

async function tailorCurrentJob(): Promise<void> {
  if (tailoring || action) return;
  commitSkillInput(true);
  const profile = readProfile();
  if (!profileHasContent(profile)) {
    toast("Fill in the profile first");
    return;
  }
  const description = byId<HTMLTextAreaElement>("jd").value;
  if (!description.trim()) {
    toast("Paste the job description first");
    return;
  }
  const generation = ++tailorGeneration;
  const button = byId<HTMLButtonElement>("tailor");
  tailoring = true;
  action = "tailor";
  button.disabled = true;
  button.textContent = "Tailoring…";
  showAction("Tailoring", "Wait until this finishes.", true);
  try {
    const draft = await tailorResume(
      profile,
      { company: value("company"), role: value("role"), description },
      byId<HTMLInputElement>("gemini-key").value,
      fetch,
      loadThinkingLevel(),
      loadGeminiModel(),
    );
    if (generation !== tailorGeneration) return;
    keptDraft = tailorAccepted ? tailoredDraft : null;
    tailoredDraft = draft;
    tailorAccepted = false;
    renderTailorState();
    openTailorReview(profile, description);
  } catch (error) {
    if (generation !== tailorGeneration) return;
    toast(error instanceof TailorError ? error.message : "Could not tailor the resume");
  } finally {
    tailoring = false;
    button.disabled = false;
    renderTailorState();
    if (action === "tailor") {
      action = null;
      hideAction();
    }
  }
}

function showAction(title: string, note: string, gemini = false): void {
  closeBookmark();
  byId("busy-title").textContent = title;
  byId("busy-note").textContent = note;
  const modelLine = byId("busy-model");
  modelLine.hidden = !gemini;
  modelLine.textContent = gemini ? `${geminiModelLabel(loadGeminiModel())} · ${thinkingLabel(loadThinkingLevel())}` : "";
  byId("tailor-overlay").hidden = false;
  document.documentElement.classList.add("is-tailoring");
}

function hideAction(): void {
  byId("tailor-overlay").hidden = true;
  document.documentElement.classList.remove("is-tailoring");
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function clearTailor(): void {
  tailorGeneration += 1;
  const hadDraft = tailoredDraft !== null;
  tailoredDraft = null;
  tailorAccepted = false;
  keptDraft = null;
  closeTailorReview();
  const hadReview = aiReview !== null;
  discardAiReview();
  if (hadDraft && !hadReview && lastAnalysis && !byId("result").hidden) renderAnalysis(lastAnalysis);
  renderTailorState();
}

function renderTailorState(): void {
  const accepted = tailorAccepted && tailoredDraft !== null;
  byId("tailor-state").hidden = !accepted;
  byId("step-tailor").classList.toggle("is-done", accepted);
  if (!tailoring) byId("tailor").textContent = accepted ? "Tailor again" : "Tailor resume";
  const source = byId("save-source");
  source.dataset.source = accepted ? "tailored" : "profile";
  source.textContent = accepted ? "Tailored resume" : "Profile resume";
  setResumeNote(
    accepted
      ? "Add to list saves the tailored version as the PDF. The profile stays unchanged."
      : "Add to list saves this resume as a PDF with the application.",
  );
  if (!accepted || !tailoredDraft) return;
  const description = byId<HTMLTextAreaElement>("jd").value;
  const before = analyze(readProfile(), description).score;
  const after = analyze(tailoredDraft.profile, description).score;
  const extra = tailoredDraft.profile.skills.filter(
    (skill) => !readProfile().skills.some((current) => current.toLowerCase() === skill.toLowerCase()),
  );
  const scores = before === null || after === null ? "Skill match could not be scored." : `Skill match ${before}% → ${after}%.`;
  const added = extra.length > 0 ? ` ${formatAdded(extra)} is in this PDF only.` : "";
  byId("tailor-state-note").textContent = `${scores}${added} Step 4 saves this version.`;
}

function dropTailorAfterEdit(what: string): void {
  const had = tailorAccepted;
  clearTailor();
  if (had) toast(`The ${what} changed, so the tailored resume was cleared. Tailor again when ready.`);
}

function rejectTailor(): void {
  if (!keptDraft) {
    clearTailor();
    return;
  }
  tailoredDraft = keptDraft;
  tailorAccepted = true;
  keptDraft = null;
  closeTailorReview();
  renderTailorState();
  toast("New draft rejected. The earlier tailored resume stays.");
}

function resumeProfile(): Profile {
  return tailorAccepted && tailoredDraft ? tailoredDraft.profile : readProfile();
}

function discardAiReview(): void {
  reviewGeneration += 1;
  const had = aiReview !== null;
  aiReview = null;
  aiReviewOfTailored = false;
  if (had && lastAnalysis && !byId("result").hidden) renderAnalysis(lastAnalysis);
}

function acceptTailor(): void {
  const draft = tailoredDraft;
  if (!draft) return;
  const approved = approveAddedSkills(draft, approvedAddedSkills());
  if (approved.addedSkills.length > 0) return;
  tailoredDraft = approved;
  tailorAccepted = true;
  aiReview = null;
  aiReviewOfTailored = false;
  reviewGeneration += 1;
  closeTailorReview();
  const analysis = analyze(readProfile(), byId<HTMLTextAreaElement>("jd").value);
  lastAnalysis = analysis;
  renderAnalysis(analysis);
  renderTailorState();
  byId("step-tailor").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
  const state = byId("tailor-state");
  state.classList.remove("is-flash");
  void state.offsetWidth;
  state.classList.add("is-flash");
  toast("Tailored resume accepted");
}

function openTailorReview(original: Profile, description: string): void {
  const draft = tailoredDraft;
  if (!draft) return;
  closeBookmark();
  paintScore(byId("review-original-score"), analyze(original, description).score);
  const warning = byId("review-warning");
  const added = draft.addedSkills;
  warning.hidden = added.length === 0;
  warning.textContent = added.length === 0
    ? ""
    : `This draft adds ${formatAdded(added)}, which is not in the profile. Include ${added.length === 1 ? "it" : "them"} in this PDF only. The saved profile stays unchanged.`;
  renderAddedSkills(added);
  refreshTailorApproval(original, description);
  byId("tailor-review").hidden = false;
  document.documentElement.classList.add("is-reviewing");
}

function renderAddedSkills(skills: string[]): void {
  const box = byId("added-skills");
  box.replaceChildren();
  box.hidden = skills.length === 0;
  for (const skill of skills) {
    const label = document.createElement("label");
    label.className = "added-skill";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = skill;
    input.addEventListener("change", () => {
      const draft = tailoredDraft;
      if (!draft) return;
      refreshTailorApproval(readProfile(), byId<HTMLTextAreaElement>("jd").value);
    });
    const text = document.createElement("span");
    text.textContent = `Include ${skill} in this PDF`;
    label.append(input, text);
    box.append(label);
  }
}

function approvedAddedSkills(): string[] {
  return [...byId("added-skills").querySelectorAll<HTMLInputElement>("input:checked")].map((input) => input.value);
}

function refreshTailorApproval(original: Profile, description: string): void {
  const draft = tailoredDraft;
  if (!draft) return;
  const preview = approveAddedSkills(draft, approvedAddedSkills());
  byId<HTMLButtonElement>("accept-tailor").disabled = preview.addedSkills.length > 0;
  paintScore(byId("review-tailored-score"), analyze(preview.profile, description).score);
  renderResumeSheet(byId("review-resume"), original, preview.profile, draft.addedSkills);
}

function closeTailorReview(): void {
  byId("tailor-review").hidden = true;
  document.documentElement.classList.remove("is-reviewing");
}

function paintScore(node: HTMLElement, score: number | null): void {
  node.textContent = score === null ? "—" : `${score}%`;
  if (score === null) node.style.removeProperty("--score");
  else node.style.setProperty("--score", scoreColor(score));
}

function setResumeNote(text: string): void {
  byId("resume-note").textContent = text;
}

function renderResumeSheet(root: HTMLElement, original: Profile, next: Profile, addedSkills: readonly string[] = []): void {
  root.replaceChildren();
  const name = document.createElement("h3");
  name.className = "resume-name";
  name.textContent = next.fullName.trim() || "Resume";
  root.append(name);
  const contact = [next.targetTitle, next.location, next.email, next.phone, next.links].map((part) => part.trim()).filter(Boolean);
  if (contact.length) {
    const line = document.createElement("p");
    line.className = "resume-contact";
    line.textContent = contact.join("  ·  ");
    root.append(line);
  }
  appendResumeSection(root, "Summary", () => appendParagraphs(root, original.summary, next.summary, addedSkills));
  const skills = next.skills.map((skill) => skill.trim()).filter(Boolean);
  if (skills.length) appendResumeSection(root, "Skills", () => appendSkillLine(root, skills, addedSkills));
  appendResumeSection(root, "Experience", () => appendExperience(root, original.experience, next.experience, addedSkills));
  appendResumeSection(root, "Projects", () => appendExperience(root, next.projects, next.projects, addedSkills));
  appendResumeSection(root, "Education", () => appendExperience(root, next.education, next.education, addedSkills));
}

function appendResumeSection(root: HTMLElement, title: string, fill: () => void): void {
  const before = root.childElementCount;
  fill();
  if (root.childElementCount === before) return;
  const heading = document.createElement("h4");
  heading.textContent = title;
  root.insertBefore(heading, root.children[before] ?? null);
}

function appendParagraphs(root: HTMLElement, original: string, next: string, addedSkills: readonly string[]): void {
  let paragraph: HTMLParagraphElement | null = null;
  for (const line of diffLines(original, next)) {
    if (!line.some((part) => part.text.trim())) {
      paragraph = null;
      continue;
    }
    if (!paragraph) {
      paragraph = document.createElement("p");
      root.append(paragraph);
    }
    appendParts(paragraph, line, addedSkills);
    paragraph.append(" ");
  }
}

function appendSkillLine(root: HTMLElement, skills: readonly string[], addedSkills: readonly string[]): void {
  const added = new Set(addedSkills.map((skill) => skill.toLowerCase()));
  const row = document.createElement("div");
  row.className = "resume-skills";
  for (const skill of skills) {
    const tile = document.createElement("span");
    tile.className = added.has(skill.toLowerCase()) ? "skill-tile" : "skill-chip";
    tile.textContent = skill;
    row.append(tile);
  }
  root.append(row);
}

function appendExperience(root: HTMLElement, original: string, next: string, addedSkills: readonly string[]): void {
  let job: HTMLDivElement | null = null;
  let list: HTMLUListElement | null = null;
  for (const line of diffLines(original, next)) {
    const text = line.map((part) => part.text).join("").trim();
    if (!text) {
      job = null;
      list = null;
      continue;
    }
    if (/^[-*•]\s+/.test(text)) {
      if (!job) {
        job = document.createElement("div");
        job.className = "resume-job";
        root.append(job);
      }
      if (!list) {
        list = document.createElement("ul");
        job.append(list);
      }
      const item = document.createElement("li");
      appendParts(item, stripBullet(line), addedSkills);
      list.append(item);
      continue;
    }
    if (list) {
      job = null;
      list = null;
    }
    if (!job) {
      job = document.createElement("div");
      job.className = "resume-job";
      root.append(job);
    }
    const role = document.createElement("p");
    role.className = "resume-role";
    appendParts(role, line, addedSkills);
    job.append(role);
  }
}

function diffLines(original: string, next: string): DiffPart[][] {
  const lines: DiffPart[][] = [[]];
  for (const part of addedParts(original, next)) {
    const bits = part.text.split(/(\n)/);
    for (const bit of bits) {
      if (bit === "\n") lines.push([]);
      else if (bit) lines[lines.length - 1].push({ text: bit, added: part.added });
    }
  }
  return lines;
}

function stripBullet(parts: DiffPart[]): DiffPart[] {
  const copy = parts.map((part) => ({ ...part }));
  let drop = (copy.map((part) => part.text).join("").match(/^[-*•]\s+/) ?? [""])[0].length;
  if (!drop) return copy;
  const kept: DiffPart[] = [];
  for (const part of copy) {
    if (drop <= 0) {
      kept.push(part);
      continue;
    }
    if (part.text.length <= drop) {
      drop -= part.text.length;
      continue;
    }
    kept.push({ text: part.text.slice(drop), added: part.added });
    drop = 0;
  }
  return kept;
}

function appendParts(parent: HTMLElement, parts: DiffPart[], addedSkills: readonly string[]): void {
  let marked = "";
  const flush = () => {
    if (!marked) return;
    appendMixed(parent, marked, true, addedSkills);
    marked = "";
  };
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    const laterAdded = parts.slice(index + 1).some((item) => item.added && item.text.trim());
    if (part.added || (marked && /^\s+$/.test(part.text) && laterAdded)) marked += part.text;
    else {
      flush();
      appendMixed(parent, part.text, false, addedSkills);
    }
  }
  flush();
}

function appendMixed(parent: HTMLElement, text: string, added: boolean, addedSkills: readonly string[]): void {
  for (const piece of skillPieces(text, addedSkills)) {
    if (piece.tile) {
      const tile = document.createElement("span");
      tile.className = "skill-tile";
      tile.textContent = piece.text;
      parent.append(tile);
      continue;
    }
    if (!added || !piece.text.trim()) {
      parent.append(piece.text);
      continue;
    }
    const mark = document.createElement("mark");
    mark.textContent = piece.text;
    parent.append(mark);
  }
}

function formatAdded(skills: string[]): string {
  if (skills.length <= 1) return skills[0] ?? "";
  if (skills.length === 2) return `${skills[0]} and ${skills[1]}`;
  return `${skills.slice(0, -1).join(", ")}, and ${skills.at(-1)}`;
}

function renderAnalysis(analysis: Analysis): void {
  const result = byId("result");
  const body = byId("result-body");
  result.hidden = false;
  body.replaceChildren();

  const board = document.createElement("div");
  board.className = "scoreboard";
  board.append(
    scoreTile(
      "Skill match",
      analysis.score,
      analysis.score === null
        ? "No specific tools found in the description. Paste the full job text."
        : "Required skills found in the profile. “A or B” counts if the profile has one.",
    ),
  );
  if (tailorAccepted && tailoredDraft) {
    const tailored = analyze(tailoredDraft.profile, byId<HTMLTextAreaElement>("jd").value);
    board.append(scoreTile("Tailored", tailored.score, "Skill match of the tailored resume. Step 4 saves this version."));
  }
  if (aiReview) {
    board.append(
      scoreTile(
        "AI ATS",
        aiReview.score,
        aiReviewOfTailored ? "Gemini’s read of the tailored resume for an ATS screen." : "Gemini’s read of the written resume for an ATS screen.",
      ),
    );
  } else {
    const tile = scoreTile("AI ATS", null, "A slower second opinion from Gemini. It runs only when you ask.");
    tile.classList.add("is-empty");
    const run = document.createElement("button");
    run.type = "button";
    run.className = "text-button";
    run.textContent = "Run AI review";
    run.addEventListener("click", () => {
      void reviewCurrentJob();
    });
    tile.append(run);
    board.append(tile);
  }
  body.append(board);

  if (analysis.yearsMention) {
    const years = document.createElement("p");
    years.className = "note";
    years.textContent = `The description mentions ${analysis.yearsMention} of experience. Years are not compared here.`;
    body.append(years);
  }

  const groups = document.createElement("div");
  groups.className = "result-groups";
  groups.append(
    tagBlock("In profile", analysis.required.filter((group) => group.matched).map((group) => group.matchedLabel ?? group.label), "tag"),
    tagBlock("Missing from profile", analysis.missing.map((group) => group.label), "tag miss"),
    tagBlock(
      "Preferred",
      analysis.preferred.map((skill) => (skill.matched ? skill.label : `${skill.label} — missing`)),
      "tag soft",
    ),
  );
  body.append(groups);
  appendAiReview(body);

  const headline = document.createElement("p");
  headline.className = "headline-note";
  headline.textContent = tailoredHeadline(resumeProfile(), analysis);
  body.append(headline);
  byId("step-check").classList.add("is-done");
}

function scoreTile(label: string, score: number | null, caption: string): HTMLDivElement {
  const tile = document.createElement("div");
  tile.className = "score-tile";
  const name = document.createElement("p");
  name.className = "score-label";
  name.textContent = label;
  const number = document.createElement("p");
  number.className = "score-num";
  number.textContent = score === null ? "—" : `${score}%`;
  const track = document.createElement("span");
  track.className = "score-track";
  const fill = document.createElement("span");
  fill.className = "score-fill";
  if (score !== null) {
    const color = scoreColor(score);
    number.style.setProperty("--score", color);
    fill.style.setProperty("--score", color);
    fill.style.width = `${Math.min(100, Math.max(0, score))}%`;
  }
  track.append(fill);
  const note = document.createElement("p");
  note.className = "score-caption";
  note.textContent = caption;
  tile.append(name, number, track, note);
  return tile;
}

async function reviewCurrentJob(): Promise<void> {
  if (action) return;
  commitSkillInput(true);
  if (tailoredDraft && tailoredDraft.addedSkills.length > 0) {
    toast(`Include ${formatAdded(tailoredDraft.addedSkills)} in this PDF from the review, or reject the draft.`);
    return;
  }
  const ofTailored = tailorAccepted && tailoredDraft !== null;
  const profile = resumeProfile();
  if (!profileHasContent(profile)) {
    toast("Fill in the profile first");
    return;
  }
  const description = byId<HTMLTextAreaElement>("jd").value;
  if (!description.trim()) {
    toast("Paste the job description first");
    return;
  }
  if (!byId<HTMLInputElement>("gemini-key").value.trim()) {
    toast("Paste a Gemini API key first.");
    return;
  }
  const generation = ++reviewGeneration;
  const button = byId<HTMLButtonElement>("ai-review-button");
  action = "review";
  button.disabled = true;
  button.textContent = "Reviewing…";
  showAction("Reviewing", "Wait until this finishes.", true);
  try {
    const review = await reviewResume(
      profile,
      { company: value("company"), role: value("role"), description },
      byId<HTMLInputElement>("gemini-key").value,
      fetch,
      loadThinkingLevel(),
      loadGeminiModel(),
    );
    if (generation !== reviewGeneration) return;
    aiReview = review;
    aiReviewOfTailored = ofTailored;
    const analysis = analyze(readProfile(), description);
    lastAnalysis = analysis;
    renderAnalysis(analysis);
  } catch (error) {
    if (generation !== reviewGeneration) return;
    toast(error instanceof TailorError ? error.message : "Could not review the resume");
  } finally {
    button.disabled = false;
    button.textContent = "AI review";
    if (action === "review") {
      action = null;
      hideAction();
    }
  }
}

function appendAiReview(body: HTMLElement): void {
  const review = aiReview;
  if (!review) return;
  const section = document.createElement("section");
  section.id = "ai-review";
  section.className = "ai-review";
  const title = document.createElement("p");
  title.className = "ai-review-title";
  title.textContent = "AI review notes";
  const groups = document.createElement("div");
  groups.className = "result-groups";
  groups.append(tagBlock("Covered", review.matched, "tag"), tagBlock("Not shown", review.missing, "tag miss"));
  section.append(title, groups, noteList("Wording", review.phrasing));
  body.append(section);
}

function noteList(title: string, lines: string[]): HTMLElement {
  const wrap = document.createElement("div");
  const heading = document.createElement("p");
  heading.className = "group-title";
  heading.textContent = title;
  wrap.append(heading);
  if (lines.length === 0) {
    const empty = document.createElement("p");
    empty.className = "note";
    empty.textContent = "None";
    wrap.append(empty);
    return wrap;
  }
  const list = document.createElement("ul");
  list.className = "ai-notes";
  for (const line of lines) {
    const item = document.createElement("li");
    item.textContent = line;
    list.append(item);
  }
  wrap.append(list);
  return wrap;
}

function tagBlock(title: string, labels: string[], className: string): HTMLElement {
  const wrap = document.createElement("div");
  const heading = document.createElement("p");
  heading.className = "group-title";
  heading.textContent = title;
  wrap.append(heading);
  if (labels.length === 0) {
    const empty = document.createElement("p");
    empty.className = "note";
    empty.textContent = "None";
    wrap.append(empty);
    return wrap;
  }
  const list = document.createElement("ul");
  list.className = "groups";
  for (const label of labels) {
    const item = document.createElement("li");
    item.className = className;
    item.textContent = label;
    list.append(item);
  }
  wrap.append(list);
  return wrap;
}

async function saveApplication(): Promise<void> {
  if (saving || action) return;
  commitSkillInput(true);
  const company = value("company").trim();
  const role = value("role").trim();
  if (!company && !role) {
    toast("Enter a company or role title");
    return;
  }
  const duplicates = findDuplicateApplications(applications, { company, role, url: value("url").trim() });
  if (duplicates.length > 0) {
    saving = true;
    try {
      const choice = await askAboutDuplicate(duplicates);
      if (choice !== "add") return;
    } finally {
      saving = false;
    }
  }
  const profile = readProfile();
  if (tailoredDraft && tailoredDraft.addedSkills.length > 0) {
    toast(`Include ${formatAdded(tailoredDraft.addedSkills)} in this PDF from the review, or reject the draft.`);
    return;
  }
  saving = true;
  action = "save";
  showAction("Adding", "Saving this application.");
  const started = performance.now();
  let message = "";
  try {
    const usedTailor = tailorAccepted && tailoredDraft !== null;
    const pdfProfile = resumeProfile();
    const description = byId<HTMLTextAreaElement>("jd").value;
    const analysis = analyze(profile, description);
    const tailoredAnalysis = usedTailor ? analyze(pdfProfile, description) : null;
    const application: Application = {
      id: createId(),
      company,
      role,
      url: value("url").trim(),
      salary: value("salary").trim(),
      status: byId<HTMLSelectElement>("status").value as Status,
      createdAt: new Date().toISOString(),
      score: analysis.score,
      tailoredScore: tailoredAnalysis?.score ?? null,
      aiScore: aiReview?.score ?? null,
      notes: value("notes").trim(),
      headline: tailoredHeadline(pdfProfile, analysis),
      resumeName: "",
    };
    if (profileHasContent(pdfProfile)) {
      try {
        const bytes = await resumePdf(pdfProfile);
        application.resumeName = resumeFileName(pdfProfile, company, role);
        await putResume(application.id, application.resumeName, bytes);
        if (accountUserId) await saveCloudResume(accountUserId, application.id, bytes);
      } catch {
        application.resumeName = "";
        message = "Application added, but the resume PDF could not be stored";
      }
    }
    applications = [application, ...applications];
    persistApplications();
    pageIndex = 0;
    renderApplications();
    if (application.resumeName || !profileHasContent(pdfProfile)) {
      clearTailor();
      message = !application.resumeName
        ? "Application added. Fill in the profile to save a resume PDF."
        : usedTailor
          ? "Application added. Tailored resume PDF saved."
          : "Application added. Resume PDF saved.";
    }
    const remaining = ACTION_HOLD_MS - (performance.now() - started);
    if (remaining > 0) await wait(remaining);
  } finally {
    saving = false;
    if (action === "save") {
      action = null;
      hideAction();
    }
  }
  if (message) toast(message);
}

function renderApplications(): void {
  const body = byId<HTMLTableSectionElement>("app-body");
  const empty = applications.length === 0;
  const listed = orderedApplications(applications, statusFilterValue, listOrderValue);
  const filteredEmpty = !empty && listed.length === 0;
  byId("app-empty").hidden = !empty;
  byId("app-filter-empty").hidden = !filteredEmpty;
  const wrap = body.closest(".table-wrap");
  if (wrap instanceof HTMLElement) wrap.hidden = empty || filteredEmpty;
  byId("tracker-tools").hidden = empty;
  byId("pager").hidden = empty || filteredEmpty;

  const page = applicationPage(listed, pageChoiceValue, pageIndex);
  pageIndex = page.pageIndex;
  body.replaceChildren();
  for (const application of page.items) body.append(applicationRow(application));

  byId<HTMLSelectElement>("status-filter").value = statusFilterValue;
  byId<HTMLSelectElement>("list-order").value = listOrderValue;
  byId<HTMLSelectElement>("page-size").value = pageChoiceValue;
  byId("pager-summary").textContent = pageRange(page.from, page.to, listed.length);
  byId("pager-nav").hidden = page.pages < 2;
  byId<HTMLButtonElement>("page-prev").disabled = page.pageIndex === 0;
  byId<HTMLButtonElement>("page-next").disabled = page.pageIndex >= page.pages - 1;
  renderStats();
}

function renderStats(): void {
  const empty = applications.length === 0;
  byId("stats-empty").hidden = !empty;
  byId("stats-body").hidden = empty;
  if (empty) {
    clearStatsCharts();
    return;
  }

  const response = responseSplit(applications);
  const responseRate = response.sent === 0 ? null : Math.round((response.moved / response.sent) * 100);
  byId("stats-response-value").textContent = responseRate === null ? "—" : `${responseRate}%`;
  byId("stats-response-note").textContent = response.sent === 0
    ? "Drafts are not counted."
    : `${response.moved} of ${response.sent} moved past Applied`;

  const tailor = tailorLift(applications);
  byId("stats-tailor-value").textContent = tailor.lift === null ? "—" : formatLift(tailor.lift);
  byId("stats-tailor-note").textContent = tailor.compared === 0
    ? "No tailored scores yet."
    : `${tailor.higher} of ${tailor.compared} scored higher`;

  const scores = scoreAverages(applications);
  byId("stats-scores-empty").hidden = scores.length > 0;

  const salary = salaryChart(applications);
  byId("stats-salary-value").textContent = salary.median === null ? "—" : formatSalaryAmount(salary.median, salary.currency);
  byId("stats-salary-note").textContent = salaryNote(salary);

  renderStatsCharts({
    statuses: statusCounts(applications),
    weeks: weeklyCounts(applications),
    responses: statusCounts(applications.filter((item) => item.status !== "draft")),
    tailor: tailorBands(applications),
    scores,
    salary,
  });
}

function salaryNote(salary: ReturnType<typeof salaryChart>): string {
  if (salary.parsed === 0) return "No salary ranges yet.";
  const range = salary.parsed === 1 ? "range" : "ranges";
  const hourly = salary.hourly === 0 ? "" : ` Hourly pay is estimated at 2,080 hours a year.`;
  const skipped = salary.skipped === 0 ? "" : ` ${salary.skipped} in another currency ${salary.skipped === 1 ? "is" : "are"} not shown.`;
  const more = salary.parsed > salary.bars.length ? ` Showing the ${salary.bars.length} most recent.` : "";
  return `Median of ${salary.parsed} ${range}.${hourly}${skipped}${more}`;
}

function formatLift(lift: number): string {
  if (lift > 0) return `+${lift}`;
  if (lift < 0) return `−${Math.abs(lift)}`;
  return "0";
}

function pageRange(from: number, to: number, total: number): string {
  if (total === 0) return "";
  return from === to ? `${from} of ${total}` : `${from}–${to} of ${total}`;
}

function storedPageChoice(): PageChoice {
  try {
    return pageChoice(localStorage.getItem(PAGE_SIZE_KEY));
  } catch {
    return "10";
  }
}

function storedStatusFilter(): StatusFilter {
  try {
    return statusFilter(localStorage.getItem(STATUS_FILTER_KEY));
  } catch {
    return "all";
  }
}

function storedListOrder(): ListOrder {
  try {
    return listOrder(localStorage.getItem(LIST_ORDER_KEY));
  } catch {
    return "newest";
  }
}

function storeChoice(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* the choice still applies until the page is closed */
  }
}

function applicationRow(application: Application): HTMLTableRowElement {
  const row = document.createElement("tr");
  const date = cell(new Date(application.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }));
  date.className = "date-cell";
  row.append(date);
  row.append(companyCell(application));
  const role = cell(application.role || "—");
  role.className = "role-cell";
  row.append(role);
  const salary = cell(application.salary || "—");
  salary.className = application.salary ? "salary-cell" : "score-empty";
  row.append(salary);
  row.append(scoreCell(application.score));
  row.append(scoreCell(application.aiScore));
  row.append(scoreCell(application.tailoredScore));

  const statusCell = document.createElement("td");
  const select = document.createElement("select");
  select.className = "status-pill";
  select.dataset.status = application.status;
  select.setAttribute("aria-label", `Status for ${application.company || application.role || "this application"}`);
  for (const status of STATUSES) {
    const option = document.createElement("option");
    option.value = status.id;
    option.textContent = status.label;
    option.selected = status.id === application.status;
    select.append(option);
  }
  select.addEventListener("change", () => {
    updateApplication(application.id, { status: select.value as Status });
    renderApplications();
  });
  statusCell.append(select);
  row.append(statusCell);

  const notesCell = document.createElement("td");
  const notes = document.createElement("input");
  notes.className = "row-note";
  notes.placeholder = "Add a note";
  notes.setAttribute("aria-label", "Note");
  notes.value = application.notes;
  notes.addEventListener("change", () => updateApplication(application.id, { notes: notes.value }));
  notesCell.append(notes);
  row.append(notesCell);

  row.append(resumeCell(application));

  const actionCell = document.createElement("td");
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "danger small";
  remove.textContent = "Remove";
  remove.addEventListener("click", () => {
    void deleteResume(application.id);
    if (accountUserId) {
      const userId = accountUserId;
      enqueueCloud(() => deleteCloudResume(userId, application.id));
    }
    applications = applications.filter((item) => item.id !== application.id);
    persistApplications();
    renderApplications();
  });
  actionCell.append(remove);
  row.append(actionCell);
  return row;
}

function resumeCell(application: Application): HTMLTableCellElement {
  const cellElement = document.createElement("td");
  if (!application.resumeName) {
    cellElement.textContent = "—";
    return cellElement;
  }
  const button = document.createElement("button");
  button.type = "button";
  button.className = "ghost small";
  button.textContent = "Download";
  button.addEventListener("click", () => {
    void downloadResume(application);
  });
  cellElement.append(button);
  return cellElement;
}

async function downloadResume(application: Application): Promise<void> {
  let blob: Blob | null = null;
  try {
    blob = await getResume(application.id);
  } catch {
    blob = null;
  }
  if (!blob && accountUserId) {
    try {
      blob = await fetchCloudResume(accountUserId, application.id);
      if (blob) await putResume(application.id, application.resumeName || "resume.pdf", new Uint8Array(await blob.arrayBuffer()));
    } catch {
      blob = null;
    }
  }
  if (!blob) {
    toast("This resume PDF is no longer available");
    return;
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = application.resumeName || "resume.pdf";
  link.click();
  URL.revokeObjectURL(link.href);
}

function companyCell(application: Application): HTMLTableCellElement {
  const cellElement = document.createElement("td");
  cellElement.className = "company-cell";
  const href = safeUrl(application.url);
  const label = application.company || "—";
  if (!href) {
    cellElement.textContent = label;
    return cellElement;
  }
  const link = document.createElement("a");
  link.href = href;
  link.target = "_blank";
  link.rel = "noreferrer";
  link.textContent = label;
  cellElement.append(link);
  return cellElement;
}

function updateApplication(id: string, patch: Partial<Application>): void {
  applications = applications.map((item) => (item.id === id ? { ...item, ...patch } : item));
  persistApplications();
}

async function downloadBackup(): Promise<void> {
  commitSkillInput(true);
  let stored: Awaited<ReturnType<typeof allResumes>> = [];
  try {
    stored = await allResumes();
  } catch {
    if (applications.some((item) => item.resumeName)) toast("Export does not include resume PDFs");
  }
  const byId = new Map(stored.map((file) => [file.id, file]));
  const resumes = applications.flatMap((application) => {
    if (!application.resumeName) return [];
    const file = byId.get(application.id);
    if (!file || file.bytes.length === 0) return [];
    return [{ id: application.id, fileName: application.resumeName, data: encodeBytes(file.bytes) }];
  });
  const payload = JSON.stringify(exportData(readProfile(), applications, resumes), null, 2);
  const blob = new Blob([payload], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "job-apply.json";
  link.click();
  URL.revokeObjectURL(link.href);
}

async function importBackup(): Promise<void> {
  const input = byId<HTMLInputElement>("import-file");
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    toast("File is not JSON");
    return;
  }
  const backup = importData(parsed);
  if (!backup) {
    toast("This JSON does not match");
    return;
  }
  if (!confirm("Replace the profile and application list with data from the file?")) return;
  const restored: string[] = [];
  let resumesStored = true;
  try {
    await clearResumes();
    for (const resume of backup.resumes) {
      const bytes = decodeBytes(resume.data);
      if (!bytes) continue;
      await putResume(resume.id, resume.fileName, bytes);
      restored.push(resume.id);
    }
  } catch {
    resumesStored = false;
  }
  const kept = new Set(restored);
  fillProfile(backup.profile);
  applications = backup.applications.map((application) =>
    resumesStored && application.resumeName && !kept.has(application.id) ? { ...application, resumeName: "" } : application,
  );
  persistProfile();
  persistApplications();
  if (accountUserId) {
    const userId = accountUserId;
    const snapshot = applications;
    enqueueCloud(async () => {
      for (const application of snapshot) {
        if (!application.resumeName) continue;
        const file = await getResume(application.id);
        if (!file) continue;
        await saveCloudResume(userId, application.id, new Uint8Array(await file.arrayBuffer()));
      }
    });
  }
  renderApplications();
  toast(resumesStored ? "Data imported" : "List imported, but resume PDFs could not be stored");
}

function confirmReplace(message: string): boolean {
  const current = readProfile();
  const dirty = FIELD_IDS.some((id) => current[id].trim()) || skills.length > 0;
  return !dirty || confirm(message);
}

async function loadProfileFromPdf(file: File): Promise<void> {
  let text = "";
  try {
    text = await textFromPdf(await file.arrayBuffer());
  } catch {
    toast("Could not read this PDF");
    return;
  }
  const profile = profileFromResumeText(text);
  if (!profileHasContent(profile)) {
    toast("This PDF has no readable text");
    return;
  }
  if (!confirmReplace("Replace the current profile with this PDF?")) return;
  fillProfile(profile);
  persistProfile();
  clearTailor();
  toast("Profile loaded from PDF");
}

function fillProfile(profile: Profile): void {
  for (const id of FIELD_IDS) byId<HTMLInputElement | HTMLTextAreaElement>(id).value = profile[id];
  skills = [...profile.skills];
  profileEditing = !profileHasContent(profile);
  renderSkills();
}

function renderProfileSummary(): void {
  const profile = readProfile();
  if (!profileHasContent(profile)) profileEditing = true;
  const collapsed = !profileEditing;
  byId("profile-panel").classList.toggle("is-collapsed", collapsed);
  byId("profile-summary").hidden = !collapsed;
  byId("profile-form").hidden = collapsed;
  const edit = byId<HTMLButtonElement>("edit-profile");
  edit.hidden = !profileHasContent(profile);
  edit.textContent = collapsed ? "Edit" : "Done";
  edit.setAttribute("aria-expanded", String(!collapsed));
  if (!collapsed) return;

  byId("summary-name").textContent = profile.fullName.trim() || "No name yet";
  byId("summary-role").textContent = profile.targetTitle.trim();
  byId("summary-role").hidden = !profile.targetTitle.trim();
  byId("summary-text").textContent = profile.summary.trim();
  byId("summary-text").hidden = !profile.summary.trim();

  const box = byId("summary-skills");
  box.replaceChildren();
  for (const skill of profile.skills) {
    const chip = document.createElement("span");
    chip.className = "summary-skill";
    chip.textContent = skill;
    box.append(chip);
  }
  box.hidden = profile.skills.length === 0;

  const roles = profile.experience.split("\n").filter((line) => /\b\d{1,2}\/\d{4}\b/.test(line)).length;
  const meta = [
    profile.location.trim(),
    profile.skills.length ? `${profile.skills.length} ${profile.skills.length === 1 ? "skill" : "skills"}` : "",
    roles ? `${roles} ${roles === 1 ? "role" : "roles"}` : "",
  ].filter(Boolean);
  byId("summary-meta").textContent = meta.join("  ·  ");
  byId("summary-meta").hidden = meta.length === 0;
}

function readProfile(): Profile {
  const profile = {
    fullName: "",
    targetTitle: "",
    location: "",
    email: "",
    phone: "",
    links: "",
    summary: "",
    skills: [...skills],
    experience: "",
    projects: "",
    education: "",
  };
  for (const id of FIELD_IDS) profile[id] = byId<HTMLInputElement | HTMLTextAreaElement>(id).value;
  return profile;
}

function renderSkills(): void {
  const box = byId("skill-chips");
  box.replaceChildren();
  for (const skill of skills) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.textContent = `${skill} ×`;
    chip.addEventListener("click", () => {
      skills = skills.filter((item) => item !== skill);
      renderSkills();
      persistProfile();
      dropTailorAfterEdit("profile");
    });
    box.append(chip);
  }
  renderProfileSummary();
}

function commitSkillInput(forceAll: boolean): void {
  const raw = skillInput.value;
  if (!forceAll && !raw.includes(",")) return;
  const parts = raw.split(",").map((part) => part.trim()).filter(Boolean);
  if (!forceAll && !raw.trim().endsWith(",")) {
    skillInput.value = parts.pop() ?? "";
  } else {
    skillInput.value = "";
  }
  addSkills(parts);
}

function addSkills(values: string[]): void {
  let changed = false;
  for (const raw of values) {
    const skill = raw.trim();
    if (skill.length < 2) continue;
    if (skills.some((item) => item.toLowerCase() === skill.toLowerCase())) continue;
    skills.push(skill);
    changed = true;
  }
  if (!changed) return;
  renderSkills();
  persistProfile();
  dropTailorAfterEdit("profile");
}

function fillSkillList(): void {
  const list = byId<HTMLDataListElement>("skill-list");
  for (const label of catalogLabels()) {
    const option = document.createElement("option");
    option.value = label;
    list.append(option);
  }
}

function currentHeadline(): string {
  if (!lastAnalysis) return "";
  return tailoredHeadline(resumeProfile(), lastAnalysis);
}

function currentResume(): string {
  if (!lastAnalysis) return "";
  return resumeText(resumeProfile(), lastAnalysis);
}

function currentLetter(): string {
  if (!lastAnalysis) return "";
  return coverLetter(resumeProfile(), lastAnalysis, value("company"), value("role"));
}

async function copyText(text: string): Promise<void> {
  if (!text) {
    toast("Analyze a job first");
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    toast("Copied");
  } catch {
    toast("Could not copy");
  }
}

function scoreCell(score: number | null): HTMLTableCellElement {
  const item = document.createElement("td");
  if (score === null) {
    item.className = "score-empty";
    item.textContent = "—";
    return item;
  }
  const badge = document.createElement("span");
  badge.className = "score-badge";
  badge.style.setProperty("--score", scoreColor(score));
  badge.textContent = `${score}%`;
  item.append(badge);
  return item;
}

function cell(text: string): HTMLTableCellElement {
  const item = document.createElement("td");
  item.textContent = text;
  return item;
}

function value(id: string): string {
  return byId<HTMLInputElement>(id).value;
}

function safeUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") return parsed.toString();
  } catch {
    return null;
  }
  return null;
}

function createId(): string {
  if ("randomUUID" in crypto) return crypto.randomUUID();
  return `app-${Date.now()}`;
}

function toast(message: string): void {
  const node = byId("toast");
  node.textContent = message;
  node.classList.add("show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => node.classList.remove("show"), 2200);
}

function byId<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id}`);
  return node as T;
}

function persistProfile(): void {
  saveProfile(readProfile());
  if (hydrating || !accountUserId) return;
  const userId = accountUserId;
  window.clearTimeout(profileTimer);
  profileTimer = window.setTimeout(() => {
    enqueueCloud(() => saveCloudProfile(userId, readProfile()));
  }, 400);
}

function persistApplications(): void {
  const userId = accountUserId;
  const previousIds = applications.map((item) => item.id).join("\n");
  void (async () => {
    if (!hydrating) applications = await normalizeApplicationIds(applications);
    saveApplications(applications);
    if (applications.map((item) => item.id).join("\n") !== previousIds) renderApplications();
    if (hydrating || !userId) return;
    const snapshot = applications;
    enqueueCloud(() => saveCloudApplications(userId, snapshot));
  })();
}

async function normalizeApplicationIds(list: Application[]): Promise<Application[]> {
  const next: Application[] = [];
  for (const application of list) {
    if (isUuid(application.id)) {
      next.push(application);
      continue;
    }
    const id = crypto.randomUUID();
    const blob = await getResume(application.id).catch(() => null);
    if (blob) {
      await putResume(id, application.resumeName || "resume.pdf", new Uint8Array(await blob.arrayBuffer()));
      await deleteResume(application.id);
    }
    next.push({ ...application, id });
  }
  return next;
}

function enqueueCloud(task: () => Promise<void>): void {
  syncState.pending += 1;
  renderSync();
  cloudChain = cloudChain.then(async () => {
    try {
      await task();
      syncState.lastSynced = Date.now();
      syncState.failed = false;
    } catch (error) {
      syncState.failed = true;
      toast(cloudErrorMessage(error));
    } finally {
      syncState.pending -= 1;
      renderSync();
    }
  });
}

async function startAccount(): Promise<void> {
  choosingPassword = recoveryLink();
  const { data } = await supabase.auth.getSession();
  if (choosingPassword) setGateMode("reset");
  else if (data.session && arrivalLink()) {
    try {
      await presentEntry(async () => {
        await applySession(data.session);
      });
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not sign in");
    }
  } else await applySession(data.session);
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY") {
      choosingPassword = true;
      setGateMode("reset");
      return;
    }
    if (choosingPassword || entering) return;
    if (event === "SIGNED_IN" || event === "SIGNED_OUT") void applySession(session);
  });
}

function wireSecretToggles(): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>(".secret-toggle")) {
    button.addEventListener("click", () => {
      const input = button.parentElement?.querySelector("input");
      if (!(input instanceof HTMLInputElement)) return;
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      button.setAttribute("aria-pressed", String(show));
      button.setAttribute("aria-label", show ? "Hide password" : "Show password");
    });
  }
}

function showWorkspace(signedIn: boolean): void {
  byId("gate").hidden = signedIn;
  byId("workspace").hidden = !signedIn;
  if (signedIn) resizeStatsCharts();
  if (!signedIn) closeSettings();
  setThemeChoiceEnabled(signedIn);
}

function showAccountChip(fallback = ""): void {
  const name = nameFromMetadata(accountMetadata, fallback || accountDisplayName);
  accountDisplayName = name.label;
  byId("account-avatar").textContent = name.initials;
  byId("menu-avatar").textContent = name.initials;
  byId("menu-name").textContent = name.label || "Your account";
  const label = byId("account-name");
  label.textContent = name.label;
  label.hidden = name.label.length === 0;
  byId("open-settings").setAttribute("aria-label", name.label ? `${name.label}, account` : "Account");
}

function withAccountName(profile: Profile): Profile {
  if (profile.fullName.trim() || !accountDisplayName) return profile;
  return { ...profile, fullName: accountDisplayName };
}

function setGateMode(mode: "sign-in" | "sign-up" | "forgot" | "reset"): void {
  gateMode = mode;
  byId("sign-up-fields").hidden = mode !== "sign-up";
  byId("account-email-field").hidden = mode === "reset";
  byId("password-field").hidden = mode === "forgot" || mode === "reset";
  byId("reset-fields").hidden = mode !== "reset";
  byId("magic-link").hidden = mode !== "forgot";
  byId("forgot-password").hidden = mode !== "sign-in";
  byId("sign-up").hidden = mode === "reset";
  byId("gate-links").hidden = mode === "reset";
  const title = byId("gate-title");
  const lede = byId("gate-lede");
  const submit = byId("sign-in");
  const back = byId("sign-up");
  if (mode === "sign-up") {
    title.textContent = "Create account";
    lede.textContent = "Keep your resume and applications in one place.";
    submit.textContent = "Create account";
    back.textContent = "Sign in";
  } else if (mode === "forgot") {
    title.textContent = "Reset password";
    lede.textContent = "Enter your email. We'll send a link to choose a new password.";
    submit.textContent = "Send reset link";
    back.textContent = "Sign in";
  } else if (mode === "reset") {
    title.textContent = "New password";
    lede.textContent = "Choose a new password. You'll be signed in after saving it.";
    submit.textContent = "Save password";
  } else {
    title.textContent = "Sign in";
    lede.textContent = "Open your resume and applications.";
    submit.textContent = "Sign in";
    back.textContent = "Create account";
  }
  byId<HTMLInputElement>("account-password").autocomplete = mode === "sign-up" ? "new-password" : "current-password";
}

async function applySession(
  session: { user: { id: string; email?: string; user_metadata?: Record<string, unknown> } } | null,
): Promise<void> {
  if (!session) {
    showWorkspace(false);
    accountMetadata = undefined;
    accountDisplayName = "";
    showAccountChip();
    if (!accountUserId) return;
    accountUserId = null;
    syncState.lastSynced = null;
    syncState.failed = false;
    renderSync();
    window.clearTimeout(profileTimer);
    hydrating = true;
    fillProfile(emptyProfile);
    saveProfile(emptyProfile);
    applications = [];
    saveApplications(applications);
    renderApplications();
    hydrating = false;
    toast("Signed out");
    return;
  }
  showWorkspace(true);
  accountMetadata = keepAccountMetadata(accountMetadata, session.user.user_metadata);
  showAccountChip(readProfile().fullName);
  byId("account-label").textContent = session.user.email ?? "Signed in";
  if (accountUserId === session.user.id) return;
  accountUserId = session.user.id;
  await loadAccount(session.user.id);
}

async function loadAccount(userId: string): Promise<void> {
  let remote: Awaited<ReturnType<typeof fetchAccount>>;
  try {
    remote = await fetchAccount(userId);
    syncState.lastSynced = Date.now();
    syncState.failed = false;
    renderSync();
  } catch (error) {
    syncState.failed = true;
    renderSync();
    toast(cloudErrorMessage(error));
    hydrating = true;
    const local = loadProfile();
    showAccountChip(local.fullName);
    fillProfile(local);
    applications = loadApplications();
    saveApplications(applications);
    renderApplications();
    hydrating = false;
    scoreOpenJob();
    return;
  }
  const localProfile = loadProfile();
  const localApplications = loadApplications();
  const remoteEmpty = !profileHasContent(remote.profile) && remote.applications.length === 0;
  const localHas = profileHasContent(localProfile) || localApplications.length > 0;
  if (remoteEmpty && localHas) {
    const copy = confirm("This account is empty. Copy the resume and applications from this browser into the account?");
    if (!copy) {
      showAccountChip(localProfile.fullName);
      toast("Signed in. This account is empty.");
      return;
    }
    const profile = withAccountName(localProfile);
    hydrating = true;
    fillProfile(profile);
    saveProfile(profile);
    showAccountChip(profile.fullName);
    applications = await normalizeApplicationIds(localApplications);
    saveApplications(applications);
    renderApplications();
    hydrating = false;
    scoreOpenJob();
    try {
      await saveCloudProfile(userId, profile);
      await saveCloudApplications(userId, applications);
      for (const application of applications) {
        if (!application.resumeName) continue;
        const file = await getResume(application.id);
        if (!file) continue;
        await saveCloudResume(userId, application.id, new Uint8Array(await file.arrayBuffer()));
      }
      toast("Copied this browser's data into the account");
    } catch (error) {
      toast(cloudErrorMessage(error));
    }
    return;
  }
  const profile = withAccountName(remote.profile);
  hydrating = true;
  fillProfile(profile);
  saveProfile(profile);
  showAccountChip(profile.fullName);
  applications = remote.applications;
  saveApplications(applications);
  renderApplications();
  hydrating = false;
  scoreOpenJob();
  if (profile.fullName !== remote.profile.fullName) {
    try {
      await saveCloudProfile(userId, profile);
    } catch (error) {
      toast(cloudErrorMessage(error));
    }
  }
  toast("Signed in");
}

async function submitSignIn(): Promise<void> {
  const credentials = accountCredentials();
  if (!credentials || entering) return;
  try {
    await presentEntry(async () => {
      await signIn(credentials.email, credentials.password);
      const { data } = await supabase.auth.getSession();
      await applySession(data.session);
    });
  } catch (error) {
    toast(error instanceof Error ? error.message : "Could not sign in");
  }
}

async function submitSignUp(): Promise<void> {
  const credentials = accountCredentials();
  if (!credentials) return;
  const firstName = byId<HTMLInputElement>("account-first-name").value.trim();
  const lastName = byId<HTMLInputElement>("account-last-name").value.trim();
  if (!accountName(firstName, lastName).label.includes(" ")) {
    toast("Enter your first and last name");
    return;
  }
  if (entering) return;
  try {
    await presentEntry(async () => {
      const result = await signUp(credentials.email, credentials.password, currentPageUrl(), { firstName, lastName });
      if (result === "confirm") {
        setGateMode("sign-in");
        toast("Check your email to confirm the account, then sign in.");
        return;
      }
      const { data } = await supabase.auth.getSession();
      await applySession(data.session);
    }, "Creating account", "Wait until this finishes.");
  } catch (error) {
    toast(error instanceof Error ? error.message : "Could not create the account");
  }
}

async function submitSignOut(): Promise<void> {
  try {
    await signOut();
  } catch (error) {
    toast(error instanceof Error ? error.message : "Could not sign out");
  }
}

async function submitPasswordReset(): Promise<void> {
  const email = accountEmail();
  if (!email || gateBusy) return;
  gateBusy = true;
  try {
    await sendPasswordReset(email, currentPageUrl());
    setGateMode("sign-in");
    toast("Check your email for a link to choose a new password.");
  } catch (error) {
    toast(error instanceof Error ? error.message : "Could not send the reset link");
  } finally {
    gateBusy = false;
  }
}

async function submitMagicLink(): Promise<void> {
  const email = accountEmail();
  if (!email || gateBusy) return;
  gateBusy = true;
  try {
    await sendMagicLink(email, currentPageUrl());
    setGateMode("sign-in");
    toast("Check your email for a sign-in link.");
  } catch (error) {
    toast(error instanceof Error ? error.message : "Could not send the sign-in link");
  } finally {
    gateBusy = false;
  }
}

async function submitNewPassword(): Promise<void> {
  if (gateBusy) return;
  const password = byId<HTMLInputElement>("new-password").value;
  const confirm = byId<HTMLInputElement>("confirm-password").value;
  if (password.length < 6) {
    toast("Use at least 6 characters in the password");
    return;
  }
  if (password !== confirm) {
    toast("Those passwords don't match");
    return;
  }
  if (entering) return;
  try {
    await presentEntry(async () => {
      await updatePassword(password);
      choosingPassword = false;
      setGateMode("sign-in");
      const { data } = await supabase.auth.getSession();
      await applySession(data.session);
    });
    toast("Password updated");
  } catch (error) {
    toast(error instanceof Error ? error.message : "Could not update the password");
  }
}

function accountEmail(): string | null {
  const email = byId<HTMLInputElement>("account-email").value.trim();
  if (!email) {
    toast("Enter your email");
    return null;
  }
  return email;
}

function recoveryLink(): boolean {
  const hash = new URLSearchParams(location.hash.startsWith("#") ? location.hash.slice(1) : location.hash);
  if (hash.get("type") === "recovery") return true;
  return new URLSearchParams(location.search).get("type") === "recovery";
}

function arrivalLink(): boolean {
  const hash = new URLSearchParams(location.hash.startsWith("#") ? location.hash.slice(1) : location.hash);
  const type = hash.get("type") ?? new URLSearchParams(location.search).get("type");
  return type === "magiclink" || type === "signup" || type === "invite" || hash.has("access_token");
}

async function presentEntry(work: () => Promise<void>, title = "Signing in", note = "Opening your resume."): Promise<void> {
  if (entering) return;
  entering = true;
  const started = performance.now();
  showAction(title, note);
  try {
    await work();
    if (!byId("workspace").hidden) {
      const remaining = ACTION_HOLD_MS - (performance.now() - started);
      if (remaining > 0) await wait(remaining);
    }
  } finally {
    entering = false;
    hideAction();
    if (!byId("workspace").hidden) scoreOpenJob();
  }
}

function clearOf(hex: string): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) return "transparent";
  const value = parseInt(match[1], 16);
  return `rgba(${value >> 16}, ${(value >> 8) & 255}, ${value & 255}, 0)`;
}

function startGateField(): void {
  const canvas = byId<HTMLCanvasElement>("gate-field");
  const context = canvas.getContext("2d");
  if (!context) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const motes = Array.from({ length: 16 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: 0.14 + Math.random() * 0.2,
    vx: (Math.random() - 0.5) * 0.05,
    vy: (Math.random() - 0.5) * 0.04,
    phase: Math.random() * Math.PI * 2,
    warm: Math.random() > 0.62,
  }));

  const draw = (now: number, dt: number) => {
    if (byId("gate").hidden) return;
    const rect = canvas.getBoundingClientRect();
    const width = Math.round(rect.width);
    const height = Math.round(rect.height);
    if (width < 2 || height < 2) return;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const styles = getComputedStyle(document.documentElement);
    const bg = styles.getPropertyValue("--bg").trim();
    const glow = styles.getPropertyValue("--glow").trim();
    const warm = styles.getPropertyValue("--glow-warm").trim();
    context.clearRect(0, 0, width, height);
    context.fillStyle = bg;
    context.fillRect(0, 0, width, height);
    const seconds = now / 1000;
    for (const mote of motes) {
      if (!reduce) {
        mote.x += mote.vx * dt;
        mote.y += mote.vy * dt;
        if (mote.x < -0.25 || mote.x > 1.25) mote.vx *= -1;
        if (mote.y < -0.25 || mote.y > 1.25) mote.vy *= -1;
      }
      const sway = reduce ? 0 : 0.035;
      const x = (mote.x + Math.sin(seconds * 0.35 + mote.phase) * sway) * width;
      const y = (mote.y + Math.cos(seconds * 0.28 + mote.phase) * sway) * height;
      const radius = mote.r * Math.min(width, height);
      const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
      const color = mote.warm ? warm : glow;
      gradient.addColorStop(0, color);
      gradient.addColorStop(1, clearOf(color));
      context.globalAlpha = mote.warm ? 0.5 : 0.6;
      context.fillStyle = gradient;
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  };

  let last = performance.now();
  const loop = (now: number) => {
    window.requestAnimationFrame(loop);
    if (document.hidden || byId("gate").hidden) {
      last = now;
      return;
    }
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (reduce) return;
    draw(now, dt);
  };
  draw(performance.now(), 0);
  if (!reduce) window.requestAnimationFrame(loop);
}

function accountCredentials(): { email: string; password: string } | null {
  const email = byId<HTMLInputElement>("account-email").value.trim();
  const password = byId<HTMLInputElement>("account-password").value;
  if (!email || !password) {
    toast("Enter an email and password");
    return null;
  }
  if (password.length < 6) {
    toast("Use at least 6 characters in the password");
    return null;
  }
  return { email, password };
}

function currentPageUrl(): string {
  const url = new URL(window.location.href);
  url.hash = "";
  url.search = "";
  return url.toString();
}
