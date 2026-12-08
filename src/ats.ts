import type { Analysis, PreferredSkill, Profile, SkillGroup } from "./types";

const LABEL_OVERRIDES: Record<string, string> = {
  "accessibility testing": "accessibility testing",
  "api testing": "API testing",
  "azure devops": "Azure DevOps",
  "chrome devtools": "Chrome DevTools",
  "ci/cd": "CI/CD",
  circleci: "CircleCI",
  "contract testing": "contract testing",
  "css selectors": "CSS selectors",
  "end-to-end": "end-to-end",
  "github actions": "GitHub Actions",
  "gitlab ci": "GitLab CI",
  "integration testing": "integration testing",
  "manual testing": "manual testing",
  "mobile testing": "mobile testing",
  "page object": "page object",
  "performance testing": "performance testing",
  "regression testing": "regression testing",
  "rest assured": "REST Assured",
  "robot framework": "Robot Framework",
  "sauce labs": "Sauce Labs",
  "security testing": "security testing",
  "selenium grid": "Selenium Grid",
  "smoke testing": "smoke testing",
  "sql server": "SQL Server",
  "test planning": "test planning",
  allure: "Allure",
  appium: "Appium",
  aws: "AWS",
  axe: "axe",
  azure: "Azure",
  bash: "Bash",
  bdd: "BDD",
  bitbucket: "Bitbucket",
  browserstack: "BrowserStack",
  "c#": "C#",
  css: "CSS",
  cucumber: "Cucumber",
  cypress: "Cypress",
  datadog: "Datadog",
  docker: "Docker",
  e2e: "E2E",
  figma: "Figma",
  gatling: "Gatling",
  gcp: "GCP",
  gherkin: "Gherkin",
  git: "Git",
  github: "GitHub",
  gitlab: "GitLab",
  grafana: "Grafana",
  graphql: "GraphQL",
  html: "HTML",
  java: "Java",
  javascript: "JavaScript",
  jenkins: "Jenkins",
  jest: "Jest",
  jira: "Jira",
  jmeter: "JMeter",
  json: "JSON",
  junit: "JUnit",
  jwt: "JWT",
  k6: "k6",
  kafka: "Kafka",
  kubernetes: "Kubernetes",
  lambdatest: "LambdaTest",
  linux: "Linux",
  mocha: "Mocha",
  mongodb: "MongoDB",
  mysql: "MySQL",
  "next.js": "Next.js",
  "node.js": "Node.js",
  nunit: "NUnit",
  oauth: "OAuth",
  openapi: "OpenAPI",
  owasp: "OWASP",
  pact: "Pact",
  playwright: "Playwright",
  "playwright test": "Playwright Test",
  postman: "Postman",
  postgresql: "PostgreSQL",
  puppeteer: "Puppeteer",
  pytest: "Pytest",
  python: "Python",
  rabbitmq: "RabbitMQ",
  react: "React",
  reportportal: "ReportPortal",
  rest: "REST",
  selenium: "Selenium",
  soap: "SOAP",
  specflow: "SpecFlow",
  sql: "SQL",
  supertest: "Supertest",
  swagger: "Swagger",
  tdd: "TDD",
  teamcity: "TeamCity",
  testng: "TestNG",
  testrail: "TestRail",
  typescript: "TypeScript",
  vitest: "Vitest",
  wcag: "WCAG",
  webdriverio: "WebdriverIO",
  websocket: "WebSocket",
  xml: "XML",
  xpath: "XPath",
  xray: "Xray",
  xunit: "xUnit",
  yaml: "YAML",
  zephyr: "Zephyr",
};

const CATALOG = Object.keys(LABEL_OVERRIDES);
const SKILL_STOP = new Set(["and", "or", "the", "with", "for", "to"]);

const PREFERRED_HEADER =
  /^(nice[\s-]?to[\s-]?have|preferred qualifications|preferred|bonus points|bonus|pluses|good to have|бажано|буде плюсом|перевагою)$/i;

const REQUIRED_HEADER =
  /^(requirements|required skills|required|must[\s-]?have|qualifications|what you(?:'|’)ll (?:bring|do|need)|responsibilities|обов[’']?язков\w*(?:\s+вимоги)?|вимоги|потрібно)$/i;

type Hit = { id: string; start: number; end: number };
type Mode = "required" | "preferred";

export function catalogLabels(): string[] {
  return Object.values(LABEL_OVERRIDES).sort((a, b) => a.localeCompare(b, "en"));
}

export function catalogMentions(text: string): string[] {
  return extractIds(text, CATALOG).map((id) => LABEL_OVERRIDES[id] ?? id);
}

export function analyze(profile: Profile, jd: string): Analysis {
  const custom = customLabels(profile);
  const catalog = buildCatalog(profile);
  const possessed = new Set(extractIds(profileBlob(profile), catalog));
  const sections = splitSections(jd);
  const required = groupsFromText(sections.requiredText, catalog).map((group) =>
    toSkillGroup(group.skillIds, possessed, custom),
  );
  const requiredIds = new Set(required.flatMap((group) => group.skillIds));
  const preferred: PreferredSkill[] = extractIds(sections.preferredText, catalog)
    .filter((id) => !requiredIds.has(id))
    .map((id) => ({
      id,
      label: labelFor(id, custom),
      matched: possessed.has(id),
    }));
  const matchedCount = required.filter((group) => group.matched).length;

  return {
    score: required.length ? Math.round((matchedCount / required.length) * 100) : null,
    required,
    missing: required.filter((group) => !group.matched),
    preferred,
    yearsMention: yearsMention(jd),
  };
}

