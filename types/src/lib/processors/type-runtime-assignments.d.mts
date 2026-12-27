/**
 * Whether the last segment of `origin`'s export path is a member its module assigned onto the export at
 * runtime, which the export's declared type therefore does not describe (#975).
 * @param {{filePath: (string|null), exportPath: (string[]|null)}|null} origin - The member's module origin.
 * @param {Map<string, Map<string, Set<string>>|null>} cache - Per-generation scan cache (filePath → scan, or
 *   `null` when the file could not be read).
 * @param {{isCommonJSModule: function(string): boolean}|null} ownership - The instance's ownership records, for
 *   the CommonJS check.
 * @returns {boolean} True when the member is a runtime assignment.
 * @public
 *
 * @description
 * CommonJS leaves are never runtime-assigned in this sense: TypeScript expands `module.exports` with
 * every member its source assigns, so such a member IS part of the declared type and stays covered by
 * the export's reference.
 *
 * @example
 * isRuntimeAssigned({ filePath: "/abs/api/conf.mjs", exportPath: ["settings", "b"] }, new Map(), ownership); // true
 */
export function isRuntimeAssigned(origin: {
    filePath: (string | null);
    exportPath: (string[] | null);
} | null, cache: Map<string, Map<string, Set<string>> | null>, ownership: {
    isCommonJSModule: (arg0: string) => boolean;
} | null): boolean;
//# sourceMappingURL=type-runtime-assignments.d.mts.map