/**
 * A text with its line starts.
 * @param {string} text - The text.
 * @returns {{text: string, starts: number[], names: null}} The source.
 * @internal
 */
export function asSource(text: string): {
    text: string;
    starts: number[];
    names: null;
};
/**
 * The names each export of a source is declared under in it, besides its own: the local a list names
 * (`export { t as a }`, a minifier's `export{t as a}`), the identifier `export default` or `module.exports =` is
 * given, the one `exports.a =` is assigned, and the ones a `module.exports = { a: t }` literal lists. Read from the
 * text by pattern, once per source; it only ever helps pick between places that hold the same function text.
 * @param {{text: string, names: Map<string, Set<string>>|null}} source - The source.
 * @returns {Map<string, Set<string>>} Export name to local names.
 * @private
 */
export function exportLocals(source: {
    text: string;
    names: Map<string, Set<string>> | null;
}): Map<string, Set<string>>;
/**
 * Whether a place a source holds a function's text is where one of some names is declared: assigned or given as a
 * property (`export const a =`, `exports.a =`, `a:`), named by the text itself (`function a(`, `class a`, a method
 * `a(`), or, for a default export, what `export default` or `module.exports =` is given.
 * @param {string} before - What precedes the place (see {@link placesIn}).
 * @param {string} own - The function's text.
 * @param {Set<string>} names - The names it may be declared under.
 * @returns {boolean} True when it is.
 * @internal
 */
export function declaredBy(before: string, own: string, names: Set<string>): boolean;
/**
 * The offset a line starts at.
 * @param {object} source - The source.
 * @param {number} line - The line, from 1.
 * @returns {number|undefined} The offset, or undefined past the last line.
 * @internal
 */
export function lineStart(source: object, line: number): number | undefined;
/**
 * The length of a source's text.
 * @param {object} source - The source.
 * @returns {number} The length.
 * @internal
 */
export function sourceLength(source: object): number;
/**
 * Whether an async function's text starts at an offset.
 * @param {object} source - The source.
 * @param {number} offset - The offset.
 * @returns {boolean} True when it does.
 * @internal
 */
export function asyncAt(source: object, offset: number): boolean;
/**
 * The names a source declares an export under: the export's own and the locals a list or assignment gives it.
 * @param {object} source - The source.
 * @param {string} exported - The export's name.
 * @returns {Set<string>} The names.
 * @internal
 */
export function declaredNames(source: object, exported: string): Set<string>;
/**
 * The places a source holds a function's text, each with what precedes it.
 * @param {object} source - The source.
 * @param {string} own - The function's text.
 * @returns {ReadonlyArray<{at: number, before: string}>} The places, first first.
 * @internal
 */
export function placesIn(source: object, own: string): ReadonlyArray<{
    at: number;
    before: string;
}>;
//# sourceMappingURL=script-source.d.mts.map