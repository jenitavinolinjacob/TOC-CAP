import { createFileRoute } from "@tanstack/react-router";
import {
  Activity,
  ArrowRight,
  Check,
  ChevronRight,
  CircleHelp,
  Dna,
  Gauge,
  Play,
  RotateCcw,
  ScanSearch,
  Scissors,
  Workflow,
  Zap,
} from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  type CompiledMotif,
  type Dfa,
  type DnaBase,
  type MotifMatch,
  type RestrictionHit,
  type ScanStep,
  RESTRICTION_ENZYMES,
  compileMotif,
  naiveRegexMatches,
  normalizeSequence,
  scanMotif,
  scanRestrictionSites,
  validateSequence,
} from "@/lib/automata";

const DEFAULT_PATTERN = "GAATTC";
const DEFAULT_SEQUENCE = "ATGGAATTCGCTAGCTAAGCTTGGCCCTCGAGGGATCCCTGCAGCCCGGGTAA";
const INITIAL_COMPILED = compileMotif(DEFAULT_PATTERN);
const SAMPLES = ["GAATTC", "A[CG]T+", "(GAA|GTT)C?"];

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "AutoMotif — DNA Motif Automata Lab" },
      {
        name: "description",
        content: "An interactive DNA motif lab that traces regex patterns through NFA, DFA and minimized automata.",
      },
      { property: "og:title", content: "AutoMotif — DNA Motif Automata Lab" },
      {
        property: "og:description",
        content: "Explore exact DNA motif search with explainable finite automata and restriction-site mapping.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

type WorkspaceView = "lab" | "restriction" | "performance";

interface Analysis {
  pattern: string;
  sequence: string;
  compiled: CompiledMotif;
}

function Index() {
  const [patternInput, setPatternInput] = useState(DEFAULT_PATTERN);
  const [sequenceInput, setSequenceInput] = useState(DEFAULT_SEQUENCE);
  const [analysis, setAnalysis] = useState<Analysis>(() => ({
    pattern: DEFAULT_PATTERN,
    sequence: DEFAULT_SEQUENCE,
    compiled: INITIAL_COMPILED,
  }));
  const [view, setView] = useState<WorkspaceView>("lab");
  const [message, setMessage] = useState("");
  const [selectedMatch, setSelectedMatch] = useState(0);
  const [selectedEnzymes, setSelectedEnzymes] = useState<string[]>(
    RESTRICTION_ENZYMES.map((enzyme) => enzyme.id),
  );
  const [benchmark, setBenchmark] = useState<BenchmarkResult | null>(null);
  const [benchmarkMessage, setBenchmarkMessage] = useState("");

  const scan = useMemo(
    () => scanMotif(analysis.compiled.nfa, analysis.sequence),
    [analysis],
  );
  const hasPendingChanges =
    patternInput !== analysis.pattern || normalizeSequence(sequenceInput) !== analysis.sequence;

  const analyze = () => {
    const sequence = normalizeSequence(sequenceInput);
    const sequenceError = validateSequence(sequence);
    if (sequenceError) {
      setMessage(sequenceError);
      return;
    }
    try {
      const compiled = compileMotif(patternInput.trim());
      setAnalysis({ pattern: patternInput.trim(), sequence, compiled });
      setSelectedMatch(0);
      setMessage("");
      setBenchmark(null);
      setBenchmarkMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "This motif pattern could not be read.");
    }
  };

  const loadSample = (sample: string) => {
    setPatternInput(sample);
    setMessage("");
  };

  const runBenchmark = () => {
    if (analysis.sequence.length > 1200) {
      setBenchmarkMessage("The naive comparison is limited to 1,200 bases so the page stays responsive.");
      setBenchmark(null);
      return;
    }
    const repetitions = Math.max(1, Math.min(20, Math.floor(20000 / Math.max(1, analysis.sequence.length ** 2))));
    let automataCount = 0;
    let naiveCount = 0;
    const automataStart = performance.now();
    for (let run = 0; run < repetitions; run += 1) {
      automataCount = scanMotif(analysis.compiled.nfa, analysis.sequence).matches.length;
    }
    const automataMs = (performance.now() - automataStart) / repetitions;
    const naiveStart = performance.now();
    for (let run = 0; run < repetitions; run += 1) {
      naiveCount = naiveRegexMatches(analysis.pattern, analysis.sequence).length;
    }
    const naiveMs = (performance.now() - naiveStart) / repetitions;
    setBenchmark({
      automataMs,
      naiveMs,
      matches: automataCount,
      sameResults: automataCount === naiveCount,
      repetitions,
    });
    setBenchmarkMessage("");
  };

  const reset = () => {
    setPatternInput(DEFAULT_PATTERN);
    setSequenceInput(DEFAULT_SEQUENCE);
    setAnalysis({ pattern: DEFAULT_PATTERN, sequence: DEFAULT_SEQUENCE, compiled: INITIAL_COMPILED });
    setSelectedMatch(0);
    setMessage("");
    setBenchmark(null);
    setBenchmarkMessage("");
  };

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true"><Dna /></div>
          <span className="brand-name">AutoMotif</span>
          <span className="brand-edition">FIELD LAB 01</span>
        </div>
        <div className="local-indicator"><span className="local-indicator__dot" /> LOCAL ANALYSIS</div>
      </header>

      <section className="intro-band">
        <div className="eyebrow"><span className="eyebrow__rule" /> THEORY OF COMPUTATION <span className="eyebrow__slash">/</span> DNA SEARCH</div>
        <div className="intro-row">
          <div>
            <h1>Trace every <em>match.</em></h1>
            <p className="intro-copy">Follow a DNA motif from regular expression to finite automaton, then watch it scan.</p>
          </div>
          <div className="scope-note"><span className="scope-note__mark"><CircleHelp /></span><span>Exact matching only<br /><strong>No mismatches or gaps</strong></span></div>
        </div>
      </section>

      <nav className="workspace-tabs" aria-label="Analysis views">
        <ViewTab active={view === "lab"} icon={<Workflow />} label="Automata lab" onClick={() => setView("lab")} />
        <ViewTab active={view === "restriction"} icon={<Scissors />} label="Restriction map" onClick={() => setView("restriction")} />
        <ViewTab active={view === "performance"} icon={<Gauge />} label="Speed comparison" onClick={() => setView("performance")} />
        <Button type="button" variant="ghost" size="sm" className="reset-button" onClick={reset} title="Reset examples" aria-label="Reset examples"><RotateCcw /></Button>
      </nav>

      <div className="workspace-grid">
        <aside className="input-rail">
          <div className="rail-heading"><div><span className="section-index">01</span><h2>Inputs</h2></div><span className="rail-status">READY</span></div>

          <label className="field-label" htmlFor="motif-pattern">Motif pattern</label>
          <div className="pattern-input-wrap"><ScanSearch aria-hidden="true" /><input id="motif-pattern" aria-label="Motif pattern" value={patternInput} onChange={(event) => setPatternInput(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") analyze(); }} spellCheck={false} autoCapitalize="characters" /></div>
          <p className="field-hint">DNA letters, sets <code>[AG]</code>, groups <code>( )</code>, and <code>| ? * +</code></p>

          <div className="sample-picks"><span className="micro-label">TRY A PATTERN</span><div className="sample-picks__row">{SAMPLES.map((sample) => <Button key={sample} type="button" variant="outline" size="sm" className="sample-chip" onClick={() => loadSample(sample)}>{sample}</Button>)}</div></div>

          <div className="rail-divider" />
          <div className="sequence-label-row"><label className="field-label" htmlFor="dna-sequence">DNA sequence</label><span className="base-count">{normalizeSequence(sequenceInput).length} bp</span></div>
          <Textarea id="dna-sequence" aria-label="DNA sequence" className="sequence-input" value={sequenceInput} onChange={(event) => setSequenceInput(event.target.value)} spellCheck={false} autoCapitalize="characters" />
          <p className="field-hint">Paste a sequence or FASTA record. Whitespace is ignored.</p>

          <Button type="button" size="lg" className="analyze-button" onClick={analyze}><Play />Run analysis<ArrowRight className="analyze-arrow" /></Button>
          {message && <p className="input-error" role="alert">{message}</p>}
          {!message && hasPendingChanges && <p className="pending-note">Inputs changed — run analysis to refresh results.</p>}

          <div className="rail-footer"><span className="rail-footer__icon"><Zap /></span><span><strong>DNA first</strong><br />Small to medium sequences</span></div>
        </aside>

        <section className="results-column" aria-live="polite">
          {view === "lab" && <AutomataLab analysis={analysis} scan={scan} selectedMatch={selectedMatch} onSelectMatch={setSelectedMatch} />}
          {view === "restriction" && <RestrictionMap sequence={analysis.sequence} selectedEnzymes={selectedEnzymes} setSelectedEnzymes={setSelectedEnzymes} />}
          {view === "performance" && <PerformanceView analysis={analysis} scanCount={scan.matches.length} benchmark={benchmark} message={benchmarkMessage} onRun={runBenchmark} />}
        </section>
      </div>
      <footer className="app-footer"><span>AutoMotif <span className="footer-separator">/</span> exact, explainable motif search</span><span>DNA alphabet · A C G T</span></footer>
    </main>
  );
}

function ViewTab({ active, icon, label, onClick }: { active: boolean; icon: React.ReactNode; label: string; onClick: () => void }) {
  return <Button type="button" variant="ghost" className={`workspace-tab${active ? " workspace-tab--active" : ""}`} aria-current={active ? "page" : undefined} onClick={onClick}>{icon}{label}</Button>;
}

function AutomataLab({ analysis, scan, selectedMatch, onSelectMatch }: { analysis: Analysis; scan: { matches: MotifMatch[]; trace: ScanStep[] }; selectedMatch: number; onSelectMatch: (index: number) => void }) {
  const selected = scan.matches[selectedMatch];
  const path = selected ? traceDfaPath(analysis.compiled.dfa, analysis.sequence, selected) : { states: [], edges: [] };
  const trace = selected ? scan.trace.slice(selected.start, selected.end) : [];
  const epsilonCount = analysis.compiled.nfa.states.reduce((count, state) => count + state.edges.filter((edge) => edge.epsilon).length, 0);

  return <>
    <div className="result-heading"><div><div className="section-kicker"><span className="section-index">02</span> AUTOMATON PIPELINE</div><h2>One pattern, <em>three machines.</em></h2></div><div className="pattern-stamp"><span>SCANNING FOR</span><code>{analysis.pattern}</code></div></div>

    <div className="pipeline-stats" aria-label="Automaton sizes">
      <StatBlock label="Thompson NFA" value={analysis.compiled.nfa.states.length} detail={`${epsilonCount} ε-transitions`} />
      <div className="pipeline-connector"><ArrowRight /></div>
      <StatBlock label="Subset DFA" value={analysis.compiled.subsetDfaStateCount} detail="deterministic states" />
      <div className="pipeline-connector"><ArrowRight /></div>
      <StatBlock label="Minimized DFA" value={analysis.compiled.dfa.states.length} detail="merged equivalent states" accent />
    </div>

    <section className="machine-section">
      <div className="section-title-row"><div><span className="micro-label">DETERMINISTIC FINITE AUTOMATON</span><h3>State transition map</h3></div><div className="diagram-legend"><span className="legend-dot legend-dot--start" />Start<span className="legend-dot legend-dot--accept" />Accept<span className="legend-dot legend-dot--path" />Selected path</div></div>
      <DfaDiagram dfa={analysis.compiled.dfa} activeStates={path.states} activeEdges={path.edges} />
      <div className="diagram-caption"><span>Each arrow consumes one DNA base.</span><span>Tap a match below to trace its path.</span></div>
    </section>

    <section className="scan-section">
      <div className="section-title-row"><div><span className="micro-label">SINGLE-PASS SEARCH</span><h3>Scan results <span className="count-pill">{scan.matches.length}</span></h3></div><div className="scan-meta"><Activity /> {analysis.sequence.length} bases scanned</div></div>
      {scan.matches.length === 0 ? <div className="empty-results"><ScanSearch /><p>No exact matches in this sequence.</p><span>Try another motif or sequence to see the automaton move.</span></div> : <>
        <div className="sequence-ruler" aria-label="Sequence with matching bases highlighted">{sequenceChunks(analysis.sequence, 10).map((chunk) => <div className="sequence-chunk" key={chunk.start}><span className="sequence-chunk__position">{chunk.start + 1}</span><div className="sequence-chunk__bases">{chunk.bases.split("").map((base, offset) => { const index = chunk.start + offset; const matched = scan.matches.some((match) => index >= match.start && index < match.end); return <span key={index} className={`sequence-base${matched ? " sequence-base--match" : ""}`}>{base}</span>; })}</div></div>)}</div>
        <div className="matches-list" aria-label="Motif matches">{scan.matches.slice(0, 100).map((match, index) => <Button key={`${match.start}-${match.end}`} type="button" variant="ghost" className={`match-row${selectedMatch === index ? " match-row--selected" : ""}`} aria-pressed={selectedMatch === index} onClick={() => onSelectMatch(index)}><span className="match-row__number">{String(index + 1).padStart(2, "0")}</span><code>{analysis.sequence.slice(match.start, match.end)}</code><span className="match-row__position">bp {match.start + 1}–{match.end}</span><ChevronRight /></Button>)}{scan.matches.length > 100 && <p className="match-overflow">Showing the first 100 of {scan.matches.length} exact matches.</p>}</div>
        {selected && <div className="trace-panel"><div className="trace-heading"><div><span className="micro-label">STEP-BY-STEP TRACE</span><h4>Match {selectedMatch + 1} <span>· bp {selected.start + 1}–{selected.end}</span></h4></div><span className="trace-accepted"><Check /> ACCEPTED</span></div><div className="trace-steps">{trace.map((step, index) => <div className={`trace-step${index === trace.length - 1 ? " trace-step--last" : ""}`} key={step.index}><span className="trace-step__index">{String(index + 1).padStart(2, "0")}</span><span className="trace-step__base">{step.base}</span><span className="trace-step__states">{step.activeStates.length} active NFA {step.activeStates.length === 1 ? "state" : "states"}</span><ArrowRight />{index === trace.length - 1 && <span className="trace-step__accept">accept</span>}</div>)}</div></div>}
      </>}
    </section>
    <p className="scope-footnote">This tool finds exact matches only. It does not allow mismatches, mutations or gaps.</p>
  </>;
}

function StatBlock({ label, value, detail, accent = false }: { label: string; value: number; detail: string; accent?: boolean }) {
  return <div className={`stat-block${accent ? " stat-block--accent" : ""}`}><span className="stat-block__label">{label}</span><strong>{value}</strong><span className="stat-block__detail">{detail}</span></div>;
}

function traceDfaPath(dfa: Dfa, sequence: string, match: MotifMatch): { states: number[]; edges: string[] } {
  const states = [dfa.start];
  const edges: string[] = [];
  let current = dfa.start;
  for (let index = match.start; index < match.end; index += 1) {
    const base = sequence[index] as DnaBase;
    const state = dfa.states[current];
    if (!state) break;
    const next = state.transitions[base];
    edges.push(`${current}-${next}`);
    states.push(next);
    current = next;
  }
  return { states, edges };
}

function DfaDiagram({ dfa, activeStates, activeEdges }: { dfa: Dfa; activeStates: number[]; activeEdges: string[] }) {
  const graph = layoutDfa(dfa);
  return <div className="diagram-scroll"><svg className="dfa-svg" viewBox={`0 0 ${graph.width} ${graph.height}`} role="img" aria-label="Minimized deterministic finite automaton diagram">
    <defs><marker id="dfa-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" className="dfa-arrowhead" /></marker></defs>
    {graph.edges.map((edge) => { const from = graph.positions.get(edge.from); const to = graph.positions.get(edge.to); if (!from || !to) return null; const edgeKey = `${edge.from}-${edge.to}`; const selected = activeEdges.includes(edgeKey); const path = edge.from === edge.to ? `M ${from.x - 9} ${from.y - 20} C ${from.x - 34} ${from.y - 73}, ${from.x + 34} ${from.y - 73}, ${from.x + 9} ${from.y - 20}` : `M ${from.x + 23} ${from.y} Q ${(from.x + to.x) / 2} ${Math.min(from.y, to.y) - (from.y === to.y ? 0 : 25)} ${to.x - 24} ${to.y}`; return <g key={edgeKey}><path d={path} className={`dfa-edge${selected ? " dfa-edge--active" : ""}`} markerEnd="url(#dfa-arrow)"/><text x={edge.from === edge.to ? from.x : (from.x + to.x) / 2} y={edge.from === edge.to ? from.y - 55 : (from.y + to.y) / 2 - 7} className={`dfa-edge-label${selected ? " dfa-edge-label--active" : ""}`}>{edge.labels.join(" ")}</text></g>; })}
    {dfa.states.map((state) => { const point = graph.positions.get(state.id); if (!point) return null; const selected = activeStates.includes(state.id); return <g key={state.id} className={`dfa-node${state.accepting ? " dfa-node--accept" : ""}${selected ? " dfa-node--active" : ""}`}><circle cx={point.x} cy={point.y} r="24" className="dfa-node__circle"/>{state.accepting && <circle cx={point.x} cy={point.y} r="19" className="dfa-node__inner"/>}<text x={point.x} y={point.y + 4} className="dfa-node__label">q{state.id}</text>{state.id === dfa.start && <text x={point.x} y={point.y + 43} className="dfa-node__tag">START</text>}{state.accepting && <text x={point.x} y={point.y + 43} className="dfa-node__tag">ACCEPT</text>}</g>; })}
    <path d={`M 15 ${graph.startY} L ${graph.startX - 29} ${graph.startY}`} className="dfa-start-arrow" markerEnd="url(#dfa-arrow)" />
  </svg></div>;
}

function layoutDfa(dfa: Dfa): { width: number; height: number; positions: Map<number, { x: number; y: number }>; edges: Array<{ from: number; to: number; labels: DnaBase[] }>; startX: number; startY: number } {
  const levels = new Map<number, number>([[dfa.start, 0]]);
  const queue = [dfa.start];
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const stateId = queue[cursor];
    if (stateId === undefined) continue;
    const state = dfa.states[stateId];
    if (!state) continue;
    for (const base of ["A", "C", "G", "T"] as const) {
      const next = state.transitions[base];
      if (!levels.has(next)) { levels.set(next, (levels.get(stateId) ?? 0) + 1); queue.push(next); }
    }
  }
  const columns = new Map<number, number[]>();
  for (const state of dfa.states) {
    const level = levels.get(state.id) ?? 0;
    const column = columns.get(level) ?? [];
    column.push(state.id);
    columns.set(level, column);
  }
  const maxLevel = Math.max(0, ...columns.keys());
  const maxRows = Math.max(1, ...[...columns.values()].map((column) => column.length));
  const width = Math.max(700, 160 + maxLevel * 100);
  const height = Math.max(250, 100 + maxRows * 76);
  const positions = new Map<number, { x: number; y: number }>();
  for (const [level, column] of columns) {
    column.forEach((stateId, row) => positions.set(stateId, { x: 65 + level * ((width - 130) / Math.max(1, maxLevel)), y: 58 + row * 76 + (height - 110 - maxRows * 76) / 2 }));
  }
  const edgesByKey = new Map<string, { from: number; to: number; labels: DnaBase[] }>();
  for (const state of dfa.states) for (const base of ["A", "C", "G", "T"] as const) {
    const to = state.transitions[base];
    const key = `${state.id}-${to}`;
    const edge = edgesByKey.get(key) ?? { from: state.id, to, labels: [] };
    edge.labels.push(base);
    edgesByKey.set(key, edge);
  }
  const start = positions.get(dfa.start) ?? { x: 65, y: height / 2 };
  return { width, height, positions, edges: [...edgesByKey.values()], startX: start.x, startY: start.y };
}

