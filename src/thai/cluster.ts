import { markKind, NIKHAHIT, SARA_AA, SARA_AM } from './chars';

export interface Cluster {
  base: string;
  upper: string[];
  top: string[];
  lower: string[];
  /** spacing characters that follow the marks (sara aa from sara am) */
  trail: string[];
}

const ORDER = ['ั', 'ิ', 'ี', 'ึ', 'ื', '็', NIKHAHIT];

/** Split text into base+marks clusters. Marks typed in the wrong order are normalized. */
export function toClusters(text: string): Cluster[] {
  const out: Cluster[] = [];
  const push = (base: string): Cluster => {
    const c: Cluster = { base, upper: [], top: [], lower: [], trail: [] };
    out.push(c);
    return c;
  };
  for (const ch of text.normalize('NFC')) {
    const cur = out.length ? out[out.length - 1] : undefined;
    if (ch === SARA_AM) {
      const c = cur ?? push('◌');
      c.upper.push(NIKHAHIT);
      c.trail.push(SARA_AA);
      continue;
    }
    const kind = markKind(ch);
    if (kind) {
      const c = cur && cur.trail.length === 0 ? cur : push('◌');
      c[kind].push(ch);
      continue;
    }
    push(ch);
  }
  for (const c of out) c.upper.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  return out;
}
