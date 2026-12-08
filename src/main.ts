import { analyze, catalogLabels } from "./ats";
import { exampleJob, exampleProfile } from "./example";
import { coverLetter, resumeText, tailoredHeadline } from "./resume";
import { exportData, importData, loadApplications, loadProfile, saveApplications, saveProfile } from "./storage";
import "./style.css";
import { STATUSES, type Analysis, type Application, type Profile, type Status } from "./types";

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

let skills: string[] = [];
let applications = loadApplications();
let lastAnalysis: Analysis | null = null;
let toastTimer = 0;

const skillInput = byId<HTMLInputElement>("skill-input");

fillProfile(loadProfile());
fillSkillList();
renderApplications();
wireEvents();

function wireEvents(): void {
  byId<HTMLFormElement>("profile-form").addEventListener("submit", (event) => event.preventDefault());
  byId<HTMLFormElement>("job-form").addEventListener("submit", (event) => event.preventDefault());
  byId<HTMLFormElement>("profile-form").addEventListener("input", (event) => {
    if ((event.target as HTMLElement).id === "skill-input") return;
    saveProfile(readProfile());
  });
  skillInput.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    commitSkillInput(true);
  });
  skillInput.addEventListener("input", () => {
    if (skillInput.value.includes(",")) commitSkillInput(false);
  });
  byId("use-example-profile").addEventListener("click", () => {
    const current = readProfile();
    const dirty = FIELD_IDS.some((id) => current[id].trim()) || skills.length > 0;
    if (dirty && !confirm("Замінити поточний профіль шаблоном?")) return;
    fillProfile(exampleProfile);
    saveProfile(readProfile());
  });
  byId("use-example-job").addEventListener("click", () => {
    byId<HTMLTextAreaElement>("jd").value = exampleJob;
  });
  byId("analyze").addEventListener("click", runAnalysis);
  byId("copy-headline").addEventListener("click", () => copyText(currentHeadline()));
  byId("copy-resume").addEventListener("click", () => copyText(currentResume()));
  byId("copy-letter").addEventListener("click", () => copyText(currentLetter()));
  byId("save-app").addEventListener("click", saveApplication);
  byId("export-data").addEventListener("click", downloadBackup);
  byId("import-data").addEventListener("click", () => byId<HTMLInputElement>("import-file").click());
  byId<HTMLInputElement>("import-file").addEventListener("change", importBackup);
  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      runAnalysis();
    }
  });
}

function runAnalysis(): void {
  commitSkillInput(true);
  const analysis = analyze(readProfile(), byId<HTMLTextAreaElement>("jd").value);
  lastAnalysis = analysis;
  renderAnalysis(analysis);
}

