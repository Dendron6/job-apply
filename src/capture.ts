export type JobCapture = {
  role?: string;
  company?: string;
  title?: string;
  url?: string;
  salary?: string;
  text?: string;
};

const SITE_NAMES = new Set(["linkedin", "indeed", "glassdoor", "ziprecruiter", "monster", "dice"]);

export function captureFromHash(hash: string): JobCapture | null {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!raw) return null;
  try {
    const value = JSON.parse(decodeURIComponent(raw)) as JobCapture;
    if (!value || typeof value !== "object") return null;
    if (typeof value.text !== "string" && typeof value.url !== "string") return null;
    return {
      role: stringField(value.role),
      company: stringField(value.company),
      title: stringField(value.title),
      url: stringField(value.url),
      salary: stringField(value.salary),
      text: stringField(value.text),
    };
  } catch {
    return null;
  }
}

export function fieldsFromCapture(capture: JobCapture): { company: string; role: string; url: string; salary: string; text: string } {
  const title = capture.title ?? "";
  const heading = capture.role ?? "";
  const parts = title.split("|").map((part) => part.trim()).filter(Boolean);
  let role = "";
  let company = usefulName(capture.company ?? "");

  const at = parts[0]?.match(/^(.*?)\s+at\s+(.+)$/i);
  if (at?.[1] && at[2]) {
    role = at[1].trim();
    company = company || usefulName(at[2]);
  } else if (parts.length >= 2 && usefulName(parts[1])) {
    role = parts[0] ?? "";
    company = company || usefulName(parts[1]);
  } else if (parts[0] && usefulName(parts[0])) {
    role = parts[0];
  }

  if (heading && (!role || role.toLowerCase().startsWith(heading.toLowerCase()))) role = heading;
  if (!role) role = heading;

  return {
    company,
    role,
    url: capture.url ?? "",
    salary: (capture.salary ?? "").trim() || findSalary(capture.text ?? ""),
    text: capture.text ?? "",
  };
}

export function findSalary(text: string): string {
  try {
  const compact = text.replace(/\s+/g, " ").trim().slice(0, 20000);
  if (!compact) return "";
  const cur = String.raw`\b(?:USD|CAD|AUD|GBP|EUR)\b|\$|£|€`;
  const num = String.raw`\d{1,3}(?:[, ]\d{3})+(?:\.\d{1,2})?|\d{1,7}(?:\.\d{1,2})?`;
  const unit = String.raw`(?:\s*[kK])?(?:\s*\/\s*(?:yr|year|hr|hour|mo|month))?`;
  const side = String.raw`(?:(?:${cur})\s*)?(?:${num})${unit}(?:\s*(?:${cur}))?`;
  const match = compact.match(new RegExp(String.raw`(${side})\s*(?:-|–|—|\bto\b)\s*(${side})(?:\s*(?:a|per)\s+(?:year|hour|month))?`, "i"));
  if (!match?.[1] || !match[2]) return "";
  const hasCurrency = new RegExp(cur, "i").test(match[0]);
  const hasUnit = /[kK]|\/\s*(?:yr|year|hr|hour|mo|month)|(?:a|per)\s+(?:year|hour|month)/i.test(match[0]);
  const hasSize = /,\d{3}|\d{4,}/.test(`${match[1]} ${match[2]}`);
  if (!hasCurrency || (!hasUnit && !hasSize)) return "";
  const period = match[0].match(/\s(?:a|per)\s+(?:year|hour|month)\s*$/i)?.[0] ?? "";
  return `${match[1].trim()} – ${match[2].trim()}${period}`.replace(/\s+/g, " ").trim();
  } catch {
    return "";
  }
}

