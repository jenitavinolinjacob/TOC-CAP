export const DNA_BASES = ["A", "C", "G", "T"] as const;
export type DnaBase = (typeof DNA_BASES)[number];

export interface NfaEdge {
  to: number;
  symbols: DnaBase[];
  epsilon: boolean;
}

export interface NfaState {
  id: number;
  edges: NfaEdge[];
}

export interface Nfa {
  states: NfaState[];
  start: number;
  accept: number;
}

export interface DfaState {
  id: number;
  nfaStates: number[];
  transitions: Record<DnaBase, number>;
  accepting: boolean;
}

export interface Dfa {
  states: DfaState[];
  start: number;
  acceptingStates: number[];
}

export interface MotifMatch {
  start: number;
  end: number;
}

export interface ScanStep {
  index: number;
  base: DnaBase;
  activeStates: number[];
  matchStarts: number[];
}

export interface CompiledMotif {
  pattern: string;
  nfa: Nfa;
  subsetDfaStateCount: number;
  dfa: Dfa;
}

interface Fragment {
  start: number;
  end: number;
}

class ThompsonBuilder {
  readonly states: NfaState[] = [];

  state(): number {
    const id = this.states.length;
    this.states.push({ id, edges: [] });
    return id;
  }

  epsilon(from: number, to: number): void {
    const state = this.states[from];
    if (state) state.edges.push({ to, symbols: [], epsilon: true });
  }

  edge(from: number, to: number, symbols: DnaBase[]): void {
    const state = this.states[from];
    if (state) state.edges.push({ to, symbols, epsilon: false });
  }
}

class RegexParser {
  private position = 0;
  private readonly builder = new ThompsonBuilder();

  constructor(private readonly pattern: string) {}

  parse(): Nfa {
    const fragment = this.alternation();
    if (this.position !== this.pattern.length) {
      throw new Error(`Unexpected “${this.current() ?? ""}” at position ${this.position + 1}.`);
    }
    return { states: this.builder.states, start: fragment.start, accept: fragment.end };
  }

  private current(): string | undefined {
    return this.pattern[this.position];
  }

  private alternation(): Fragment {
    let left = this.concatenation();
    while (this.current() === "|") {
      this.position += 1;
      const right = this.concatenation();
      const start = this.builder.state();
      const end = this.builder.state();
      this.builder.epsilon(start, left.start);
      this.builder.epsilon(start, right.start);
      this.builder.epsilon(left.end, end);
      this.builder.epsilon(right.end, end);
      left = { start, end };
    }
    return left;
  }

  private concatenation(): Fragment {
    const parts: Fragment[] = [];
    while (this.current() !== undefined && this.current() !== ")" && this.current() !== "|") {
      parts.push(this.repetition());
    }
    if (parts.length === 0) {
      const start = this.builder.state();
      const end = this.builder.state();
      this.builder.epsilon(start, end);
      return { start, end };
    }
    const first = parts[0];
    if (!first) throw new Error("The pattern is empty.");
    let result = first;
    for (const part of parts.slice(1)) {
      this.builder.epsilon(result.end, part.start);
      result = { start: result.start, end: part.end };
    }
    return result;
  }

  private repetition(): Fragment {
    let fragment = this.atom();
    while (["?", "*", "+"].includes(this.current() ?? "")) {
      const operator = this.current();
      this.position += 1;
      const start = this.builder.state();
      const end = this.builder.state();
      this.builder.epsilon(start, fragment.start);
      this.builder.epsilon(fragment.end, end);
      if (operator === "?" || operator === "*") this.builder.epsilon(start, end);
      if (operator === "*" || operator === "+") this.builder.epsilon(fragment.end, fragment.start);
      fragment = { start, end };
    }
    return fragment;
  }

  private atom(): Fragment {
    const token = this.current();
    if (token === "(") {
      this.position += 1;
      const inside = this.alternation();
      if (this.current() !== ")") throw new Error(`Missing “)” for group at position ${this.position + 1}.`);
      this.position += 1;
      return inside;
    }
    if (token === "[") return this.characterSet();
    if (token && DNA_BASES.includes(token as DnaBase)) {
      this.position += 1;
      return this.symbol([token as DnaBase]);
    }
    if (token === undefined) throw new Error("The pattern ends before an atom.");
    throw new Error(`“${token}” is not a supported DNA pattern symbol at position ${this.position + 1}.`);
  }

