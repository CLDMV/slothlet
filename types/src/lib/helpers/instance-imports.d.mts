/**
 * Mark a copy of a leaf as being loaded by the api, or done (#626): a vite shim of it served meanwhile does not wait
 * for it, which in an import cycle would wait for itself.
 * @param {string} instanceID - The instance.
 * @param {string} url - The copy's URL.
 * @param {boolean} loading - Whether the load starts (true) or ended (false).
 * @returns {void}
 * @internal
 * @example
 * markLeafLoading("abc", "file:///app/api/a.mjs?slothlet_instance=abc", true);
 */
export function markLeafLoading(instanceID: string, url: string, loading: boolean): void;
/**
 * Whether a specifier names a file relative to (or absolute from) its importer, as opposed to a
 * bare package/builtin/subpath-import specifier.
 * @param {string} specifier - The import/require specifier as written.
 * @returns {boolean} True for `./`, `../`, `/` and `file:` specifiers.
 * @internal
 * @example
 * isFileSpecifier("../lib/state.mjs"); // true
 * isFileSpecifier("@cldmv/slothlet/runtime"); // false
 */
export function isFileSpecifier(specifier: string): boolean;
/**
 * Whether a module resolved at `child` (imported from `parent`) belongs to the importing leaf's
 * per-instance graph. Slothlet's own files are always shared. A file inside a `node_modules`
 * package is per instance only when the importer lives in that same package — a slothlet plugin
 * installed as a dependency keeps its own helpers per instance, while a relative path that
 * reaches into some other package does not duplicate that package.
 * @param {string} child - Resolved child (`file:` URL, path or vite id).
 * @param {string} parent - The importer (`file:` URL, path or vite id).
 * @returns {boolean} True when the child should carry the parent's instance query.
 * @internal
 * @example
 * isInstanceScopedFile("/app/lib/state.mjs", "/app/api/tally.mjs"); // true
 * isInstanceScopedFile("/app/node_modules/x/index.js", "/app/api/tally.mjs"); // false
 */
export function isInstanceScopedFile(child: string, parent: string): boolean;
/**
 * Copy the slothlet instance query from `parent` onto `child` when the import belongs to the
 * leaf's per-instance graph; otherwise return `child` unchanged. Works on `file:` URLs (Node) and
 * on vite ids (absolute paths with an optional query) alike.
 * @param {string} specifier - The specifier as written in the importer.
 * @param {string|undefined} parent - The importer's URL or id.
 * @param {string} child - The resolved child URL or id.
 * @returns {string} `child`, with the instance query appended when it applies.
 * @internal
 * @example
 * propagateInstanceQuery("../lib/state.mjs", "file:///app/api/tally.mjs?slothlet_instance=a", "file:///app/lib/state.mjs");
 * // → "file:///app/lib/state.mjs?slothlet_instance=a"
 */
export function propagateInstanceQuery(specifier: string, parent: string | undefined, child: string): string;
/**
 * The query parameters of a URL or vite id, parsed (values decoded); empty when it has no query. Every
 * reading of slothlet's own parameters (`slothlet_instance`, `slothlet_importer`, …) goes through this rather
 * than matching text, so another parameter of the same id, or one whose name merely ends the same way, is
 * never taken for one of them.
 * @param {string} ref - URL or id.
 * @returns {URLSearchParams} Its parameters.
 * @internal
 * @example
 * queryParams("/app/a.mjs?v=1&slothlet_instance=abc").get("slothlet_instance"); // "abc"
 */
export function queryParams(ref: string): URLSearchParams;
/**
 * Run a CommonJS file through an instance's private CommonJS cache (#518, #534) and return its
 * `module.exports`.
 *
 * Node's `require.cache` is keyed on the file path alone, so the instance-scoped files the require
 * reaches (see {@link isInstanceScopedFile} — the file itself and its relative helpers, never
 * `node_modules` packages or slothlet's own files) are kept in a private cache per instance ID and
 * swapped into `require.cache` only for the duration of this synchronous require: global entries for
 * those files are set aside and restored afterwards, so neither the host's copies nor another
 * instance's copies are ever served, and `require.cache` does not grow. The cache is shared by every
 * leaf and mount of the instance and kept across partial reloads; a full reload rotates the instance
 * ID and so starts a fresh one ({@link releaseInstanceScope} drops the old one).
 *
 * While the require runs, the scope is active: a relative `require()` of an ES module from a file of
 * the scope is served the instance's copy of that module (the resolve and load hooks of
 * {@link installInstanceImportHooks}).
 * @param {string} filePath - Absolute path of the CommonJS file.
 * @param {string} instanceID - The instance whose copies are served.
 * @param {object} [options] - Options.
 * @param {boolean} [options.fresh=false] - Evaluate the file itself anew instead of serving (and
 *   keeping) the instance's copy of it — how a leaf is loaded, so a partial reload re-runs it.
 * @returns {*} The file's `module.exports`.
 * @internal
 * @example
 * const exports = requireInInstance("/app/api/counter.cjs", "inst-a", { fresh: true });
 */
