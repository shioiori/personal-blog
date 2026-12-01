const REPLACEMENTS: [RegExp, string][] = [
  [/^\/+|\/+$/g, ""],
  [/[.ˑ]/g, ""],
  [/͡/g, ""],
  [/:/g, "ː"],
  [/ɫ/g, "l"],
  [/ɹ/g, "r"],
  [/ɾ/g, "t̬"],
  [/ɛ/g, "e"],
  [/g/g, "ɡ"],
  [/\(r\)/g, ""],
  [/[()]/g, ""],
  [/ɝ(?!ː)/g, "ɝː"],
  [/ɜ(?!ː)/g, "ɜː"],
  [/ɑ(?!ː)/g, "ɑː"],
  [/ɔ(?![ːɪ])/g, "ɔː"],
  [/\s+/g, " "],
];

export function normalizeIpa(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const ipa = REPLACEMENTS.reduce((s, [re, to]) => s.replace(re, to), raw.trim()).trim();
  return ipa || null;
}

export function pickIpa(pronunciations?: { ipa?: string; audioUrl?: string }[]): string {
  const withIpa = (pronunciations ?? []).filter((p) => p.ipa);
  return (withIpa.find((p) => /-us\.mp3$/i.test(p.audioUrl ?? "")) ?? withIpa[0])?.ipa ?? "";
}