  private characterSet(): Fragment {
    this.position += 1;
    const symbols: DnaBase[] = [];
    while (this.current() !== undefined && this.current() !== "]") {
      const token = this.current();
      if (!token || !DNA_BASES.includes(token as DnaBase)) {
        throw new Error(`Only A, C, G and T are allowed in a set (position ${this.position + 1}).`);
      }
      symbols.push(token as DnaBase);
      this.position += 1;
    }
    if (this.current() !== "]") throw new Error("The pattern has an unclosed character set.");
    if (symbols.length === 0) throw new Error("A character set cannot be empty.");
    this.position += 1;
    return this.symbol([...new Set(symbols)]);
  }

  private symbol(symbols: DnaBase[]): Fragment {
    const start = this.builder.state();
    const end = this.builder.state();
    this.builder.edge(start, end, symbols);
    return { start, end };
  }
}

function epsilonClosure(nfa: Nfa, initial: Iterable<number>): Set<number> {
  const closure = new Set(initial);
  const pending = [...closure];
  while (pending.length > 0) {
    const stateId = pending.pop();
    if (stateId === undefined) continue;
    const state = nfa.states[stateId];
    for (const edge of state?.edges ?? []) {
      if (edge.epsilon && !closure.has(edge.to)) {
        closure.add(edge.to);
        pending.push(edge.to);
      }
    }
  }
  return closure;
}

function determinize(nfa: Nfa): Dfa {
  const startSet = epsilonClosure(nfa, [nfa.start]);
  const subsets: number[][] = [[...startSet].sort((a, b) => a - b)];
  const ids = new Map<string, number>([[subsets[0]?.join(",") ?? "", 0]]);
  const states: DfaState[] = [];

  for (let cursor = 0; cursor < subsets.length; cursor += 1) {
    const subset = subsets[cursor];
    if (!subset) continue;
    const transitions = {} as Record<DnaBase, number>;
    for (const base of DNA_BASES) {
      const destinations = new Set<number>();
      for (const stateId of subset) {
        const state = nfa.states[stateId];
        for (const edge of state?.edges ?? []) {
          if (!edge.epsilon && edge.symbols.includes(base)) destinations.add(edge.to);
        }
      }
      const closure = epsilonClosure(nfa, destinations);
      const next = [...closure].sort((a, b) => a - b);
      const key = next.join(",");
      let nextId = ids.get(key);
      if (nextId === undefined) {
        nextId = subsets.length;
        ids.set(key, nextId);
        subsets.push(next);
      }
      transitions[base] = nextId;
    }
    states[cursor] = {
      id: cursor,
      nfaStates: subset,
      transitions,
      accepting: subset.includes(nfa.accept),
    };
  }
  return {
    states,
    start: 0,
    acceptingStates: states.filter((state) => state.accepting).map((state) => state.id),
  };
}

