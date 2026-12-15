import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { bookmarkletHref, captureFromHash, collectJob, fieldsFromCapture, findSalary, salaryFromPosting } from "./capture";

type Fake = {
  id?: string;
  tag?: string;
  classes?: string[];
  testId?: string;
  href?: string;
  property?: string;
  content?: string;
  text?: string;
  painted?: string;
  html?: string;
  type?: string;
  label?: string;
  parent?: Fake | null;
  children?: Fake[];
  onClick?: (node: Fake) => void;
};

function mount(node: Fake, parent: Fake | null = null): void {
  node.parent = parent;
  node.children ??= [];
  for (const child of node.children) mount(child, node);
}

function innerText(node: Fake): string {
  if (node.painted != null) return node.painted;
  return [node.text ?? "", ...(node.children ?? []).map(innerText)].filter(Boolean).join("\n").trim();
}

function flatText(node: Fake): string {
  return `${node.text ?? ""}${(node.children ?? []).map(flatText).join("")}`;
}

function innerHTML(node: Fake): string {
  if (node.html) return node.html;
  return `${node.href ?? ""}${(node.children ?? []).map(innerHTML).join("")}`;
}

function matches(node: Fake, selector: string): boolean {
  if (selector.startsWith("#")) return node.id === selector.slice(1);
  if (selector.startsWith(".")) return (node.classes ?? []).includes(selector.slice(1));
  const testId = selector.match(/^\[data-testid="([^"]+)"\]$/);
  if (testId) return node.testId === testId[1];
  const attr = selector.match(/^(\w+)\[([\w-]+)\*='([^']+)'\]$/);
  if (attr) return node.tag === attr[1] && attr[2] === "href" && (node.href ?? "").includes(attr[3] ?? "");
  const meta = selector.match(/^meta\[property="([^"]+)"\]$/);
  if (meta) return node.tag === "meta" && node.property === meta[1];
  return node.tag === selector;
}

type El = {
  innerText: string;
  innerHTML: string;
  textContent?: string;
  content?: string;
  parentElement: El | null;
  closest(selector: string): El | null;
  querySelector(selector: string): El | null;
  querySelectorAll(selector: string): El[];
  getAttribute(name: string): string | null;
  click(): void;
};

function page(title: string, body: Fake) {
  const root: Fake = { tag: "document", children: [body] };
  mount(root);
  const cache = new Map<Fake, El>();
  function element(node: Fake): El {
    const cached = cache.get(node);
    if (cached) return cached;
    const el = {
      get innerText() { return innerText(node); },
      get innerHTML() { return innerHTML(node); },
      get textContent() { return flatText(node); },
      content: node.content,
      get parentElement() {
        if (!node.parent || node.parent.tag === "document") return null;
        return element(node.parent);
      },
      closest(selector: string) {
        const parts = selector.split(",").map((part) => part.trim());
        let current: Fake | null | undefined = node;
        while (current && current.tag !== "document") {
          if (parts.some((part) => matches(current as Fake, part))) return element(current);
          current = current.parent;
        }
        return null;
      },
      querySelector: (selector: string) => element(node).querySelectorAll(selector)[0] ?? null,
      querySelectorAll: (selector: string) => {
        const parts = selector.split(",").map((part) => part.trim());
        const found: Fake[] = [];
        const walk = (current: Fake) => {
          for (const child of current.children ?? []) {
            if (parts.some((part) => matches(child, part))) found.push(child);
            walk(child);
          }
        };
        walk(node);
        return found.map(element);
      },
      getAttribute: (name: string) => {
        if (name === "aria-label") return node.label ?? null;
        if (name === "href") return node.href ?? null;
        if (name === "type") return node.type ?? null;
        if (name === "content") return node.content ?? null;
        return null;
      },
      click: () => node.onClick?.(node),
    };
    cache.set(node, el);
    return el;
  }
  return {
    title,
    body: element(body),
    querySelector: (selector: string) => element(root).querySelector(selector),
    querySelectorAll: (selector: string) => element(root).querySelectorAll(selector),
  };
}