export function salaryFromPosting(raw: string): string {
  const money = (value: number): string => Math.round(value).toLocaleString("en-US");
  const range = (salary: unknown): string => {
    if (!salary || typeof salary !== "object") return "";
    const record = salary as { currency?: string; value?: { minValue?: number; maxValue?: number; unitText?: string } };
    const value = record.value;
    if (!value || typeof value.minValue !== "number" || typeof value.maxValue !== "number") return "";
    const mark = record.currency === "GBP" ? "£" : record.currency === "EUR" ? "€" : record.currency === "USD" || !record.currency ? "$" : `${record.currency} `;
    const unit = value.unitText?.toUpperCase() === "HOUR" ? "/hr" : value.unitText?.toUpperCase() === "MONTH" ? "/mo" : "/yr";
    return `${mark}${money(value.minValue)} – ${mark}${money(value.maxValue)}${unit}`;
  };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return "";
  }
  const stack = [parsed];
  while (stack.length) {
    const node = stack.pop();
    if (!node || typeof node !== "object") continue;
    if (Array.isArray(node)) {
      for (let index = 0; index < node.length; index += 1) stack.push(node[index]);
      continue;
    }
    const record = node as { "@type"?: string | string[]; "@graph"?: unknown; baseSalary?: unknown };
    const kind = record["@type"];
    const types = Array.isArray(kind) ? kind : [kind];
    if (types.includes("JobPosting")) {
      const salary = range(record.baseSalary);
      if (salary) return salary;
    }
    if (record["@graph"]) stack.push(record["@graph"]);
  }
  return "";
}

type JobEl = {
  innerText?: string;
  innerHTML?: string;
  content?: string;
  textContent?: string;
  parentElement?: JobEl | null;
  closest?: (selector: string) => JobEl | null;
  querySelector?: (selector: string) => JobEl | null;
  querySelectorAll?: (selector: string) => ArrayLike<JobEl>;
  getAttribute?: (name: string) => string | null;
  click?: () => void;
};

type JobDocument = {
  title?: string;
  body?: JobEl | null;
  querySelector: (selector: string) => JobEl | null;
  querySelectorAll: (selector: string) => ArrayLike<JobEl>;
};

