// Three-way merge of group docs, used when offline edits meet changes made elsewhere.
type Raw = Record<string, any>;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const FIELDS = ['name', 'description', 'emoji', 'color', 'baseCurrencyCode', 'startDate', 'endDate'];

/** Three-way merge of group docs: what changed locally since `base` wins, everything else comes from `remote`. */
export function merge3(base: Raw | null, local: Raw, remote: Raw): Raw {
  const out: Raw = { ...remote };
  for (const k of FIELDS) if (!same(local[k], base?.[k])) out[k] = local[k];
  out.participants = mergeList(base?.participants ?? [], local.participants ?? [], remote.participants ?? []);
  out.expenses = mergeList(base?.expenses ?? [], local.expenses ?? [], remote.expenses ?? []);
  return out;
}

function mergeList(b: Raw[], l: Raw[], r: Raw[]): Raw[] {
  const bm = new Map(b.map((x) => [x.id, x]));
  const lm = new Map(l.map((x) => [x.id, x]));
  const rm = new Map(r.map((x) => [x.id, x]));
  const ids = [...new Set([...r.map((x) => x.id), ...l.map((x) => x.id)])];
  const out: Raw[] = [];
  for (const id of ids) {
    const bi = bm.get(id);
    const li = lm.get(id);
    const ri = rm.get(id);
    if (!same(li, bi)) {
      if (li) out.push(li); // added or edited here; a local delete drops it
    } else if (ri) {
      out.push(ri); // untouched here: take theirs (their delete removes it)
    }
  }
  return out;
}