function minimize(dfa: Dfa): Dfa {
  const accepting = dfa.states.filter((state) => state.accepting).map((state) => state.id);
  const rejecting = dfa.states.filter((state) => !state.accepting).map((state) => state.id);
  let partitions = [accepting, rejecting].filter((group) => group.length > 0);

  while (true) {
    const classOf = new Map<number, number>();
    partitions.forEach((group, groupId) => group.forEach((stateId) => classOf.set(stateId, groupId)));
    let changed = false;
    const refined: number[][] = [];
    for (const group of partitions) {
      const buckets = new Map<string, number[]>();
      for (const stateId of group) {
        const state = dfa.states[stateId];
        if (!state) continue;
        const signature = DNA_BASES.map((base) => classOf.get(state.transitions[base]) ?? -1).join(":");
        const bucket = buckets.get(signature) ?? [];
        bucket.push(stateId);
        buckets.set(signature, bucket);
      }
      if (buckets.size > 1) changed = true;
      refined.push(...buckets.values());
    }
    partitions = refined;
    if (!changed) break;
  }

  const startClass = partitions.findIndex((group) => group.includes(dfa.start));
  if (startClass > 0) {
    const startGroup = partitions[startClass];
    if (startGroup) partitions = [startGroup, ...partitions.filter((_, index) => index !== startClass)];
  }
  const classOf = new Map<number, number>();
  partitions.forEach((group, groupId) => group.forEach((stateId) => classOf.set(stateId, groupId)));
  const states: DfaState[] = partitions.map((group, id) => {
    const representativeId = group[0] ?? dfa.start;
    const representative = dfa.states[representativeId];
    const transitions = {} as Record<DnaBase, number>;
    for (const base of DNA_BASES) {
      transitions[base] = classOf.get(representative?.transitions[base] ?? dfa.start) ?? 0;
    }
    const nfaStates = [...new Set(group.flatMap((stateId) => dfa.states[stateId]?.nfaStates ?? []))];
    return {
      id,
      nfaStates,
      transitions,
      accepting: group.some((stateId) => dfa.states[stateId]?.accepting === true),
    };
  });
  return {
    states,
    start: 0,
    acceptingStates: states.filter((state) => state.accepting).map((state) => state.id),
  };
}

export function compileMotif(pattern: string): CompiledMotif {
  if (!pattern.trim()) throw new Error("Enter a DNA motif pattern first.");
  const nfa = new RegexParser(pattern).parse();
  const subsetDfa = determinize(nfa);
  return {
    pattern,
    nfa,
    subsetDfaStateCount: subsetDfa.states.length,
    dfa: minimize(subsetDfa),
  };
}

export function normalizeSequence(input: string): string {
  return input
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith(">"))
    .join("")
    .replace(/\s/g, "")
    .toUpperCase();
}

export function validateSequence(sequence: string): string | null {
  if (!sequence) return "Paste or type a DNA sequence to scan.";
  const invalid = sequence.match(/[^ACGT]/);
  return invalid ? `“${invalid[0]}” is not a DNA base. Use A, C, G or T.` : null;
}

function closeSearchThreads(nfa: Nfa, seeds: Array<{ state: number; start: number }>): Map<number, Set<number>> {
  const active = new Map<number, Set<number>>();
  const pending = [...seeds];
  while (pending.length > 0) {
    const thread = pending.pop();
    if (!thread) continue;
    const starts = active.get(thread.state) ?? new Set<number>();
    if (starts.has(thread.start)) continue;
    starts.add(thread.start);
    active.set(thread.state, starts);
    const state = nfa.states[thread.state];
    for (const edge of state?.edges ?? []) {
      if (edge.epsilon) pending.push({ state: edge.to, start: thread.start });
    }
  }
  return active;
}

export function scanMotif(nfa: Nfa, sequence: string): { matches: MotifMatch[]; trace: ScanStep[] } {
  const matches: MotifMatch[] = [];
  const trace: ScanStep[] = [];
  let active = new Map<number, Set<number>>();

  for (let index = 0; index < sequence.length; index += 1) {
    const base = sequence[index] as DnaBase;
    const seeds: Array<{ state: number; start: number }> = [];
    for (const [state, starts] of active) {
      for (const start of starts) seeds.push({ state, start });
    }
    seeds.push({ state: nfa.start, start: index });
    const before = closeSearchThreads(nfa, seeds);
    const nextSeeds: Array<{ state: number; start: number }> = [];
    for (const [stateId, starts] of before) {
      const state = nfa.states[stateId];
      for (const edge of state?.edges ?? []) {
        if (!edge.epsilon && edge.symbols.includes(base)) {
          for (const start of starts) nextSeeds.push({ state: edge.to, start });
        }
      }
    }
    active = closeSearchThreads(nfa, nextSeeds);
    const matchStarts = [...(active.get(nfa.accept) ?? [])].filter((start) => start < index + 1).sort((a, b) => a - b);
    for (const start of matchStarts) matches.push({ start, end: index + 1 });
    trace.push({ index, base, activeStates: [...active.keys()].sort((a, b) => a - b), matchStarts });
  }

  matches.sort((a, b) => a.start - b.start || a.end - b.end);
  return { matches, trace };
}

