import { analyze, catalogLabels } from "./ats";
import { bookmarkletHref, captureFromHash, fieldsFromCapture } from "./capture";
import { exampleJob, exampleProfile } from "./example";
import { textFromPdf } from "./pdf-text";
import { coverLetter, resumeText, tailoredHeadline } from "./resume";
import { allResumes, clearResumes, decodeBytes, deleteResume, encodeBytes, getResume, putResume } from "./resume-files";
import { resumeFileName, resumePdf } from "./resume-pdf";
import { profileFromResumeText, profileHasContent } from "./resume-profile";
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
let saving = false;

const skillInput = byId<HTMLInputElement>("skill-input");

fillProfile(loadProfile());
fillSkillList();
renderApplications();
wireEvents();
installBookmark();
applyIncomingJob();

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
    if (!confirmReplace("Replace the current profile with the template?")) return;
    fillProfile(exampleProfile);
    saveProfile(readProfile());
  });
  byId("load-pdf").addEventListener("click", () => byId<HTMLInputElement>("pdf-file").click());
  byId<HTMLInputElement>("pdf-file").addEventListener("change", () => {
    const input = byId<HTMLInputElement>("pdf-file");
    const file = input.files?.[0];
    input.value = "";
    if (file) void loadProfileFromPdf(file);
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

function installBookmark(): void {
  const link = byId<HTMLAnchorElement>("send-bookmark");
  link.href = bookmarkletHref(location.href);
  link.addEventListener("click", (event) => {
    event.preventDefault();
    toast("Drag this link to the bookmarks bar, then open a job page and click it");
  });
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
  if (fields.text) byId<HTMLTextAreaElement>("jd").value = fields.text;
  if (fields.text) runAnalysis();
  toast("Job loaded from the page");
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
  score.className = "score-num";
  if (analysis.score !== null) score.style.color = scoreColor(analysis.score);
  score.textContent = analysis.score === null ? "—" : `${analysis.score}%`;
  const caption = document.createElement("p");
  caption.className = "score-caption";
  caption.textContent =
    analysis.score === null
      ? "No specific tools found in the description. Paste the full job text."
      : "Match against required skills. A line like “A or B” counts if the profile has at least one.";
  scoreLine.append(score, caption);
  body.append(scoreLine);

  if (analysis.yearsMention) {
    const years = document.createElement("p");
    years.className = "note";
    years.textContent = `The description mentions ${analysis.yearsMention} of experience. Years are not compared here.`;
    body.append(years);
  }

  body.append(tagBlock("In profile", analysis.required.filter((group) => group.matched).map((group) => group.matchedLabel ?? group.label), "tag"));
  body.append(tagBlock("Missing from profile", analysis.missing.map((group) => group.label), "tag miss"));
  body.append(
    tagBlock(
      "Preferred",
      analysis.preferred.map((skill) => (skill.matched ? skill.label : `${skill.label} — missing`)),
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
  if (saving) return;
  saving = true;
  try {
    commitSkillInput(true);
    const company = value("company").trim();
    const role = value("role").trim();
    if (!company && !role) {
      toast("Enter a company or role title");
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
      resumeName: "",
    };
    if (profileHasContent(profile)) {
      try {
        const bytes = await resumePdf(profile);
        application.resumeName = resumeFileName(profile, company, role);
        await putResume(application.id, application.resumeName, bytes);
      } catch {
        application.resumeName = "";
        toast("Application added, but the resume PDF could not be stored");
      }
    }
    applications = [application, ...applications];
    saveApplications(applications);
    renderApplications();
    if (!application.resumeName && profileHasContent(profile)) return;
    toast(application.resumeName ? "Application added. Resume PDF saved." : "Application added. Fill in the profile to save a resume PDF.");
  } finally {
    saving = false;
  }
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
  row.append(cell(new Date(application.createdAt).toLocaleDateString("en-US")));
  row.append(companyCell(application));
  row.append(cell(application.role || "—"));
  row.append(scoreCell(application.score));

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

  row.append(resumeCell(application));

  const actionCell = document.createElement("td");
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "danger";
  remove.textContent = "Remove";
  remove.addEventListener("click", () => {
    void deleteResume(application.id);
    applications = applications.filter((item) => item.id !== application.id);
    saveApplications(applications);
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
  if (!blob) {
    toast("This resume PDF is no longer in the browser");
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
  saveProfile(readProfile());
  applications = backup.applications.map((application) =>
    resumesStored && application.resumeName && !kept.has(application.id) ? { ...application, resumeName: "" } : application,
  );
  saveApplications(applications);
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
  saveProfile(readProfile());
  toast("Profile loaded from PDF");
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
  const item = cell(score === null ? "—" : `${score}%`);
  if (score !== null) item.style.color = scoreColor(score);
  return item;
}

function scoreColor(score: number): string {
  const hue = Math.round((Math.min(100, Math.max(0, score)) / 100) * 120);
  return `hsl(${hue} 68% 34%)`;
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