export function requireInInstance(filePath: string, instanceID: string, { fresh }?: {
    fresh?: boolean | undefined;
}): any;
/**
 * The import graph of an instance's own code: for each file a leaf of the instance reached through an
 * import or require that carries the instance (#601 review), the files that import it. The live runtime
 * walks it upwards to tell which leaves a stack frame's code belongs to.
 * @param {string} instanceID - The instance ID.
 * @returns {Map<string, Set<string>>|null} Importers by imported file (forward-slash paths), or null.
 * @internal
 * @example
 * instanceImporters("inst-a")?.get("/app/lib/state.mjs"); // Set { "/app/api/tally.mjs" }
 */
export function instanceImporters(instanceID: string): Map<string, Set<string>> | null;
/**
 * The files of an instance's CommonJS code (#534): its CommonJS leaves and the helpers they required.
 * They run under their plain path, with no import query, so the live runtime looks a stack frame up
 * here to tell the instance's code from the host's (#601 review).
 * @param {string} instanceID - The instance ID.
 * @returns {string[]} Absolute paths, as Node's require cache keys them.
 * @internal
 * @example
 * instanceCommonJSFiles("inst-a"); // ["/app/lib/state.cjs"]
 */
export function instanceCommonJSFiles(instanceID: string): string[];
/**
 * What a reader can key what it derived from {@link instanceCommonJSFiles} on (#601 review): an object
 * the instance's CommonJS state lives in, dropped by {@link releaseInstanceScope}, and how many files
 * the instance has. Files are only ever added while the instance lives, so an equal count means the same
 * files.
 * @param {string} instanceID - The instance ID.
 * @returns {{key: object, count: number}|null} The key and file count, or null when it has none.
 * @internal
 * @example
 * instanceCommonJSVersion("inst-a"); // { key: Set {…}, count: 3 }
 */
export function instanceCommonJSVersion(instanceID: string): {
    key: object;
    count: number;
} | null;
/**
 * Drop an instance's private CommonJS copies (#534): on shutdown, and for the old instance ID on a
 * full reload. Its ES module copies stay in Node's module cache (which has no eviction) but are no
 * longer reachable from a live instance.
 * @param {string|null|undefined} instanceID - The instance ID.
 * @returns {void}
 * @internal
 * @example
 * releaseInstanceScope(oldInstanceID);
 */
export function releaseInstanceScope(instanceID: string | null | undefined): void;
/**
 * A file's real path (symbolic links resolved), forward-slash, without query or hash. A path that does not
 * exist on disk is returned as it is.
 * @param {string} ref - A `file:` URL, path or vite id (a vite `/@fs/` prefix is dropped).
 * @returns {string} The real path.
 * @internal
 * @example
 * realSlashPath("file:///link/api/math.mjs?slothlet_instance=a"); // "/real/api/math.mjs"
 */
export function realSlashPath(ref: string): string;
/**
 * Tell the hooks which files of an instance are leaves (#626), so another file of the instance importing one
 * is served its shim. Called for each scan of a directory the api is built from — the base and each
 * `api.slothlet.api.add()` mount — before any of its files load; a later scan of the same file (a second
 * mount, a partial reload) replaces its URL. Files are keyed by their real path.
 * @param {string} instanceID - The instance.
 * @param {Iterable<[string, string]>} files - `[filePath, url]`: each leaf's absolute path and the URL the api
 *   imports it from (`file:` URL with the instance's `slothlet_instance`/`module`/`_reload` query and the copy's
 *   random `slothlet_leaf` mark).
 * @param {{gate: Function, fail: Function, callerFile?: Function, load?: Function}} handlers - See {@link LeafRegistry}.
 * @returns {void}
 * @internal
 * @example
 * registerLeafFiles("inst-a", [["/app/api/math.mjs", "file:///app/api/math.mjs?slothlet_instance=inst-a&module=base"]], handlers);
 */
