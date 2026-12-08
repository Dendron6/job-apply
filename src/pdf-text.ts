type TextItem = { str: string; transform: number[] };

type PdfjsModule = {
  getDocument: (src: { data: Uint8Array }) => {
    promise: Promise<{
      numPages: number;
      getPage: (pageNumber: number) => Promise<{
        getTextContent: () => Promise<{ items: unknown[] }>;
      }>;
    }>;
  };
  GlobalWorkerOptions: { workerSrc: string };
};

export async function textFromPdf(data: ArrayBuffer): Promise<string> {
  const pdfjs = (await import("pdfjs-dist/legacy/build/pdf.mjs")) as PdfjsModule;
  if (typeof window !== "undefined" && !pdfjs.GlobalWorkerOptions.workerSrc) {
    const worker = await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url");
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  }
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  const pages: string[] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    pages.push(linesFromItems(content.items));
  }
  return pages.join("\n");
}

function linesFromItems(items: unknown[]): string {
  const rows: string[] = [];
  let currentY: number | null = null;
  let parts: string[] = [];
  const flush = () => {
    const line = parts.join(" ").replace(/[ \t]+/g, " ").trim();
    if (line) rows.push(line);
    parts = [];
  };

  for (const item of items) {
    if (!isTextItem(item) || !item.str.trim()) continue;
    const y = item.transform[5] ?? 0;
    if (currentY !== null && Math.abs(y - currentY) > 2) flush();
    currentY = y;
    parts.push(item.str);
  }
  flush();
  return rows.join("\n");
}

function isTextItem(item: unknown): item is TextItem {
  return Boolean(item && typeof item === "object" && "str" in item && "transform" in item);
}
