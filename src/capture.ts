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

export function bookmarkletHref(pageUrl: string): string {
  const target = JSON.stringify(pageUrl.split("#")[0]);
  const code = `(()=>{const q=(s)=>{const e=document.querySelector(s);return e&&e.innerText?e.innerText.trim():""};const sels=[".jobs-description__content",".jobs-box__html-content",".description__text","#job-details",".job__description",".posting-page","main","article"];let text="";for(const s of sels){const t=q(s);if(t.length>200){text=t;break}}if(!text)text=(document.body&&document.body.innerText||"").trim();text=text.slice(0,40000);const og=document.querySelector('meta[property="og:site_name"]');const payload={role:q("h1"),company:og&&og.content?og.content:"",title:document.title||"",url:location.href,text};const dest=${target}+"#"+encodeURIComponent(JSON.stringify(payload));if(!window.open(dest,"_blank"))location.href=dest;})();`;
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
