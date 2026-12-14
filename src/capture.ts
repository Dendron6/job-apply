export type JobCapture = {
  role?: string;
  company?: string;
  title?: string;
  url?: string;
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
      text: stringField(value.text),
    };
  } catch {
    return null;
  }
}

export function fieldsFromCapture(capture: JobCapture): { company: string; role: string; url: string; text: string } {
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
    text: capture.text ?? "",
  };
}

type JobEl = {
  innerText?: string;
  innerHTML?: string;
  content?: string;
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
      if (label === "see more" || label === "show more" || label === "...more" || label === "…more" || label.includes("see more")) button.click?.();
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
    if (!chosen || !chosenText) return { role: "", company: "", title: "", url: id ? `https://www.linkedin.com/jobs/view/${id}/` : href.split("#")[0], text: "" };

    let column: JobEl = chosen;
    let current: JobEl | null | undefined = chosen;
    for (let depth = 0; depth < 5 && current.parentElement && current.parentElement !== doc.body; depth += 1) {
      current = current.parentElement;
      if (inList(current) || looksLikeJobList(textOf(current))) break;
      column = current;
    }
    const titleNode = column.querySelector?.(".job-details-jobs-unified-top-card__job-title, .jobs-unified-top-card__job-title, .job-details-jobs-unified-top-card__job-title-link");
    let role = titleNode ? firstLine(textOf(titleNode)) : "";
    if (!role) {
      for (const heading of nodesOf(column, "h1, h2")) {
        if (inside(heading, chosen)) continue;
        const value = firstLine(textOf(heading));
        if (!value || sectionLabel(value)) continue;
        role = value;
        break;
      }
    }
    const companyNode = column.querySelector?.(".job-details-jobs-unified-top-card__company-name, .jobs-unified-top-card__company-name, a[href*='/company/']");
    let company = companyNode ? firstLine(textOf(companyNode)) : "";
    if (company.toLowerCase() === "linkedin") company = "";
    const pageTitle = doc.title ?? "";
    return {
      role,
      company,
      title: role && company ? "" : usefulPageTitle(pageTitle),
      url: id ? `https://www.linkedin.com/jobs/view/${id}/` : href.split("#")[0],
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
  return {
    role: textOf(doc.querySelector("h1")),
    company: site?.content || site?.getAttribute?.("content") || "",
    title: doc.title ?? "",
    url: href,
    text: text.slice(0, 40000),
  };
}

export function bookmarkletHref(pageUrl: string): string {
  const target = JSON.stringify(pageUrl.split("#")[0]);
  const code = `(()=>{const collect=${collectJob.toString()};const payload=collect(document,location.href);if(!payload.text){alert("Open one job on the right, then try again.");return;}const dest=${target}+"#"+encodeURIComponent(JSON.stringify(payload));if(!window.open(dest,"_blank"))location.href=dest;})();`;
  return `javascript:${code}`;
}

function stringField(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function usefulName(value: string): string {
  const name = value.trim();
  if (!name || SITE_NAMES.has(name.toLowerCase())) return "";
  return name;
}