function customLabels(profile: Profile): Map<string, string> {
  const labels = new Map<string, string>();
  for (const skill of profile.skills) {
    const trimmed = skill.trim();
    const id = trimmed.toLowerCase();
    if (trimmed.length < 2 || SKILL_STOP.has(id)) continue;
    labels.set(id, trimmed);
  }
  return labels;
}

function buildCatalog(profile: Profile): string[] {
  return unique([...CATALOG, ...customLabels(profile).keys()]);
}

function profileBlob(profile: Profile): string {
  return [
    profile.targetTitle,
    profile.summary,
    profile.skills.join("\n"),
    profile.experience,
    profile.projects,
    profile.education,
  ].join("\n");
}

function labelFor(id: string, custom: Map<string, string>): string {
  return LABEL_OVERRIDES[id] ?? custom.get(id) ?? id;
}

function toSkillGroup(skillIds: string[], possessed: Set<string>, custom: Map<string, string>): SkillGroup {
  const matchedId = skillIds.find((id) => possessed.has(id)) ?? null;
  return {
    skillIds,
    matched: matchedId !== null,
    matchedLabel: matchedId ? labelFor(matchedId, custom) : null,
    label: skillIds.map((id) => labelFor(id, custom)).join(" or "),
  };
}

function splitSections(jd: string): { requiredText: string; preferredText: string } {
  const required: string[] = [];
  const preferred: string[] = [];
  let mode: Mode = "required";

  for (const raw of jd.split(/\r?\n/)) {
    const header = headerMode(raw);
    if (header) {
      mode = header;
      continue;
    }
    if (mode === "preferred") preferred.push(raw);
    else required.push(raw);
  }

  return { requiredText: required.join("\n"), preferredText: preferred.join("\n") };
}

function headerMode(line: string): Mode | null {
  const bare = line
    .trim()
    .replace(/^[-*•]\s*/, "")
    .replace(/[:：]\s*$/, "")
    .trim();
  if (!bare || bare.length > 48) return null;
  if (PREFERRED_HEADER.test(bare)) return "preferred";
  if (REQUIRED_HEADER.test(bare)) return "required";
  return null;
}

function groupsFromText(text: string, catalog: string[]): { skillIds: string[] }[] {
  const groups: { skillIds: string[] }[] = [];

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    for (const clause of line.split(/\band\b/i)) {
      const hits = extractHits(clause, catalog);
      const ids = unique(hits.map((hit) => hit.id));
      if (ids.length === 0) continue;
      if (isOrClause(clause, hits)) groups.push({ skillIds: ids });
      else for (const id of ids) groups.push({ skillIds: [id] });
    }
  }

  return mergeGroups(groups);
}

function isOrClause(clause: string, hits: Hit[]): boolean {
  if (hits.length < 2) return false;
  if (/\bor\b/i.test(clause)) return true;
  const lower = clause.toLowerCase();
  let slashIndex = lower.indexOf("/");
  while (slashIndex !== -1) {
    const insideSkill = hits.some((hit) => slashIndex >= hit.start && slashIndex < hit.end);
    if (!insideSkill) return true;
    slashIndex = lower.indexOf("/", slashIndex + 1);
  }
  return false;
}

function mergeGroups(groups: { skillIds: string[] }[]): { skillIds: string[] }[] {
  const coveredByOr = new Set<string>();
  for (const group of groups) {
    if (group.skillIds.length > 1) {
      for (const id of group.skillIds) coveredByOr.add(id);
    }
  }

  const seen = new Set<string>();
  const merged: { skillIds: string[] }[] = [];
  for (const group of groups) {
    if (group.skillIds.length === 1 && coveredByOr.has(group.skillIds[0])) continue;
    const key = [...group.skillIds].sort().join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push({ skillIds: group.skillIds });
  }
  return merged;
}

function extractIds(text: string, catalog: string[]): string[] {
  return unique(extractHits(text, catalog).map((hit) => hit.id));
}

function extractHits(text: string, catalog: string[]): Hit[] {
  const lower = text.toLowerCase();
  const sorted = [...catalog].sort((a, b) => b.length - a.length || a.localeCompare(b));
  const taken: { start: number; end: number }[] = [];
  const hits: Hit[] = [];

  for (const id of sorted) {
    if (SKILL_STOP.has(id)) continue;
    const re = termRegex(id);
    for (const match of lower.matchAll(re)) {
      const token = match[1];
      if (!token || match.index === undefined) continue;
      const start = match.index + match[0].length - token.length;
      const end = start + token.length;
      const overlaps = taken.some((span) => start < span.end && end > span.start);
      if (overlaps) continue;
      taken.push({ start, end });
      hits.push({ id, start, end });
    }
  }

  hits.sort((a, b) => a.start - b.start);
  return hits;
}

function termRegex(term: string): RegExp {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^a-z0-9])(${escaped})(?=$|[^a-z0-9])`, "gi");
}

function yearsMention(jd: string): string | null {
  const match = jd.match(/\b\d+\+?\s*(?:years?|роки|років|рік)\b/i);
  return match ? match[0] : null;
}

function unique(items: Iterable<string>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    if (seen.has(item)) continue;
    seen.add(item);
    result.push(item);
  }
  return result;
}