export function registerLeafFiles(instanceID: string, files: Iterable<[string, string]>, handlers: {
    gate: Function;
    fail: Function;
    callerFile?: Function;
    load?: Function;
}): void;
/**
 * Record the namespace the api loaded a leaf's URL as (#626), so a shim of the leaf served afterwards takes its
 * export names from the module itself as well as from a scan of its source.
 * @param {string} instanceID - The instance.
 * @param {string} url - The URL the leaf was imported from.
 * @param {object} namespace - Its module namespace.
 * @returns {void}
 * @internal
 * @example
 * recordLeafNamespace("inst-a", url, await import(url));
 */
export function recordLeafNamespace(instanceID: string, url: string, namespace: object): void;
/**
 * The api's side of {@link leafCommonJS} (#626): a CommonJS leaf a shim evaluated before the api loaded it is
 * taken over by the api's first load of it rather than evaluated again; any other load is recorded as the copy
 * shims read from.
 * @param {string} instanceID - The instance.
 * @param {string} filePath - The leaf's absolute path.
 * @param {() => *} load - Evaluates the leaf anew and returns its `module.exports`.
 * @param {boolean} [fresh=false] - A reload: always evaluate anew.
 * @returns {*} The `module.exports` the api uses.
 * @internal
 * @example
 * const exports = adoptLeafCommonJS(id, file, () => requireInInstance(file, id, { fresh: true }), false);
 */
export function adoptLeafCommonJS(instanceID: string, filePath: string, load: () => any, fresh?: boolean): any;
/**
 * Whether an instance has a file as a leaf (#626).
 * @param {string} instanceID - The instance.
 * @param {string} file - The file (`file:` URL or path).
 * @returns {boolean} True for a leaf.
 * @internal
 * @example
 * isLeafFile("inst-a", "/app/api/math.mjs"); // true
 */
export function isLeafFile(instanceID: string, file: string): boolean;
/**
 * Whether a value an importer takes from a leaf is gated by the leaf's shim (#626): any function or object.
 * Only primitives — which can hold no code — pass as they are.
 * @param {*} value - The exported value.
 * @returns {boolean} True when the shim replaces it.
 * @internal
 * @example
 * isGatedLeafExport({ n: 1 }); // true
 * isGatedLeafExport(42); // false
 */
export function isGatedLeafExport(value: any): boolean;
/**
 * Source of the ES module that stands in for a CommonJS helper imported by an instance (#534): it
 * runs the file through the instance's private CommonJS cache and exports what Node's own
 * ESM-to-CommonJS import exports — `default` (`module.exports`), `"module.exports"`, and the named
 * exports found by a static scan of the source, read from `module.exports` once it has run.
 * @param {string} filePath - Absolute path of the CommonJS file.
 * @param {string} instanceID - The instance ID.
 * @param {string|null|undefined|Uint8Array} source - Its source, when the loader already read it.
 * @param {string|null} [gate=null] - For a leaf's shim (#626): a statement declaring `g`, the gate its
 *   `module.exports` and each named export is passed through.
 * @returns {string} The wrapper's ES module source.
 * @internal
 * @example
 * commonJSWrapperSource("/app/lib/state.cjs", "inst-a", null);
 */
export function commonJSWrapperSource(filePath: string, instanceID: string, source: string | null | undefined | Uint8Array, claim?: null): string;
/**
 * Register the resolve and load hooks with Node, once per process (idempotent across slothlet copies).
 * The resolve hook copies a leaf's instance query onto its relative imports and marks relative
 * `require()`s made inside an instance scope; the load hook serves the cross-module-system cases
 * (#534) and passes every unmarked URL straight through.
 * Uses the synchronous in-thread `module.registerHooks()` (Node >= 22.15 / 23.5, slothlet's engines
 * floor). The off-thread `module.register()` is deliberately not used: it adds a cross-thread round
 * trip to every import in the process and reorders module evaluation enough to break leaves that
 * start a fire-and-forget runtime import. A host without `registerHooks()` is left untouched.
 * @param {object} nodeModule - The `node:module` namespace.
 * @param {object} [registry=globalThis] - Where the process-wide "registered" flag lives; the global
 *   object in production, so every slothlet copy in the process sees one registration.
 * @returns {boolean} True when a hook is (now or already) registered.
 * @internal
 * @example
 * installInstanceImportHooks(await import("node:module"));
 */
