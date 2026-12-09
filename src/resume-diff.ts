export type DiffPart = { text: string; added: boolean };

export function addedParts(original: string, next: string): DiffPart[] {
  const from = tokens(original.replace(/\r\n/g, "\n"));
  const to = tokens(next.replace(/\r\n/g, "\n"));
  const table = lcsLengths(from, to);
  const parts: DiffPart[] = [];
  let i = 0;
  let j = 0;
  while (i < from.length && j < to.length) {
    if (from[i] === to[j]) {
      push(parts, to[j], false);
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      i += 1;
    } else {
      push(parts, to[j], true);
      j += 1;
    }
  }
  while (j < to.length) {
    push(parts, to[j], true);
    j += 1;
  }
  return parts;
}

function tokens(text: string): string[] {
  return text.match(/\s+|[A-Za-z0-9]+|[^A-Za-z0-9\s]+/g) ?? [];
}

function lcsLengths(from: string[], to: string[]): number[][] {
  const table = Array.from({ length: from.length + 1 }, () => Array<number>(to.length + 1).fill(0));
  for (let i = from.length - 1; i >= 0; i -= 1) {
    for (let j = to.length - 1; j >= 0; j -= 1) {
      table[i][j] = from[i] === to[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  return table;
}

function push(parts: DiffPart[], text: string, added: boolean): void {
  const last = parts.at(-1);
  if (last && last.added === added) last.text += text;
  else parts.push({ text, added });
}
