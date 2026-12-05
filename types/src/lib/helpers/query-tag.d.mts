/**
 * The tag for a value (a moduleID, an api file's path): the parameter's value as a URLSearchParams lookup returns it.
 * Set it with URLSearchParams, which escapes it once more, or write {@link queryTagInURL} into a URL by hand.
 * @param {string} value - The value.
 * @returns {string} The tag.
 * @example
 * queryTag("@scope/pkg"); // "%40scope%2Fpkg"
 */
export function queryTag(value: string): string;
/**
 * The tag as it is written into a URL's query by hand: escaped twice, so a decode of the whole URL leaves no `/`.
 * @param {string} value - The value.
 * @returns {string} The query value.
 * @example
 * queryTagInURL("@scope/pkg"); // "%2540scope%252Fpkg"
 */
export function queryTagInURL(value: string): string;
/**
 * The value a tag names. A tag that is not well formed names its value only as spelled.
 * @param {string|null|undefined} tag - The tag (the parameter's value, decoded once).
 * @returns {string|null} The value, or null for no tag.
 * @example
 * fromQueryTag("%40scope%2Fpkg"); // "@scope/pkg"
 */
export function fromQueryTag(tag: string | null | undefined): string | null;
//# sourceMappingURL=query-tag.d.mts.map