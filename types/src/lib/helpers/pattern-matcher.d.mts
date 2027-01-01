/**
 * Compile a glob pattern into a matcher function.
 * Supports: * (any chars except .), ** (any number of segments, none included, when it is a whole segment: `payments.**`
 * matches `payments` itself, `**.charge` matches `charge`, `a.**.b` matches `a.b`; any chars including . inside a segment),
 * ? (single char),
 * {a,b} brace expansion, !pattern whole-pattern negation, and !(a|b) scoped exclusion —
 * a per-segment complement matching any single segment except the listed literal alternatives
 * (e.g. `admin.!(initialize)` matches `admin.start` but not `admin.initialize`).
 *
 * @param {string} pattern - Glob pattern
 * @param {object} [options={}] - Options
 * @param {Function} [options.onMaxDepth] - Called when brace expansion exceeds max depth.
 *   Should throw an error. If not provided, a SlothletError("BRACE_EXPANSION_MAX_DEPTH") is thrown.
 * @returns {function} Matcher function that takes a path and returns boolean
 * @example
 * const matcher = compilePattern("payments.**");
 * matcher("payments.charge"); // true
 * matcher("admin.users");     // false
 *
 * @example
 * compilePattern("payments.**")("payments"); // true
 */
export function compilePattern(pattern: string, options?: {
    onMaxDepth?: Function | undefined;
}): Function;
/**
 * Compile a pattern's reach: can the pattern match a path, something strictly beneath it, or everything
 * beneath it? Beside {@link compilePattern}, from the same parse — one place answers "can a rule reach this
 * path or anything beneath it" (#2379).
 *
 * - `matches(path)`: the matcher's own answer for the path.
 * - `beneath(path)`: can the pattern match something strictly beneath `path`? In doubt yes. The text asked is
 *   the path plus a dot, so the pattern must be able to take that dot and still have something left for the
 *   member beneath: after a dot or a `?` the asked text may stop (unless the piece is the row's last, or the
 *   next piece is a dot — only a path with an empty name would match), and everything from the first `**` on
 *   is free.
 * - `covers(path)`: does the pattern match everything beneath `path`? In doubt no: its last segment ends in
 *   `**`, no exclusion holds a dot, and what stands before the `**` plus its run matches the path's text.
 *
 * `{a,b}`: any alternative. `!pattern` whole: the negation matches what its pattern does not, so its reach is
 * the pattern's turned around — beneath what its pattern covers, covers what its pattern reaches beneath. An
 * unclosed `{` is the literal it is in the matcher; an alternative the expansion collapsed (`{}`) leaves an
 * empty segment, which contributes nothing.
 *
 * @param {string} pattern - Glob pattern.
 * @returns {{matches: function(string): boolean, beneath: function(string): boolean, covers: function(string): boolean}} The reach.
 * @example
 * compileReach("ns.deep").beneath("ns.deep");        // false — the pattern ends at the path
 * compileReach("ns.deep.x").beneath("ns.deep");      // true — a member beneath may be named `x`
 * compileReach("ns.deep?x").beneath("ns.deep");      // true — the `?` takes the dot after the path
 * compileReach("ns.**").covers("ns.deep");           // true
 */
export function compileReach(pattern: string): {
    matches: (arg0: string) => boolean;
    beneath: (arg0: string) => boolean;
    covers: (arg0: string) => boolean;
};
/**
 * The first segment of a path pattern that no api path can hold (`__proto__`, `constructor`, `prototype`), if any.
 * Braces are expanded and a leading whole-pattern `!` is read past, so `{a,constructor}.x` and `!*.prototype` are
 * found; globs (`*`, `**`, `?`) and the exclusion form `!(a|b)` never name one. `toString`, `valueOf` and the like are
 * ordinary api names and pass.
 * @param {string} pattern - Glob path pattern.
 * @returns {{ segment: string, index: number }|null} The offending segment and its index, or null when the pattern names none.
 * @example
 * unsafeSegmentOf("db.constructor"); // { segment: "constructor", index: 1 }
 * unsafeSegmentOf("db.toString"); // null
 * @package
 */
export function unsafeSegmentOf(pattern: string): {
    segment: string;
    index: number;
} | null;
/**
 * Expand brace patterns {a,b,c} into multiple patterns.
 * Supports nested braces with configurable depth limit.
 *
 * @param {string} pattern - Pattern with braces to expand
 * @param {number} [depth=0] - Current recursion depth
 * @param {number} [maxDepth=10] - Maximum nesting depth
 * @param {object} [options={}] - Options
 * @param {Function} [options.onMaxDepth] - Called when max depth exceeded. Should throw.
 * @returns {string[]} Array of expanded patterns
 * @example
 * expandBraces("{a,b}.path"); // ["a.path", "b.path"]
 */
export function expandBraces(pattern: string, depth?: number, maxDepth?: number, options?: {
    onMaxDepth?: Function | undefined;
}): string[];
/**
 * Split brace alternatives on commas, respecting nested braces.
 *
 * @param {string} content - Content inside braces
 * @returns {string[]} Array of alternatives
 * @example
 * splitBraceAlternatives("a,b,c"); // ["a", "b", "c"]
 */
export function splitBraceAlternatives(content: string): string[];
/**
 * One piece of a parsed pattern's row.
 *
 * - `src`: the piece's own regex, when it is not an exclusion group.
 * - `group`: the exclusion's escaped literal alternatives (`!(a|b)`); `end` closes its guard.
 * - `open`: the piece can take the dot that follows the path in a reach ask.
 * - `dot`: the piece is a path's dot, or a whole-segment `**` whose own form carries it.
 * - `rest`: only a `**` piece has it: the regex a longer path needs from here on.
 */
export type PatternAtom = {
    src?: string;
    group?: string[];
    open?: boolean;
    dot?: boolean;
    rest?: string;
};
//# sourceMappingURL=pattern-matcher.d.mts.map