function sequenceChunks(sequence: string, size: number): Array<{ start: number; bases: string }> {
  const chunks: Array<{ start: number; bases: string }> = [];
  for (let start = 0; start < sequence.length; start += size) chunks.push({ start, bases: sequence.slice(start, start + size) });
  return chunks;
}

function RestrictionMap({ sequence, selectedEnzymes, setSelectedEnzymes }: { sequence: string; selectedEnzymes: string[]; setSelectedEnzymes: (ids: string[]) => void }) {
  const active = useMemo(() => RESTRICTION_ENZYMES.filter((enzyme) => selectedEnzymes.includes(enzyme.id)), [selectedEnzymes]);
  const hits = useMemo(() => scanRestrictionSites(sequence, active), [sequence, active]);
  const cuts = [...new Set(hits.map((hit) => hit.cutAt).filter((cut) => cut > 0 && cut < sequence.length))].sort((a, b) => a - b);
  const boundaries = [0, ...cuts, sequence.length];
  const fragments = boundaries.slice(1).map((end, index) => end - (boundaries[index] ?? 0));
  const cutSet = new Set(cuts);
  const toggleEnzyme = (id: string) => setSelectedEnzymes(selectedEnzymes.includes(id) ? selectedEnzymes.filter((item) => item !== id) : [...selectedEnzymes, id]);

  return <>
    <div className="result-heading"><div><div className="section-kicker"><span className="section-index">03</span> MULTI-MOTIF APPLICATION</div><h2>Restriction <em>digest.</em></h2></div><div className="pattern-stamp"><span>ALGORITHM</span><code>Aho–Corasick</code></div></div>
    <p className="view-intro">Search several enzyme recognition sites in one pass, mark their cut positions and calculate linear DNA fragments.</p>
    <section className="restriction-enzymes"><div className="section-title-row"><div><span className="micro-label">RECOGNITION SITES</span><h3>Enzyme panel <span className="count-pill">{active.length}</span></h3></div><span className="scan-meta"><Scissors /> {hits.length} site{hits.length === 1 ? "" : "s"}</span></div><div className="enzyme-grid">{RESTRICTION_ENZYMES.map((enzyme) => <label className={`enzyme-choice${selectedEnzymes.includes(enzyme.id) ? " enzyme-choice--checked" : ""}`} key={enzyme.id}><input type="checkbox" checked={selectedEnzymes.includes(enzyme.id)} onChange={() => toggleEnzyme(enzyme.id)} /><span className="enzyme-choice__check"><Check /></span><span className="enzyme-choice__details"><strong>{enzyme.name}</strong><code>{enzyme.recognition}</code></span><span className="enzyme-choice__length">{enzyme.sequence.length} bp</span></label>)}</div></section>
    <section className="restriction-map-section"><div className="section-title-row"><div><span className="micro-label">LINEAR SEQUENCE</span><h3>Cut map</h3></div><span className="scan-meta">{sequence.length} bp total</span></div><div className="restriction-sequence" aria-label="Sequence showing cut positions">{sequence.split("").map((base, index) => <span className={`restriction-base${cutSet.has(index + 1) ? " restriction-base--cut" : ""}`} key={index}>{base}</span>)}</div><div className="cut-key"><span className="cut-key__line" /> vertical marks show cut positions between bases</div></section>
    <section className="digest-bottom"><div className="digest-sites"><div className="section-title-row"><div><span className="micro-label">MATCHES</span><h3>Cut sites</h3></div></div>{hits.length === 0 ? <p className="muted-copy">No selected restriction sites found.</p> : <div className="site-list">{hits.map((hit, index) => <RestrictionSiteRow hit={hit} index={index} key={`${hit.enzyme.id}-${hit.start}`} />)}</div>}</div><div className="fragment-panel"><span className="micro-label">PREDICTED FRAGMENTS</span><div className="fragment-total">{fragments.length}<span> fragments</span></div><div className="fragment-list">{fragments.map((size, index) => <div className="fragment-row" key={`${index}-${size}`}><span>Fragment {String(index + 1).padStart(2, "0")}</span><strong>{size} bp</strong></div>)}</div><p className="fragment-note">Linear DNA; unique cut positions are counted once.</p></div></section>
  </>;
}