function renderAnalysis(analysis: Analysis): void {
  const result = byId("result");
  const body = byId("result-body");
  result.hidden = false;
  body.replaceChildren();

  const scoreLine = document.createElement("div");
  scoreLine.className = "score-line";
  const score = document.createElement("div");
  score.className = `score-num ${scoreClass(analysis.score)}`;
  score.textContent = analysis.score === null ? "—" : `${analysis.score}%`;
  const caption = document.createElement("p");
  caption.className = "score-caption";
  caption.textContent =
    analysis.score === null
      ? "Не знайшов конкретних інструментів у описі. Встав повний текст вакансії."
      : "Збіг з обов'язковими вимогами. Рахується варіант «A or B», якщо в профілі є хоча б один.";
  scoreLine.append(score, caption);
  body.append(scoreLine);

  if (analysis.yearsMention) {
    const years = document.createElement("p");
    years.className = "note";
    years.textContent = `В описі зазначено досвід: ${analysis.yearsMention}. Роки тут не звіряються.`;
    body.append(years);
  }

  body.append(tagBlock("Є в профілі", analysis.required.filter((group) => group.matched).map((group) => group.matchedLabel ?? group.label), "tag"));
  body.append(tagBlock("Немає в профілі", analysis.missing.map((group) => group.label), "tag miss"));
  body.append(
    tagBlock(
      "Бажані",
      analysis.preferred.map((skill) => (skill.matched ? skill.label : `${skill.label} — немає`)),
      "tag soft",
    ),
  );

  const headline = document.createElement("p");
  headline.className = "note";
  headline.textContent = tailoredHeadline(readProfile(), analysis);
  body.append(headline);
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
    empty.textContent = "Немає";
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

function saveApplication(): void {
  commitSkillInput(true);
  const company = value("company").trim();
  const role = value("role").trim();
  if (!company && !role) {
    toast("Вкажи компанію або назву ролі");
    return;
  }
  const profile = readProfile();
  const analysis = lastAnalysis ?? analyze(profile, byId<HTMLTextAreaElement>("jd").value);
  const application: Application = {
    id: createId(),
    company,
    role,
    url: value("url").trim(),
    status: byId<HTMLSelectElement>("status").value as Status,
    createdAt: new Date().toISOString(),
    score: analysis.score,
    notes: value("notes").trim(),
    headline: tailoredHeadline(profile, analysis),
  };
  applications = [application, ...applications];
  saveApplications(applications);
  renderApplications();
  toast("Заявку додано");
}

function renderApplications(): void {
  const body = byId<HTMLTableSectionElement>("app-body");
  const empty = applications.length === 0;
  byId("app-empty").hidden = !empty;
  const wrap = body.closest(".table-wrap");
  if (wrap instanceof HTMLElement) wrap.hidden = empty;
  body.replaceChildren();
  for (const application of applications) body.append(applicationRow(application));
}

function applicationRow(application: Application): HTMLTableRowElement {
  const row = document.createElement("tr");
  row.append(cell(new Date(application.createdAt).toLocaleDateString("uk-UA")));
  row.append(companyCell(application));
  row.append(cell(application.role || "—"));
  row.append(cell(application.score === null ? "—" : `${application.score}%`));

  const statusCell = document.createElement("td");
  const select = document.createElement("select");
  for (const status of STATUSES) {
    const option = document.createElement("option");
    option.value = status.id;
    option.textContent = status.label;
    option.selected = status.id === application.status;
    select.append(option);
  }
  select.addEventListener("change", () => {
    updateApplication(application.id, { status: select.value as Status });
  });
  statusCell.append(select);
  row.append(statusCell);

  const notesCell = document.createElement("td");
  const notes = document.createElement("input");
  notes.value = application.notes;
  notes.addEventListener("change", () => updateApplication(application.id, { notes: notes.value }));
  notesCell.append(notes);
  row.append(notesCell);

  const actionCell = document.createElement("td");
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "danger";
  remove.textContent = "Прибрати";
  remove.addEventListener("click", () => {
    applications = applications.filter((item) => item.id !== application.id);
    saveApplications(applications);
    renderApplications();
  });
  actionCell.append(remove);
  row.append(actionCell);
  return row;
}

function companyCell(application: Application): HTMLTableCellElement {
  const cellElement = document.createElement("td");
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
  saveApplications(applications);
}

function downloadBackup(): void {
  commitSkillInput(true);
  const payload = JSON.stringify(exportData(readProfile(), applications), null, 2);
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
    toast("Файл не є JSON");
    return;
  }
  const backup = importData(parsed);
  if (!backup) {
    toast("Цей JSON не підходить");
    return;
  }
  if (!confirm("Замінити профіль і список заявок даними з файлу?")) return;
  fillProfile(backup.profile);
  saveProfile(readProfile());
  applications = backup.applications;
  saveApplications(applications);
  renderApplications();
  toast("Дані імпортовано");
}

function fillProfile(profile: Profile): void {
  for (const id of FIELD_IDS) byId<HTMLInputElement | HTMLTextAreaElement>(id).value = profile[id];
  skills = [...profile.skills];
  renderSkills();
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
      saveProfile(readProfile());
    });
    box.append(chip);
  }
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
  saveProfile(readProfile());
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
  return tailoredHeadline(readProfile(), lastAnalysis);
}

function currentResume(): string {
  if (!lastAnalysis) return "";
  return resumeText(readProfile(), lastAnalysis);
}

function currentLetter(): string {
  if (!lastAnalysis) return "";
  return coverLetter(readProfile(), lastAnalysis, value("company"), value("role"));
}

async function copyText(text: string): Promise<void> {
  if (!text) {
    toast("Спочатку розбери вакансію");
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    toast("Скопійовано");
  } catch {
    toast("Не вдалося скопіювати");
  }
}

function scoreClass(score: number | null): string {
  if (score === null) return "";
  if (score >= 75) return "good";
  if (score < 50) return "low";
  return "";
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