export function installInstanceImportHooks(nodeModule: object, registry?: object): boolean;
/**
 * Whether Node loads a file as CommonJS, decided the way Node decides it: `.cjs` always; `.js` by the
 * nearest `package.json` `type` (the first one found ends the walk), and with no `type` by syntax
 * detection (the source compiles as a CommonJS function body). Used by the vite plugin, which sees
 * file ids rather than Node's resolved formats.
 * @param {string} filePath - Absolute file path.
 * @returns {boolean} True when the file is CommonJS.
 * @internal
 * @example
 * isCommonJSFile("/app/lib/state.cjs"); // true
 */
export function isCommonJSFile(filePath: string): boolean;
/**
 * Source of the shim the vite plugin serves for an import of an instance file by another file of the instance
 * (#626). The plugin runs in vite's server, which cannot tell a leaf from a helper — the instance that knows
 * lives in the process running the modules — so the shim decides there, when it runs: a leaf is imported from
 * the URL the api runs it from and its exports go through the instance's gate; any other file is imported as
 * the per-instance copy the import would otherwise have resolved to, and its exports pass through unchanged.
 *
 * A vite module reads another's exports as properties of an exports object at the moment of use rather than as
 * bindings fixed at link time, so the shim defines one getter per export of the module it imported: the names
 * are exactly the module's, every binding stays live, and a reassigned function is gated as it is read.
 * @param {string} id - The shim id (the child's id plus the importer parameter).
 * @returns {string} The shim's code.
 * @internal
 * @example
 * viteLeafShimSource("/app/api/db/query.mjs?slothlet_instance=a&slothlet_importer=%2Fapp%2Fapi%2Freport.mjs");
 */
export function viteLeafShimSource(id: string): string;
/**
 * The shim id the vite plugin resolves an import to (#626), or null. Every import of a script file by a module
 * that carries an instance is shimmed — the plugin runs in vite's server, which cannot tell a leaf from a
 * helper, so the shim decides at runtime. Decided from the importer: the child's own slothlet parameters are
 * dropped and the importer's instance applies. Not shimmed: a file importing itself, and a shim's import of the
 * module it stands for (an importer carrying the importer parameter whose file is the child).
 * @param {string} importer - The importer's id.
 * @param {string} id - The resolved child id.
 * @param {boolean} [shared=false] - The child's fallback is its shared copy, not the instance's.
 * @returns {string|null} The shim id.
 * @internal
 * @example
 * viteShimId("/app/api/report.mjs?slothlet_instance=a", "/app/api/db/query.mjs");
 */
export function viteShimId(importer: string, id: string, shared?: boolean): string | null;
/**
 * The specifier a vite module's dynamic `import()` is given (#626): for a relative, absolute or `file:`
 * specifier naming a leaf of the importer's instance, the shim id this importer is served for it; anything else
 * unchanged. Runs in the process running the module, where the instance's leaves are known.
 * @param {*} specifier - What the module passed to `import()`.
 * @param {string} importer - The module's vite id.
 * @returns {*} The specifier to import.
 * @internal
 * @example
 * viteLeafImportSpecifier("../db/query.mjs?module=x", "/app/api/report.mjs?slothlet_instance=a");
 */
export function viteLeafImportSpecifier(specifier: any, importer: string): any;
/**
 * The hooks of slothlet's vite plugin (#518, #534, #626): the per-instance helper rule and the leaf shims
 * inside a vite module graph — for leaves loaded through vite (under vitest, or a consumer's `import` hook),
 * where Node's loader hooks never see a leaf's imports. The plugin itself ships as `@cldmv/slothlet-vite`;
 * {@link slothletInstanceImports} is the deprecated in-core alias. Both are these hooks under a name.
 *
 * - `resolveId` copies the importer's instance query onto a relative or `file:` import, and serves an import
 *   of an instance script file by another file of the instance the leaf shim ({@link viteLeafShimSource}).
 * - `transform` records each instance module's imports in the process that runs it.
 * - `load` serves the leaf shims, and loads a CommonJS helper imported under an instance id (#534) as the same
 *   ES module wrapper the Node load hook generates, so the file runs through the instance's private CommonJS
 *   cache in the process running the modules.
 * @returns {{resolveId: Function, transform: object, load: Function}} The hooks, to spread into a vite plugin.
 * @internal
 * @example
 * const plugin = { name: "slothlet-vite", enforce: "pre", ...instanceImportsPluginHooks() };
 */
export function instanceImportsPluginHooks(): {
    resolveId: Function;
    transform: object;
    load: Function;
};
/**
 * Vite plugin applying slothlet's instance rules inside a vite module graph — the same hooks as the
 * `@cldmv/slothlet-vite` plugin ({@link instanceImportsPluginHooks}).
 * @deprecated Install `@cldmv/slothlet-vite` and use its default export instead; this alias stays for
 *   compatibility.
 * @returns {object} A vite plugin (`name`, `enforce`, `resolveId`, `transform`, `load`).
 * @public
 * @example
 * // vitest.config.mjs
 * import { slothletInstanceImports } from "@cldmv/slothlet/helpers/instance-imports";
 * export default defineConfig({ plugins: [slothletInstanceImports()] });
 */
