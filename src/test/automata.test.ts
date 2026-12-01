import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";

import {
  RESTRICTION_ENZYMES,
  compileMotif,
  naiveRegexMatches,
  normalizeSequence,
  scanMotif,
  scanRestrictionSites,
} from "@/lib/automata";

describe("finite-automata motif search", () => {
  it("supports DNA sets, concatenation and the one-or-more operator", () => {
    const compiled = compileMotif("A[CG]T+");
    const result = scanMotif(compiled.nfa, "AACTTTAGTTGAT");

    expect(result.matches).toEqual([
      { start: 1, end: 4 },
      { start: 1, end: 5 },
      { start: 1, end: 6 },
      { start: 6, end: 9 },
      { start: 6, end: 10 },
    ]);
  });

  it("agrees with the native regular-expression baseline for supported syntax", () => {
    const pattern = "(GA|CT)[AT]?";
    const sequence = "GAACTATCGA";
    const compiled = compileMotif(pattern);
    const automata = scanMotif(compiled.nfa, sequence).matches;
    const pythonReference = JSON.parse(
      execFileSync(
        "python3",
        [
          "-c",
          "import json,re,sys; d=json.load(sys.stdin); p=d['pattern']; s=d['sequence']; print(json.dumps([{'start':i,'end':j} for i in range(len(s)) for j in range(i+1,len(s)+1) if re.fullmatch(p,s[i:j])]))",
        ],
        { input: JSON.stringify({ pattern, sequence }), encoding: "utf8" },
      ),
    ) as Array<{ start: number; end: number }>;

    expect(automata).toEqual(naiveRegexMatches(pattern, sequence));
    expect(automata).toEqual(pythonReference);
  });

  it("minimizes equivalent DFA states while retaining a rejecting sink", () => {
    const compiled = compileMotif("A*");

    expect(compiled.subsetDfaStateCount).toBe(3);
    expect(compiled.dfa.states).toHaveLength(2);
    expect(compiled.dfa.states.filter((state) => state.accepting)).toHaveLength(1);
    expect(compiled.dfa.states[compiled.dfa.start]?.transitions.A).toBe(compiled.dfa.start);
  });

  it("normalizes FASTA headers and whitespace before scanning", () => {
    expect(normalizeSequence(">sample one\n gaat\ntc \n")).toBe("GAATTC");
  });
});

describe("Aho–Corasick restriction-site search", () => {
  it("finds multiple enzyme sites in one pass and returns linear fragment sizes", () => {
    const enzymes = RESTRICTION_ENZYMES.filter((enzyme) => enzyme.id === "ecori" || enzyme.id === "bamhi");
    const hits = scanRestrictionSites("TTGAATTCCGGATCCT", enzymes);
    const cuts = [...new Set(hits.map((hit) => hit.cutAt))].sort((a, b) => a - b);
    const boundaries = [0, ...cuts, 16];
    const fragments = boundaries.slice(1).map((end, index) => end - (boundaries[index] ?? 0));

    expect(hits.map((hit) => [hit.enzyme.name, hit.start, hit.end, hit.cutAt])).toEqual([
      ["EcoRI", 2, 8, 3],
      ["BamHI", 9, 15, 10],
    ]);
    expect(fragments).toEqual([3, 7, 6]);
  });
});