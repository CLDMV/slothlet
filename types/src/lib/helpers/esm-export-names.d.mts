/**
 * Scan ES module source for its exports.
 * @param {string} source - The module source.
 * @returns {{names: Map<string, "fixed"|"callable"|"live">, stars: string[]}} Each export name with its kind,
 *   and the specifiers of its `export * from` statements.
 * @internal
 * @example
 * scanModuleExports("export let n = 0; export function f() {}").names; // Map { "n" => "live", "f" => "fixed" }
 */
export function scanModuleExports(source: string): {
    names: Map<string, "fixed" | "callable" | "live">;
    stars: string[];
};
/**
 * The exports an importer sees for an ES module: the scan of the file plus, recursively, what each
 * `export * from` re-exports (never its `default`). A name the module declares itself wins over a star's.
 * @param {string} filePath - Absolute path of the module.
 * @param {string} source - Its source text.
 * @param {object} io - File access.
 * @param {(file: string) => string} io.readFile - Read a file as UTF-8.
 * @param {(specifier: string, fromFile: string) => string} io.resolve - Resolve a specifier from a file to an
 *   absolute path (throws when it cannot).
 * @returns {Map<string, "fixed"|"callable"|"live">} Export names and kinds.
 * @internal
 * @example
 * moduleExportNames("/app/api/math.mjs", source, { readFile, resolve }); // Map { "add" => "fixed" }
 */
export function moduleExportNames(filePath: string, source: string, io: {
    readFile: (file: string) => string;
    resolve: (specifier: string, fromFile: string) => string;
}): Map<string, "fixed" | "callable" | "live">;
//# sourceMappingURL=esm-export-names.d.mts.map