export function collectJob(doc: JobDocument, href: string): JobCapture {
  const textOf = (node: JobEl | null | undefined): string => (node?.innerText ? node.innerText.trim() : "");
  const nodesOf = (root: JobDocument | JobEl, selector: string): JobEl[] => {
    const nodes = root.querySelectorAll?.(selector);
    return nodes ? Array.from(nodes) : [];
  };
  const onLinkedIn = (page: string): boolean => {
    try {
      return /(^|\.)linkedin\.com$/i.test(new URL(page).hostname);
    } catch {
      return false;
    }
  };
  const jobId = (page: string): string => {
    try {
      const url = new URL(page);
      const fromQuery = url.searchParams.get("currentJobId") ?? "";
      if (/^\d+$/.test(fromQuery)) return fromQuery;
      return url.pathname.match(/\/jobs\/view\/(\d+)/)?.[1] ?? "";
    } catch {
      return "";
    }
  };
  const inList = (node: JobEl): boolean =>
    !!node.closest?.(".jobs-search-results-list, .jobs-search-results__list, .scaffold-layout__list");
  const looksLikeJobList = (value: string): boolean => {
    const badges = value.match(/easy apply|actively reviewing|early applicant|\bviewed\b|\bposted\b/gi);
    return !!badges && badges.length >= 4;
  };
  const expand = (root: JobEl): void => {
    for (const button of nodesOf(root, "button")) {
      const label = `${textOf(button)} ${button.getAttribute?.("aria-label") ?? ""}`.toLowerCase().replace(/\s+/g, " ").trim();
      if (button.getAttribute?.("type") === "submit") continue;
      if (label === "see more" || label === "show more" || label === "...more" || label === "…more" || label.includes("see more")) {
        try {
          button.click?.();
        } catch {
          /* the description is already on the page */
        }
      }
    }
  };
  const nearJob = (node: JobEl, id: string): boolean => {
    let current: JobEl | null | undefined = node;
    for (let depth = 0; depth < 6 && current; depth += 1) {
      if ((current.innerHTML ?? "").includes(`/jobs/view/${id}`)) return true;
      if (!current.parentElement || current.parentElement === doc.body) break;
      current = current.parentElement;
    }
    return false;
  };
  const inside = (node: JobEl, ancestor: JobEl): boolean => {
    let current: JobEl | null | undefined = node;
    while (current) {
      if (current === ancestor) return true;
      current = current.parentElement;
    }
    return false;
  };
  const firstLine = (value: string): string => value.split("\n").map((line) => line.trim()).filter(Boolean)[0]?.replace(/\s+·.*$/, "").trim() ?? "";
  const sectionLabel = (value: string): boolean => {
    const label = value.trim().toLowerCase();
    return label === "about the job" || label === "about us" || label === "job description" || label === "про вакансію" || label === "про компанію";
  };
  const usefulPageTitle = (pageTitle: string): string => {
    const parts = pageTitle.split("|").map((part) => part.trim()).filter(Boolean);
    const first = parts[0] ?? "";
    if (parts.length < 2 || /^\(\d+\)/.test(first) || /\bjobs\b/i.test(first)) return "";
    return pageTitle;
  };

  if (onLinkedIn(href)) {
    const id = jobId(href);
    const viewPage = /\/jobs\/view\/\d+/.test(href);
    const selectors = ["#job-details", ".jobs-box__html-content", ".jobs-description__content", '[data-testid="expandable-text-box"]'];
    let chosen: JobEl | null = null;
    let chosenText = "";
    let bestScore = -1;
    for (let index = 0; index < selectors.length; index += 1) {
      const selector = selectors[index] ?? "";
      const nodes = nodesOf(doc, selector);
      for (let nodeIndex = 0; nodeIndex < nodes.length; nodeIndex += 1) {
        const node = nodes[nodeIndex];
        if (!node || inList(node)) continue;
        expand(node.closest?.(".jobs-description__content") || node.parentElement || node);
        const value = textOf(node);
        if (value.length <= 200 || looksLikeJobList(value)) continue;
        const tied = viewPage || (!!id && nearJob(node, id));
        const score = (tied ? 1_000_000 : 0) + (selectors.length - index) * 10_000 + Math.min(value.length, 9000) + nodeIndex;
        if (score > bestScore) {
          chosen = node;
          chosenText = value;
          bestScore = score;
        }
      }
    }
    if (!chosen || !chosenText) return { role: "", company: "", title: "", url: id ? `https://www.linkedin.com/jobs/view/${id}/` : href.split("#")[0], salary: "", text: "" };

    const tooWide = (node: JobEl): boolean => {
      const ids = (node.innerHTML ?? "").match(/\/jobs\/view\/\d+/g) ?? [];
      return new Set(ids).size > 2;
    };
    const isNoise = (value: string): boolean => /^(easy apply|save|saved|apply|promoted|see more|show more|share|follow|following|message|просте подання|зберегти|збережено|подати заявку|поділитися|підписатися)$/i.test(value.trim());
    const isMeta = (value: string): boolean => {
      if (/\b(ago|applicants?|reposted|people clicked|clicked apply|тижн|дн[іі]в? тому|кандидат)\b/i.test(value)) return true;
      const head = value.split("·")[0]?.trim().toLowerCase() ?? "";
      return /^(remote|hybrid|on-site|onsite|full-time|part-time|contract|internship|temporary|віддалено|гібрид|офіс)$/.test(head);
    };
    const shortName = (value: string): string => {
      const line = firstLine(value);
      if (!line || line.length < 2 || line.length > 120) return "";
      if ([...line].length < 2) return "";
      const pay = findSalary(line);
      if (sectionLabel(line) || isNoise(line) || isMeta(line) || line.toLowerCase() === "linkedin" || (pay && line.length <= pay.length + 12)) return "";
      return line;
    };
    const dedupeRepeat = (value: string): string => {
      const compact = value.replace(/\s+/g, " ").trim();
      const words = compact.split(" ");
      const mid = words.length / 2;
      if (words.length >= 2 && mid === Math.floor(mid) && words.slice(0, mid).join(" ") === words.slice(mid).join(" ")) {
        return words.slice(0, mid).join(" ");
      }
      const half = Math.floor(compact.length / 2);
      if (half > 1 && compact.slice(0, half) === compact.slice(half)) return compact.slice(0, half);
      return compact;
    };
    const readLabel = (node: JobEl | null | undefined): string => {
      if (!node) return "";
      const flat = dedupeRepeat((node.textContent || "").replace(/\s+/g, " ").trim());
      const painted = textOf(node);
      return shortName(flat.length > firstLine(painted).length ? flat : painted);
    };
    let column: JobEl = chosen;
    let role = "";
    let company = "";
    try {
    let current: JobEl = chosen;
    for (let depth = 0; depth < 8; depth += 1) {
      const parent = current.parentElement;
      if (!parent || parent === doc.body || inList(parent) || tooWide(parent) || looksLikeJobList(textOf(parent))) break;
      column = parent;
      current = parent;
    }
    const titleNode = column.querySelector?.(".job-details-jobs-unified-top-card__job-title, .jobs-unified-top-card__job-title, .job-details-jobs-unified-top-card__job-title-link");
    const companyNode = column.querySelector?.(".job-details-jobs-unified-top-card__company-name, .jobs-unified-top-card__company-name");
    role = readLabel(titleNode);
    company = readLabel(companyNode);
    const anchorText = (node: JobEl): string => dedupeRepeat((node.textContent || "").replace(/\s+/g, " ").trim());
    const titles: string[] = [];
    const companies: string[] = [];
    for (const anchor of nodesOf(column, "a")) {
      if (inside(anchor, chosen)) continue;
      const href = anchor.getAttribute?.("href") || "";
      let path = "";
      try {
        path = new URL(href, "https://www.linkedin.com").pathname.replace(/\/$/, "");
      } catch {
        path = "";
      }
      if (id && path === `/jobs/view/${id}`) {
        const label = shortName(anchorText(anchor));
        if (label) titles.push(label);
      }
      if (!href.includes("/company/")) continue;
      const aria = anchor.getAttribute?.("aria-label") || "";
      if (/logo/i.test(aria)) continue;
      const fromAria = aria.match(/^Company,\s+(.+?)\.?$/i)?.[1] ?? "";
      const label = shortName(fromAria || anchorText(anchor));
      if (label) companies.push(label);
    }
    if (titles.length) role = [...titles].sort((a, b) => a.length - b.length)[0] ?? role;
    if (companies.length) company = [...companies].sort((a, b) => a.length - b.length)[0] ?? company;
    if (!role) {
      for (const heading of nodesOf(column, "h1, h2")) {
        if (inside(heading, chosen)) continue;
        const value = readLabel(heading);
        if (!value) continue;
        role = value;
        break;
      }
    }
    if (!role || !company) {
      const blocks: string[] = [];
      for (const node of nodesOf(column, "h1, h2, h3, p, a, span, div")) {
        if (node === chosen || inside(node, chosen) || inside(chosen, node)) continue;
        const label = readLabel(node);
        if (!label || blocks[blocks.length - 1] === label) continue;
        const nested = nodesOf(node, "h1, h2, h3, p, a, span, div").some((child) => {
          if (child === chosen || inside(child, chosen)) return false;
          const inner = readLabel(child);
          return inner.length > 1 && label.includes(inner) && inner !== label;
        });
        if (nested) continue;
        blocks.push(label);
      }
      role = role || blocks[0] || "";
      company = company || blocks.find((line) => line !== role) || "";
    }
    if (!role || !company) {
      const columnText = textOf(column);
      const sample = chosenText.slice(0, 80).trim();
      let cut = sample ? columnText.indexOf(sample) : -1;
      if (cut < 0) cut = columnText.search(/about the job|про вакансію|job description/i);
      const head = cut > 0 ? columnText.slice(0, cut) : "";
      const meaningful: string[] = [];
      for (const line of head.split("\n")) {
        const value = shortName(line);
        if (!value || value === meaningful[meaningful.length - 1]) continue;
        meaningful.push(value);
      }
      role = role || meaningful[0] || "";
      company = company || meaningful.find((line) => line !== role) || "";
    }
    if (!role || !company) {
      for (const script of nodesOf(doc, 'script[type="application/ld+json"]')) {
        const raw = script.textContent || textOf(script);
        if (!raw.includes("JobPosting")) continue;
        try {
          const data = JSON.parse(raw) as { "@type"?: string | string[]; "@graph"?: unknown[]; title?: string; hiringOrganization?: { name?: string } };
          const nodes = [data, ...(Array.isArray(data["@graph"]) ? data["@graph"] : [])];
          for (const node of nodes) {
            if (!node || typeof node !== "object") continue;
            const posting = node as { "@type"?: string | string[]; title?: string; hiringOrganization?: { name?: string } };
            const kind = posting["@type"];
            const types = Array.isArray(kind) ? kind : [kind];
            if (!types.includes("JobPosting")) continue;
            role = role || shortName(String(posting.title ?? ""));
            company = company || shortName(String(posting.hiringOrganization?.name ?? ""));
          }
        } catch {
          /* the description is still usable without the heading */
        }
      }
    }
    } catch {
      /* the description still opens without the heading */
    }
    const pageTitle = doc.title ?? "";
    return {
      role,
      company,
      title: role && company ? "" : usefulPageTitle(pageTitle),
      url: id ? `https://www.linkedin.com/jobs/view/${id}/` : href.split("#")[0],
      salary: postedSalary(doc, `${textOf(column)}\n${chosenText}`),
      text: chosenText.slice(0, 40000),
    };
  }

  const selectors = [".jobs-description__content", ".jobs-box__html-content", ".description__text", "#job-details", ".job__description", ".posting-page", "main", "article"];
  let text = "";
  for (const selector of selectors) {
    const value = textOf(doc.querySelector(selector));
    if (value.length > 200) {
      text = value;
      break;
    }
  }
  if (!text) text = textOf(doc.body);
  const site = doc.querySelector('meta[property="og:site_name"]');
  const heading = doc.querySelector("h1");
  return {
    role: textOf(heading),
    company: site?.content || site?.getAttribute?.("content") || "",
    title: doc.title ?? "",
    url: href,
    salary: postedSalary(doc, `${textOf(heading?.parentElement)}\n${text}`),
    text: text.slice(0, 40000),
  };
}