describe("fieldsFromCapture", () => {
  it("reads a role at a company from the page title", () => {
    const fields = fieldsFromCapture({
      title: "Quality Assurance Engineer (Remote) at Troy Web Consulting | Jobs at Troy Web Consulting",
      role: "Quality Assurance Engineer (Remote)",
      url: "https://careers.troyweb.com/quality-assurance-engineer-remote-308642/",
      text: "Qualifications\n- Playwright",
    });
    expect(fields.role).toBe("Quality Assurance Engineer (Remote)");
    expect(fields.company).toBe("Troy Web Consulting");
    expect(fields.url).toContain("troyweb.com");
    expect(fields.text).toContain("Playwright");
  });

  it("ignores LinkedIn as the company name", () => {
    const fields = fieldsFromCapture({
      title: "QA Engineer | Acme | LinkedIn",
      role: "QA Engineer",
      company: "LinkedIn",
      text: "Requirements",
    });
    expect(fields.role).toBe("QA Engineer");
    expect(fields.company).toBe("Acme");
  });
});

describe("findSalary", () => {
  it("reads a pay range and ignores a span of years", () => {
    expect(findSalary("Pay is $135K/yr - $200K/yr plus bonus")).toBe("$135K/yr – $200K/yr");
    expect(findSalary("$128K/yr - $166K/yr")).toBe("$128K/yr – $166K/yr");
    expect(findSalary("The range is $120,000 to $160,000 a year.")).toBe("$120,000 – $160,000 a year");
    expect(findSalary("£60,000 - £80,000")).toBe("£60,000 – £80,000");
    expect(findSalary("Compensation 60000 - 70000 USD")).toBe("60000 – 70000 USD");
    expect(findSalary("60,000 - 70,000 USD")).toBe("60,000 – 70,000 USD");
    expect(findSalary("5-7 years of Playwright")).toBe("");
    expect(findSalary("Worked there 2020 - 2024")).toBe("");
    expect(findSalary(`$128K/yr - $166K/yr ${"5-7 ".repeat(8000)}`)).toBe("$128K/yr – $166K/yr");
  });

  it("reads a structured posting range", () => {
    const raw = JSON.stringify({
      "@type": "JobPosting",
      baseSalary: { currency: "USD", value: { minValue: 120000, maxValue: 150000, unitText: "YEAR" } },
    });
    expect(salaryFromPosting(raw)).toBe("$120,000 – $150,000/yr");
  });
});

describe("captureFromHash", () => {
  it("reads a job payload from the hash", () => {
    const hash = `#${encodeURIComponent(JSON.stringify({ title: "QA Engineer", text: "Playwright", url: "https://example.com/job" }))}`;
    expect(captureFromHash(hash)?.text).toBe("Playwright");
  });

  it("returns null for an empty hash", () => {
    expect(captureFromHash("")).toBeNull();
  });
});