function RestrictionSiteRow({ hit, index }: { hit: RestrictionHit; index: number }) {
  return <div className="site-row"><span className="site-row__index">{String(index + 1).padStart(2, "0")}</span><span className="site-row__name">{hit.enzyme.name}<code>{hit.enzyme.sequence}</code></span><span className="site-row__position">bp {hit.start + 1}–{hit.end}</span><span className="site-row__cut">cut {hit.cutAt} bp</span></div>;
}

interface BenchmarkResult {
  automataMs: number;
  naiveMs: number;
  matches: number;
  sameResults: boolean;
  repetitions: number;
}

function PerformanceView({ analysis, scanCount, benchmark, message, onRun }: { analysis: Analysis; scanCount: number; benchmark: BenchmarkResult | null; message: string; onRun: () => void }) {
  const faster = benchmark ? Math.max(benchmark.automataMs, benchmark.naiveMs) / Math.max(0.001, Math.min(benchmark.automataMs, benchmark.naiveMs)) : 0;
  return <>
    <div className="result-heading"><div><div className="section-kicker"><span className="section-index">04</span> ALGORITHM CHECK</div><h2>Same answer, <em>different work.</em></h2></div><div className="pattern-stamp"><span>TEST MOTIF</span><code>{analysis.pattern}</code></div></div>
    <p className="view-intro">Compare the single-pass NFA scanner with a naive baseline that checks every candidate substring against the same regular expression.</p>
    <section className="benchmark-controls"><div className="benchmark-sequence"><span className="micro-label">CURRENT TEST DATA</span><strong>{analysis.sequence.length} <small>bp</small></strong><span>{scanCount} exact match{scanCount === 1 ? "" : "es"} · {analysis.pattern}</span></div><Button type="button" size="lg" className="benchmark-button" onClick={onRun}><Play />Run comparison</Button></section>
    {message && <p className="input-error benchmark-error" role="alert">{message}</p>}
    {benchmark ? <>
      <div className="benchmark-result"><div className="benchmark-result__heading"><div><span className="micro-label">MEAN ELAPSED TIME</span><h3>Measured on this page</h3></div><span className={`correctness${benchmark.sameResults ? " correctness--ok" : " correctness--bad"}`}>{benchmark.sameResults ? <Check /> : <CircleHelp />}{benchmark.sameResults ? "Results agree" : "Results differ"}</span></div><div className="timing-grid"><TimingBar label="Automata scan" detail="NFA simulation · single sequence pass" value={benchmark.automataMs} maximum={Math.max(benchmark.automataMs, benchmark.naiveMs)}/><TimingBar label="Naive baseline" detail="Test each possible substring" value={benchmark.naiveMs} maximum={Math.max(benchmark.automataMs, benchmark.naiveMs)}/></div><div className="benchmark-summary"><div><strong>{benchmark.matches}</strong><span>matches found by each method</span></div><div><strong>{formatTime(benchmark.automataMs)}</strong><span>automata average per run</span></div><div><strong>{benchmark.repetitions}</strong><span>timed repetitions</span></div></div>{faster > 1 && <p className="benchmark-observation">{faster.toFixed(1)}× faster in this run. Timing varies with sequence length, motif shape and the browser.</p>}</div>
    </> : <div className="benchmark-empty"><div className="benchmark-empty__icon"><Gauge /></div><div><h3>Run a local timing check</h3><p>Both methods use the same motif and sequence. Results are checked for agreement before timing is shown.</p></div><ArrowRight /></div>}
    <div className="benchmark-caveat"><span className="micro-label">READ THE RESULT FAIRLY</span><p>This compares a small, exact-search workload. It is not a genome-scale benchmark, and browser timing is illustrative rather than a universal performance claim.</p></div>
  </>;
}

function TimingBar({ label, detail, value, maximum }: { label: string; detail: string; value: number; maximum: number }) {
  const width = maximum > 0 ? Math.max(5, (value / maximum) * 100) : 5;
  return <div className="timing-row"><div className="timing-row__heading"><div><strong>{label}</strong><span>{detail}</span></div><code>{formatTime(value)}</code></div><div className="timing-track"><span className="timing-fill" style={{ width: `${width}%` }} /></div></div>;
}

function formatTime(milliseconds: number): string {
  if (milliseconds < 0.01) return `${(milliseconds * 1000).toFixed(1)} μs`;
  if (milliseconds < 1) return `${milliseconds.toFixed(2)} ms`;
  return `${milliseconds.toFixed(1)} ms`;
}