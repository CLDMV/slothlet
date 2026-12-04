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
//# sourceMappingURL=pattern-matcher.d.mts.map