function postedSalary(doc: JobDocument, text: string): string {
  try {
    for (const script of Array.from(doc.querySelectorAll('script[type="application/ld+json"]'))) {
      const salary = salaryFromPosting(script.textContent || script.innerText || "");
      if (salary) return salary;
    }
    return findSalary(text);
  } catch {
    return "";
  }
}

function encodeJob(value: string): string {
  let clean = "";
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 55296 && code <= 56319) {
      const next = value.charCodeAt(index + 1);
      if (next >= 56320 && next <= 57343) {
        clean += value[index] + value[index + 1];
        index += 1;
      }
      continue;
    }
    if (code >= 56320 && code <= 57343) continue;
    clean += value[index];
  }
  return encodeURIComponent(clean);
}

function bookmarkletFunction(fn: Function): string {
  const name = fn.name;
  if (!/^[A-Za-z_$][\w$]*$/.test(name)) throw new Error("Bookmarklet helper lost its name");
  return `const ${name}=${fn.toString()};`;
}

export function bookmarkletHref(pageUrl: string): string {
  const target = JSON.stringify(pageUrl.split("#")[0]);
  // The production build shortens function names. Each helper is stored under
  // that shortened name, because the other helpers call it by that name.
  const helpers = [findSalary, salaryFromPosting, postedSalary, collectJob, encodeJob].map(bookmarkletFunction).join("");
  const code = `(()=>{const api=(()=>{${helpers}return{findSalary:${findSalary.name},salaryFromPosting:${salaryFromPosting.name},postedSalary:${postedSalary.name},collect:${collectJob.name},encodeJob:${encodeJob.name}};})();const findSalary=api.findSalary;const salaryFromPosting=api.salaryFromPosting;const postedSalary=api.postedSalary;const collect=api.collect;const encodeJob=api.encodeJob;let bar;try{bar=document.createElement("div");bar.style.cssText="position:fixed;z-index:2147483647;top:0;left:0;right:0;padding:12px 16px;background:#111;color:#fff;font:16px sans-serif";bar.textContent="Opening Easy Apply…";(document.body||document.documentElement).appendChild(bar);const payload=collect(document,location.href);if(!payload.text){bar.textContent="Open one job on the right, then try again.";return;}const dest=${target}+"#"+encodeJob(JSON.stringify(payload));const link=document.createElement("a");link.href=dest;link.target="_blank";link.rel="noopener";link.textContent="Open this job in Easy Apply";link.style.cssText="color:#fff;font-weight:700";bar.textContent="If no new tab opened, ";bar.appendChild(link);window.open(dest,"_blank");}catch(error){const message="Easy Apply could not read this page. "+(error&&error.message?error.message:error);if(bar)bar.textContent=message;else alert(message);}})();`;
  return `javascript:${encodeURIComponent(code)}`;
}

function stringField(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function usefulName(value: string): string {
  const name = value.trim();
  if (!name || SITE_NAMES.has(name.toLowerCase())) return "";
  return name;
}