describe("bookmarkletHref", () => {
  it("points at this page and stays valid JavaScript", () => {
    const href = bookmarkletHref("https://dendron6.github.io/job-apply/");
    expect(href.startsWith("javascript:")).toBe(true);
    const url = new URL(href);
    expect(url.search).toBe("");
    expect(url.hash).toBe("");
    const code = decodeURIComponent(href.slice("javascript:".length));
    expect(code).toContain("https://dendron6.github.io/job-apply/");
    expect(code).toContain("currentJobId");
    expect(code).toContain("Open one job on the right, then try again.");
    expect(code).toContain('window.open(dest,"_blank")');
    expect(code).toContain("Open this job in Easy Apply");
    expect(() => new Function(`"use strict";${code}`)).not.toThrow();
    const setup = code.slice("(()=>{".length, code.indexOf("try{"));
    const read = new Function(`${setup} return findSalary("$128K/yr - $166K/yr") + "|" + findSalary("60000 - 70000 USD") + "|" + encodeJob(String.fromCharCode(65, 55296, 66));`) as () => string;
    expect(read()).toBe("$128K/yr – $166K/yr|60000 – 70000 USD|AB");
  });

  it("still reads the job after the production minifier renames helpers", async () => {
    const { rolldown } = await import("rolldown");
    const bundle = await rolldown({
      input: fileURLToPath(new URL("./capture.ts", import.meta.url)),
      platform: "neutral",
    });
    const built = await bundle.generate({ format: "esm", minify: true });
    const code = built.output.find((file) => file.type === "chunk")?.code ?? "";
    const dir = await mkdtemp(join(tmpdir(), "easy-apply-"));
    const file = join(dir, "capture.mjs");
    await writeFile(file, code);
    try {
      const mod = await import(pathToFileURL(file).href) as { bookmarkletHref: (page: string) => string };
      const href = mod.bookmarkletHref("https://dendron6.github.io/job-apply/");
      const script = decodeURIComponent(href.slice("javascript:".length));
      const doc = page("Quality Assurance Engineer (Remote) at Troy Web Consulting | Jobs", {
        tag: "body",
        children: [
          { tag: "h1", text: "Quality Assurance Engineer (Remote) at Troy Web Consulting" },
          { tag: "main", text: `${longJob}\n60000 - 70000 USD` },
        ],
      });
      (doc.body as unknown as { appendChild: (node: unknown) => void }).appendChild = () => {};
      const open = new Function("document", "location", `return ${script.replace('window.open(dest,"_blank")', "return dest")}`) as (document: unknown, location: { href: string }) => string;
      const dest = open({
        ...doc,
        createElement: () => ({ style: {}, textContent: "", appendChild() {} }),
      }, { href: "https://careers.troyweb.com/quality-assurance-engineer-remote-308642/?ref=abc" });
      const payload = JSON.parse(decodeURIComponent(dest.split("#")[1] ?? "")) as { role?: string; salary?: string; text?: string };
      expect(payload.role).toContain("Quality Assurance Engineer");
      expect(payload.salary).toContain("60000");
      expect(payload.text).toContain("Playwright");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

const longJob = `${"Requirements\n- Playwright and TypeScript.\n".repeat(8)}About the team.`;

describe("collectJob", () => {
  it("reads only the open LinkedIn job, not the list beside it", () => {
    const doc = page("(8) QA Engineer jobs in Kyiv | LinkedIn", {
      tag: "body",
      children: [
        {
          classes: ["jobs-search-results-list"],
          children: [
            { classes: ["jobs-description__content"], text: `${longJob}\nJob card one\nJob card two` },
            { tag: "h1", text: "Job card one" },
          ],
        },
        {
          children: [
            { classes: ["job-details-jobs-unified-top-card__job-title"], text: "QA Engineer" },
            { tag: "a", href: "https://www.linkedin.com/company/acme/", text: "Acme · Full-time" },
            { id: "job-details", text: longJob },
          ],
        },
      ],
    });
    const capture = collectJob(doc, "https://www.linkedin.com/jobs/search-results/?currentJobId=4242&keywords=qa");
    expect(capture.text).toBe(longJob);
    expect(capture.text).not.toContain("Job card one");
    expect(capture.role).toBe("QA Engineer");
    expect(capture.company).toBe("Acme");
    expect(capture.url).toBe("https://www.linkedin.com/jobs/view/4242/");
    const fields = fieldsFromCapture(capture);
    expect(fields.role).toBe("QA Engineer");
    expect(fields.company).toBe("Acme");
  });

  it("keeps the description when the page throws while expanding it", () => {
    const doc = page("QA Engineer | Acme | LinkedIn", {
      tag: "body",
      children: [
        {
          children: [
            { tag: "button", text: "see more", onClick: () => { throw new Error("page handler"); } },
            { id: "job-details", text: longJob },
          ],
        },
      ],
    });
    const capture = collectJob(doc, "https://www.linkedin.com/jobs/view/4242/");
    expect(capture.text).toContain("Requirements");
    expect(capture.url).toBe("https://www.linkedin.com/jobs/view/4242/");
  });

  it("takes the company from the open job heading, not a link inside the description", () => {
    const doc = page("(12) QA jobs | LinkedIn", {
      tag: "body",
      children: [
        {
          children: [
            { href: "/jobs/view/1/" },
            { href: "/jobs/view/2/" },
            { href: "/jobs/view/3/" },
            { tag: "a", href: "https://www.linkedin.com/company/other/", text: "OtherCo" },
            {
              children: [
                { text: "QA Engineer" },
                { text: "Acme" },
                { text: "Kyiv · 2 дні тому · 40 кандидатів" },
                {
                  id: "job-details",
                  children: [
                    { tag: "a", href: "https://www.linkedin.com/company/vendor/", text: "Tools by Vendor" },
                    { text: longJob },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
    const capture = collectJob(doc, "https://www.linkedin.com/jobs/search-results/?currentJobId=4242");
    expect(capture.role).toBe("QA Engineer");
    expect(capture.company).toBe("Acme");
    expect(capture.text).not.toContain("OtherCo");
    expect(capture.text).toContain("Tools by Vendor");
  });

  it("reads the open LinkedIn job from the company label and the view link", () => {
    const doc = page("QA Automation Engineer | LinkedIn", {
      tag: "body",
      children: [
        {
          children: [
            {
              tag: "a",
              href: "https://www.linkedin.com/company/prudentiasciences/life/",
              label: "Company, Prudentia Sciences.",
              painted: "P",
              children: [
                { tag: "a", href: "https://www.linkedin.com/company/prudentiasciences/life/", text: "Prudentia Sciences" },
              ],
            },
            {
              tag: "a",
              href: "https://www.linkedin.com/jobs/view/4463926566/?trackingId=abc",
              text: "QA Automation Engineer",
              painted: "Q",
            },
            { tag: "a", href: "https://www.linkedin.com/jobs/search-results/?currentJobId=4463926566", text: "$135K/yr - $200K/yr" },
            { tag: "a", href: "https://www.linkedin.com/jobs/search-results/?currentJobId=4463926566", text: "Remote" },
            { tag: "a", href: "https://www.linkedin.com/safety/go/?url=https%3A%2F%2Fjobs.ashbyhq.com", label: "Apply on company website", text: "Apply" },
            {
              id: "job-details",
              children: [
                { tag: "a", href: "https://www.linkedin.com/company/other/", text: "OtherCo" },
                { text: longJob },
              ],
            },
          ],
        },
      ],
    });
    const capture = collectJob(doc, "https://www.linkedin.com/jobs/search-results/?currentJobId=4463926566&keywords=QA");
    expect(capture.role).toBe("QA Automation Engineer");
    expect(capture.company).toBe("Prudentia Sciences");
    expect(capture.salary).toBe("$135K/yr – $200K/yr");
    expect(capture.url).toBe("https://www.linkedin.com/jobs/view/4463926566/");
    expect(capture.text).toContain("Requirements");
  });

  it("joins a role and company that LinkedIn splits into single letters", () => {
    const letters = (word: string) => [...word].map((char) => ({ text: char }));
    const doc = page("Jobs | LinkedIn", {
      tag: "body",
      children: [
        {
          children: [
            { tag: "div", children: letters("QA Engineer") },
            { tag: "div", children: letters("Acme") },
            { id: "job-details", text: longJob },
          ],
        },
      ],
    });
    const capture = collectJob(doc, "https://www.linkedin.com/jobs/search-results/?currentJobId=4242");
    expect(capture.role).toBe("QA Engineer");
    expect(capture.company).toBe("Acme");
  });

  it("reads the new LinkedIn detail box and ignores a missing panel", () => {
    const doc = page("Jobs | LinkedIn", {
      tag: "body",
      children: [
        { tag: "main", text: `${"Easy Apply\nPosted\nViewed\nActively reviewing\n".repeat(3)}${longJob}` },
        {
          children: [
            { tag: "h2", text: "About the job" },
            { tag: "h1", text: "QA Engineer" },
            { testId: "expandable-text-box", text: longJob, href: "/jobs/view/77/" },
          ],
        },
      ],
    });
    const capture = collectJob(doc, "https://www.linkedin.com/jobs/search-results/?currentJobId=77");
    expect(capture.text).toBe(longJob);
    expect(capture.role).toBe("QA Engineer");
    expect(capture.url).toBe("https://www.linkedin.com/jobs/view/77/");

    const empty = collectJob(page("Jobs | LinkedIn", {
      tag: "body",
      children: [{ tag: "main", text: longJob }],
    }), "https://www.linkedin.com/jobs/search-results/?currentJobId=77");
    expect(empty.text).toBe("");
  });

  it("still reads an ordinary job page from the posting, then the page", () => {
    const posting = collectJob(page("Engineer at Acme", {
      tag: "body",
      children: [
        { tag: "h1", text: "Engineer" },
        { classes: ["posting-page"], text: `Compensation $90/hr - $120/hr.\n${longJob}` },
        { tag: "main", text: `${longJob}\nFooter` },
      ],
    }), "https://boards.greenhouse.io/acme/jobs/1");
    expect(posting.text).toContain("Requirements");
    expect(posting.role).toBe("Engineer");
    expect(posting.salary).toBe("$90/hr – $120/hr");

    const body = collectJob(page("Engineer at Acme | Acme", {
      tag: "body",
      text: longJob,
      children: [{ tag: "h1", text: "Engineer" }],
    }), "https://example.com/jobs/1");
    expect(body.text).toContain("Requirements");
    expect(body.title).toContain("Acme");
  });
});
