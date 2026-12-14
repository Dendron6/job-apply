export function paintFavicon(): void {
  const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  const source = document.querySelector(".brand-mark svg");
  if (!link || !source) return;
  const style = getComputedStyle(document.documentElement);
  const color = style.getPropertyValue("--primary").trim();
  const ink = style.getPropertyValue("--primary-ink").trim();
  if (!color || !ink) return;
  const clone = source.cloneNode(true) as SVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const xml = new XMLSerializer()
    .serializeToString(clone)
    .replaceAll("currentColor", color)
    .replaceAll("var(--primary-ink)", ink);
  link.href = `data:image/svg+xml,${encodeURIComponent(xml)}`;
}