export function slothletInstanceImports(): object;
/**
 * Query parameters copied from a leaf onto its helpers: the instance only. The leaf's `module`
 * (mount) and `_reload` (partial-reload stamp) parameters are deliberately NOT copied — a helper is
 * one copy per instance, shared by every mount and kept across partial reloads; a full reload
 * rotates the instance ID and so yields a fresh copy.
 * @type {ReadonlyArray<string>}
 * @internal
 */
export const INSTANCE_QUERY_KEYS: ReadonlyArray<string>;
/**
 * The query parameter carrying the random mark of the copy the api imports a leaf from (#626). Never carried to a
 * leaf's own imports, so no module can build the URL of the api's copy from its own.
 * @type {string}
 * @internal
 */
export const LEAF_COPY_PARAM: string;
/**
 * Process-wide instance-import state.
 */
export type InstanceImportState = {
    /**
     * - Per instance ID: the private CommonJS module
     * copies of that instance, by filename.
     */
    scopes: Map<string, Map<string, object>>;
    /**
     * - The scope a synchronous
     * {@link requireInInstance} is running in (`anchor` is the file it required), else null.
     */
    active: {
        instanceID: string;
        anchor: string;
    } | null;
    /**
     * - Entry point of the ESM wrapper
     * generated for a CommonJS helper.
     */
    requireCJS: (filePath: string, instanceID: string) => any;
    /**
     * - Entry point of the CommonJS stub generated for a
     * `require()` of an ES module.
     */
    requireESM: (url: string) => any;
    /**
     * - Per instance ID: for each file of the
     * instance's import graph, the files that import it (forward-slash paths). Created on first use, so a
     * state object made by an older slothlet copy gains it too.
     */
    graphs?: Map<string, Map<string, Set<string>>> | undefined;
    /**
     * - Per instance ID: the CommonJS leaves it loaded, which its
     * private cache does not keep (each load evaluates the leaf anew). Created on first use.
     */
    leaves?: Map<string, Set<string>> | undefined;
    /**
     * - Records a
     * module's imports; called by the registration the vite plugin appends to each instance module.
     */
    recordImports?: ((instanceID: string, parent: string, children: string[]) => void) | undefined;
    /**
     * - Routes a vite module's dynamic
     * `import()` specifier through the leaf check (#626).
     */
    leafImport?: ((specifier: string, importer: string) => string) | undefined;
    /**
     * - A vite
     * shim's runtime decision (#626). The function entries are fixed (not writable, not configurable); no leaf's own
     * value, nonce or registry is reachable from this state.
     */
    leafShim?: ((instanceID: string, leaf: string, importer: string, fallback: string) => object) | undefined;
};
/**
 * The leaf files of one instance (#626).
 */
export type LeafRegistry = {
    /**
     * - The URL the api imports each leaf from, by forward-slash path.
     */
    files: Map<string, string>;
    /**
     * - The namespace the api loaded from each such URL, once it has.
     */
    namespaces: Map<string, object>;
    /**
     * - Returns the function a shim passes each
     * export through: `(exportPath, value) => gatedValue`.
     */
    gate: (leaf: string, importer: string) => Function;
    /**
     * - Throws the error a leaf that
     * cannot be shimmed is refused with.
     */
    fail: (leaf: string, importer: string, error: any) => never;
    /**
     * - The file of the module whose call of the instance runs now, or null.
     */
    callerFile: () => string | null;
    /**
     * - The api's own import of a leaf's copy (vite's runner under
     * vite), for a vite shim served before the api loaded the leaf.
     */
    load: (url: string) => Promise<object>;
};
/**
 * Resolve-result shape shared by Node's resolve hooks.
 */
export type ResolveResult = {
    /**
     * - The resolved module URL.
     */
    url: string;
    /**
     * - The module format hint.
     */
    format?: string | undefined;
    /**
     * - Whether the chain was short-circuited.
     */
    shortCircuit?: boolean | undefined;
};
/**
 * Node's next-in-chain resolve function.
 */
export type NextResolve = (specifier: string, context?: object | undefined) => ResolveResult | Promise<ResolveResult>;
//# sourceMappingURL=instance-imports.d.mts.map