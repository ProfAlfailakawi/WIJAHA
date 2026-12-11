/**
 * Reads a JSON answer that is still being written by the model and returns what is already complete:
 * the finished "summary" strings and every "blocks" entry whose object has closed. Pure, for tests.
 */
export function extractPartialAnswerPure(text: string): { summary: string[]; blocks: unknown[] } {
  return { summary: completedArrayItems(text, 'summary', 'string'), blocks: completedArrayItems(text, 'blocks', 'object') };
}

function completedArrayItems(text: string, key: string, kind: 'string' | 'object'): any[] {
  const keyAt = text.indexOf(`"${key}"`);
  if (keyAt < 0) return [];
  const open = text.indexOf('[', keyAt);
  if (open < 0) return [];
  const out: unknown[] = [];
  let depth = 0;
  let inString = false;
  let escaped = false;
  let itemStart = -1;
  for (let i = open + 1; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') {
        inString = false;
        if (kind === 'string' && depth === 0 && itemStart >= 0) {
          push(out, text.slice(itemStart, i + 1));
          itemStart = -1;
        }
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      if (kind === 'string' && depth === 0) itemStart = i;
    } else if (ch === '{' || ch === '[') {
      if (kind === 'object' && depth === 0 && ch === '{') itemStart = i;
      depth++;
    } else if (ch === '}' || ch === ']') {
      if (depth === 0) break; // end of the array
      depth--;
      if (kind === 'object' && depth === 0 && itemStart >= 0) {
        push(out, text.slice(itemStart, i + 1));
        itemStart = -1;
      }
    }
  }
  return out;
}

function push(out: unknown[], slice: string) {
  try {
    out.push(JSON.parse(slice));
  } catch {
    /* an item that does not parse is simply not shown early */
  }
}