export interface RestrictionEnzyme {
  id: string;
  name: string;
  sequence: string;
  cutAfter: number;
  recognition: string;
}

export interface RestrictionHit {
  enzyme: RestrictionEnzyme;
  start: number;
  end: number;
  cutAt: number;
}

interface TrieNode {
  next: Map<DnaBase, number>;
  fail: number;
  outputs: RestrictionEnzyme[];
}

export const RESTRICTION_ENZYMES: RestrictionEnzyme[] = [
  { id: "ecori", name: "EcoRI", sequence: "GAATTC", cutAfter: 1, recognition: "G|AATTC" },
  { id: "bamhi", name: "BamHI", sequence: "GGATCC", cutAfter: 1, recognition: "G|GATCC" },
  { id: "hindiii", name: "HindIII", sequence: "AAGCTT", cutAfter: 1, recognition: "A|AGCTT" },
  { id: "haeiii", name: "HaeIII", sequence: "GGCC", cutAfter: 2, recognition: "GG|CC" },
  { id: "xhoi", name: "XhoI", sequence: "CTCGAG", cutAfter: 1, recognition: "C|TCGAG" },
  { id: "smal", name: "SmaI", sequence: "CCCGGG", cutAfter: 3, recognition: "CCC|GGG" },
  { id: "psti", name: "PstI", sequence: "CTGCAG", cutAfter: 5, recognition: "CTGCA|G" },
];

export function scanRestrictionSites(sequence: string, enzymes: RestrictionEnzyme[]): RestrictionHit[] {
  const nodes: TrieNode[] = [{ next: new Map(), fail: 0, outputs: [] }];
  for (const enzyme of enzymes) {
    let nodeId = 0;
    for (const symbol of enzyme.sequence) {
      const base = symbol as DnaBase;
      const node = nodes[nodeId];
      if (!node) continue;
      let nextId = node.next.get(base);
      if (nextId === undefined) {
        nextId = nodes.length;
        node.next.set(base, nextId);
        nodes.push({ next: new Map(), fail: 0, outputs: [] });
      }
      nodeId = nextId;
    }
    nodes[nodeId]?.outputs.push(enzyme);
  }

  const queue: number[] = [];
  for (const child of nodes[0]?.next.values() ?? []) queue.push(child);
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const nodeId = queue[cursor];
    if (nodeId === undefined) continue;
    const node = nodes[nodeId];
    if (!node) continue;
    for (const [base, childId] of node.next) {
      queue.push(childId);
      let fallback = node.fail;
      while (fallback !== 0 && !nodes[fallback]?.next.has(base)) {
        fallback = nodes[fallback]?.fail ?? 0;
      }
      const failureTarget = nodes[fallback]?.next.get(base) ?? 0;
      const child = nodes[childId];
      const failureNode = nodes[failureTarget];
      if (child) {
        child.fail = failureTarget;
        child.outputs.push(...(failureNode?.outputs ?? []));
      }
    }
  }

  const hits: RestrictionHit[] = [];
  let nodeId = 0;
  for (let index = 0; index < sequence.length; index += 1) {
    const base = sequence[index] as DnaBase;
    while (nodeId !== 0 && !nodes[nodeId]?.next.has(base)) nodeId = nodes[nodeId]?.fail ?? 0;
    nodeId = nodes[nodeId]?.next.get(base) ?? 0;
    for (const enzyme of nodes[nodeId]?.outputs ?? []) {
      const end = index + 1;
      const start = end - enzyme.sequence.length;
      hits.push({ enzyme, start, end, cutAt: start + enzyme.cutAfter });
    }
  }
  return hits.sort((a, b) => a.start - b.start || a.enzyme.name.localeCompare(b.enzyme.name));
}

export function naiveRegexMatches(pattern: string, sequence: string): MotifMatch[] {
  const expression = new RegExp(`^(?:${pattern})$`);
  const matches: MotifMatch[] = [];
  for (let start = 0; start < sequence.length; start += 1) {
    for (let end = start + 1; end <= sequence.length; end += 1) {
      if (expression.test(sequence.slice(start, end))) matches.push({ start, end });
    }
  }
  return matches;
}