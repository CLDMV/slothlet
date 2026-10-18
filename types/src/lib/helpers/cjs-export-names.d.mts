/**
 * Index just past the string literal starting at `start` (a `'` or `"`).
 * @param {string} src - Source text.
 * @param {number} start - Index of the opening quote.
 * @returns {number} Index after the closing quote (or the end of the text).
 * @internal
 */
export function skipString(src: string, start: number): number;
/**
 * Replace every comment with spaces, keeping strings, template literals and regular expressions
 * intact (so a `//` or `/*` inside them is not mistaken for a comment). Line breaks are preserved.
 * @param {string} src - Source text.
 * @returns {string} The source without comments.
 * @internal
 */
export function stripComments(src: string): string;
/**
 * Decode the body of a quoted JavaScript string literal (without its quotes), the way the language
 * does: `\n`-style escapes, `\xHH`, `\uHHHH`, `\u{H…}`, line continuations, and any other escaped
 * character standing for itself (`\\`, `\'`, `\"`). A malformed `\x` / `\u` escape is a syntax
 * error in JavaScript, so such a body is returned undecoded.
 * @param {string} body - The text between the quotes.
 * @returns {string} The decoded string, or the raw body when it holds a malformed escape.
 * @internal
 */
export function decodeStringBody(body: string): string;
/**
 * Index just past a bracketed or quoted construct starting at `start`, or past one other character.
 * @param {string} src - Comment-free source.
 * @param {number} start - Index of the construct.
 * @returns {number} Index after it.
 * @internal
 */
export function skipBalanced(src: string, start: number): number;
/**
 * Scan CommonJS source for its named exports and re-exported specifiers.
 * @param {string} source - The module source.
 * @returns {{ names: Set<string>, reexports: string[] }} Names it assigns, and the specifiers whose
 *   exports it re-exports.
 * @internal
 * @example
 * scanCommonJSExports('exports.a = 1; module.exports.b = 2;').names; // Set { "a", "b" }
 */
export function scanCommonJSExports(source: string): {
    names: Set<string>;
    reexports: string[];
};
/**
 * The named exports an ESM importer sees for a CommonJS file: the scan of the file plus, recursively,
 * the names of every CommonJS file it re-exports. `default` is excluded (it is always
 * `module.exports`), as are names that are not well-formed strings.
 * @param {string} filePath - Absolute path of the CommonJS file.
 * @param {string} source - Its source text.
 * @param {object} io - File access.
 * @param {(file: string) => string} io.readFile - Read a file as UTF-8.
 * @param {(specifier: string, fromFile: string) => string} io.resolve - Resolve a require() specifier
 *   from a file to an absolute path (throws when it cannot).
 * @returns {string[]} The export names, in discovery order.
 * @internal
 * @example
 * commonJSExportNames("/app/lib/h.cjs", source, { readFile, resolve }); // ["bump", "label"]
 */
export function commonJSExportNames(filePath: string, source: string, io: {
    readFile: (file: string) => string;
    resolve: (specifier: string, fromFile: string) => string;
}): string[];
//# sourceMappingURL=cjs-export-names.d.mts.map