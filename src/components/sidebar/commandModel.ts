export interface FuzzyMatchResult {
  path: string;
  score: number;
}

export interface ShellCommand {
  id: string;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  run: () => void | Promise<void>;
}

function scoreSubsequence(query: string, target: string): number | null {
  let qi = 0;
  let score = 0;
  let consecutive = 0;
  for (let ti = 0; ti < target.length && qi < query.length; ti++) {
    if (target[ti] === query[qi]) {
      qi++;
      consecutive++;
      score += 10 + consecutive * 5;
      if (ti === 0 || target[ti - 1] === "/" || target[ti - 1] === "-" || target[ti - 1] === "_") {
        score += 8;
      }
    } else {
      consecutive = 0;
    }
  }
  return qi === query.length ? score - target.length * 0.1 : null;
}

/** Case-insensitive subsequence fuzzy matching prioritizing filename matches. */
export function fuzzyMatchPaths(query: string, paths: readonly string[]): FuzzyMatchResult[] {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return [...paths]
      .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))
      .map((path) => ({ path, score: 0 }));
  }

  const results: FuzzyMatchResult[] = [];
  for (const path of paths) {
    const fileName = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
    const fileScore = scoreSubsequence(needle, fileName);
    const fullScore = scoreSubsequence(needle, path.toLowerCase());
    if (fileScore === null && fullScore === null) continue;
    const score = fileScore !== null ? fileScore + 40 : fullScore!;
    results.push({ path, score });
  }
  return results.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
}

/** Filters shell commands by label or id. */
export function filterCommands(
  query: string,
  commands: readonly ShellCommand[],
): ShellCommand[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...commands];
  return commands.filter(
    (cmd) => cmd.label.toLowerCase().includes(needle) || cmd.id.toLowerCase().includes(needle),
  );
}
