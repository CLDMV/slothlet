/**
 * Cache entry structure for API tree storage and rebuild parameters.
 * @typedef {Object} CacheEntry
 * @property {string} endpoint - API path endpoint (e.g., ".", "plugins")
 * @property {string} moduleID - Module identifier
 * @property {Object} api - Complete buildAPI result tree (primary storage)
 * @property {string} folderPath - Source folder path
 * @property {string} mode - Loading mode: 'lazy' or 'eager'
 * @property {Object} sanitizeOptions - Sanitization configuration
 * @property {string} collisionMode - Collision handling mode
 * @property {Object} config - Config snapshot at add time
 * @property {number} timestamp - Cache creation time (Unix ms)
 */
/**
 * Manages API caches - complete buildAPI results per moduleID
 * @class ApiCacheManager
 * @extends ComponentBase
 * @public
 *
 * @description
 * Stores complete API trees for each moduleID with all rebuild parameters.
 * The cache is the PRIMARY storage - live API references cached trees.
 * Enables hot reload by rebuilding caches from disk and updating live references.
 *
 * @example
 * const cacheManager = new ApiCacheManager(slothlet);
 * cacheManager.set("module_abc", { api: tree, folderPath: "./plugins", ... });
 */
export class ApiCacheManager extends ComponentBase {
    static slothletProperty: string;
    /**
     * Create ApiCacheManager instance
     * @param {object} slothlet - Slothlet instance
     * @public
     */
    constructor(slothlet: object);
    /**
     * Cache storage - moduleID → CacheEntry
     * @type {Map<string, CacheEntry>}
     * @private
     */
    private caches;
    /**
     * Counts changes to the cached modules, so a reader can keep what it derived from them until one happens.
     * @type {number}
     */
    version: number;
    /**
     * Store cache entry for moduleID
     * @param {string} moduleID - Module identifier
     * @param {CacheEntry} entry - Cache entry with api tree and rebuild parameters
     * @returns {void}
     * @public
     *
     * @description
     * Stores complete buildAPI result. The cached API tree becomes the source of truth.
     * Existing references should point to entry.api, not copy it.
     *
     * @example
     * cache.set("base_abc123", {
     *   endpoint: ".",
     *   moduleID: "base_abc123",
     *   api: apiTree,
     *   folderPath: this.____config.base,
     *   mode: "lazy",
     *   sanitizeOptions: {},
     *   collisionMode: "merge",
     *   config: {...this.____config},
     *   timestamp: Date.now()
     * });
     */
    public set(moduleID: string, entry: CacheEntry): void;
    /**
     * Get cache entry by moduleID
     * @param {string} moduleID - Module identifier
     * @returns {CacheEntry|undefined} Cache entry or undefined if not found
     * @public
     *
     * @example
     * const cache = cacheManager.get("base_abc123");
     * if (cache) {
     *   const api = cache.api; // Get API tree from cache
     * }
     */
    public get(moduleID: string): CacheEntry | undefined;
    /**
     * Check if cache exists for moduleID
     * @param {string} moduleID - Module identifier
     * @returns {boolean} True if cache exists
     * @public
     *
     * @example
     * if (cacheManager.has("base_abc123")) {
     *   // Cache exists
     * }
     */
    public has(moduleID: string): boolean;
    /**
     * Delete cache entry by moduleID
     * @param {string} moduleID - Module identifier
     * @returns {boolean} True if cache was deleted
     * @public
     *
     * @description
     * Removes cache entry. Should be called when module is removed via api.remove(moduleID).
     *
     * @example
     * cacheManager.delete("plugins_abc123");
     */
    public delete(moduleID: string): boolean;
    /**
     * Get all moduleIDs in cache
     * @returns {string[]} Array of moduleIDs
     * @public
     *
     * @example
     * const moduleIDs = cacheManager.getAllModuleIDs();
     * // ["base_abc123", "plugins_xyz789", ...]
     */
    public getAllModuleIDs(): string[];
    /**
     * Get cache diagnostics
     * @returns {object} Diagnostic information
     * @public
     *
     * @description
     * Returns diagnostic data about cached modules. Available under api.slothlet.diag.caches
     * when config.debug.diagnostics is enabled.
     *
     * @example
     * const diag = cacheManager.getCacheDiagnostics();
     * // {
     * //   caches: [
     * //     { module: "base_abc123", path: [], folder: "/app/api", mode: "eager", count: 42, at: 1708012345 },
     * //     ...
     * //   ]
     * // }
     */
    public getCacheDiagnostics(): object;
    /**
     * Count API paths in a tree
     * @param {object} api - API tree
     * @param {WeakSet} [visited] - Visited objects (prevent circular refs)
     * @returns {number} Number of paths
     * @private
     */
    private _countPaths;
    /**
     * Clear all caches
     * @returns {void}
     * @public
     *
     * @description
     * Removes all cache entries. Used during shutdown or full reload.
     *
     * @example
     * cacheManager.clear();
     */
    public clear(): void;
    /**
     * Plan the reload of a path inside a module: the part of the module's folder that a normal load of that path builds.
     *
     * @description
     * The module's folder is scanned and narrowed to the route to the path, so building it reads only what a load of the
     * path reads. When the path is a folder, the unit is that folder (every file and folder in it) and any file at the
     * folder above that shares its key. Otherwise the path is a file, a member of a file or a path nothing holds, and the
     * unit is the level that holds it: that folder's files, with its subfolders left out (a subfolder that shares a key with
     * one of the files stays, since the file's node merges it). Folders on the route keep no files of their own, unless
     * dropping them would make a folder look like a same-named wrapper (Rule 22) it is not.
     * @param {string} moduleID - The module the path lies in.
     * @param {string[]} segments - The path below the module's mount.
     * @param {object} [options] - Plan options.
     * @param {boolean} [options.wholeLevel=false] - Plan the level's folder as a folder unit (its subfolders included).
     * @returns {Promise<{kind: "folder"|"level", target: string[], keep: Set<string>, structure: {files: Array, directories: Array}}|null>}
     *   `target` is the node the unit rebuilds below the module's mount (a level's own folder, or the folder at the path),
     *   `keep` the keys of that level that come from subfolders left out of the build. Null when the module is not a scan of
     *   a folder (a single-file or in-memory add, or no folder), or the path is the module's mount.
     * @private
     */
    private planUnit;
    /**
     * Rebuild cache from disk by calling buildAPI with stored parameters
     * @param {string} moduleID - Module identifier to rebuild
     * @param {{files: Array, directories: Array}|null} [options.structure=null] - A narrowed scan of the module's folder to
     *   build from (see `planUnit`), so only what it holds is read again.
     * @returns {Promise<object>} Fresh API tree from buildAPI
     * @public
     *
     * @description
     * Reloads module source files and rebuilds API tree. Does NOT update cache -
     * caller must call set() with fresh tree. Returns the new API tree.
     *
     * @example
     * const freshApi = await cacheManager.rebuildCache("plugins_abc123");
     * cacheManager.set("plugins_abc123", { ...existingEntry, api: freshApi, timestamp: Date.now() });
     */
    public rebuildCache(moduleID: string, { structure }?: {
        files: any[];
        directories: any[];
    } | null): Promise<object>;
}
/**
 * Cache entry structure for API tree storage and rebuild parameters.
 */
export type CacheEntry = {
    /**
     * - API path endpoint (e.g., ".", "plugins")
     */
    endpoint: string;
    /**
     * - Module identifier
     */
    moduleID: string;
    /**
     * - Complete buildAPI result tree (primary storage)
     */
    api: Object;
    /**
     * - Source folder path
     */
    folderPath: string;
    /**
     * - Loading mode: 'lazy' or 'eager'
     */
    mode: string;
    /**
     * - Sanitization configuration
     */
    sanitizeOptions: Object;
    /**
     * - Collision handling mode
     */
    collisionMode: string;
    /**
     * - Config snapshot at add time
     */
    config: Object;
    /**
     * - Cache creation time (Unix ms)
     */
    timestamp: number;
};
import { ComponentBase } from "#factories/component-base";
//# sourceMappingURL=api-cache-manager.d.mts.map