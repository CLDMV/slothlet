/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/api-cache-manager.mjs
 *	@Date: 2026-02-06T17:30:00-08:00 (1770427800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T22:07:31-08:00 (1797833251)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview API cache management for hot reload and module lifecycle
 * @module @cldmv/slothlet/handlers/api-cache-manager
 * @internal
 * @package
 *
 * @description
 * Manages complete buildAPI result caches per moduleID. The cache system is the single
 * source of truth for all API trees - the live API references cached trees, not copies.
 * Each cache stores the complete buildAPI result with all parameters needed for rebuild.
 *
 * @example
 * const cache = slothlet.handlers.apiCacheManager;
 * cache.set("base_abc123", {
 *   endpoint: ".",
 *   api: apiTree,
 *   folderPath: "./src",
 *   mode: "lazy"
 * });
 * const baseApi = cache.get("base_abc123").api; // Get API from cache
 */
import { path } from "#helpers/platform";
import { segmentsOf } from "#helpers/segments";
import { ComponentBase } from "#factories/component-base";
import { isFrameworkReservedKey } from "#helpers/reserved-keys";
import {
	ArrayMethods,
	concatLists,
	copyList,
	Dates,
	filterList,
	listPush,
	Map,
	mapEntries,
	mapKeysToArray,
	mapList,
	MapMethods,
	Objects,
	Set,
	SetMethods,
	splitText,
	WeakSet,
	WeakSetMethods
} from "#helpers/intrinsics";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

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
	static slothletProperty = "apiCacheManager";

	/**
	 * Create ApiCacheManager instance
	 * @param {object} slothlet - Slothlet instance
	 * @public
	 */
	constructor(slothlet) {
		super(slothlet);

		/**
		 * Cache storage - moduleID → CacheEntry
		 * @type {Map<string, CacheEntry>}
		 * @private
		 */
		this.caches = new Map();
		/**
		 * Counts changes to the cached modules, so a reader can keep what it derived from them until one happens.
		 * @type {number}
		 */
		this.version = 0;
	}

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
	set(moduleID, entry) {
		if (!moduleID || typeof moduleID !== "string") {
			throw new this.SlothletError("INVALID_ARGUMENT", {
				argument: "moduleID",
				expected: "non-empty string",
				received: typeof moduleID
			});
		}

		if (!entry || !entry.api) {
			throw new this.SlothletError("INVALID_ARGUMENT", {
				argument: "entry.api",
				expected: "API tree object",
				received: typeof entry?.api
			});
		}

		// Ensure moduleID matches entry
		if (entry.moduleID && entry.moduleID !== moduleID) {
			throw new this.SlothletError("CACHE_MODULE_ID_MISMATCH", {
				expected: moduleID,
				received: entry.moduleID
			});
		}

		MapMethods.set(this.caches, moduleID, entry);
		this.version++;

		this.slothlet.debug("cache", {
			key: "DEBUG_MODE_CACHE_ENTRY_STORED",
			moduleID,
			endpoint: entry.endpoint,
			mode: entry.mode,
			timestamp: entry.timestamp
		});
	}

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
	get(moduleID) {
		return MapMethods.get(this.caches, moduleID);
	}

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
	has(moduleID) {
		return MapMethods.has(this.caches, moduleID);
	}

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
	delete(moduleID) {
		const deleted = MapMethods.delete(this.caches, moduleID);
		if (deleted) this.version++;

		if (deleted) {
			this.slothlet.debug("cache", {
				key: "DEBUG_MODE_CACHE_ENTRY_DELETED",
				moduleID
			});
		}

		return deleted;
	}

	/**
	 * Get all moduleIDs in cache
	 * @returns {string[]} Array of moduleIDs
	 * @public
	 *
	 * @example
	 * const moduleIDs = cacheManager.getAllModuleIDs();
	 * // ["base_abc123", "plugins_xyz789", ...]
	 */
	getAllModuleIDs() {
		return mapKeysToArray(this.caches);
	}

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
	getCacheDiagnostics() {
		const caches = [];

		for (const ofEntry of mapEntries(this.caches)) {
			const moduleID = ofEntry[0],
				entry = ofEntry[1];
			// Count paths in API tree
			const pathCount = this._countPaths(entry.api);

			listPush(caches, {
				module: moduleID,
				path: segmentsOf(entry.endpoint),
				folder: entry.folderPath,
				mode: entry.mode,
				count: pathCount,
				at: entry.timestamp
			});
		}

		return { caches };
	}

	/**
	 * Count API paths in a tree
	 * @param {object} api - API tree
	 * @param {WeakSet} [visited] - Visited objects (prevent circular refs)
	 * @returns {number} Number of paths
	 * @private
	 */
	_countPaths(api, visited = new WeakSet()) {
		if (!api || typeof api !== "object" || WeakSetMethods.has(visited, api)) {
			return 0;
		}

		WeakSetMethods.add(visited, api);
		let count = 0;

		for (let ofIndex = 0, ofList = Objects.entries(api); ofIndex < ofList.length; ofIndex++) {
			const ofEntry = ofList[ofIndex],
				key = ofEntry[0],
				value = ofEntry[1];
			// Skip the framework's reserved names; a module's `_`/`__`-prefixed export is a member and counts.
			if (isFrameworkReservedKey(key)) {
				continue;
			}

			count += 1;

			if (value && typeof value === "object") {
				count += this._countPaths(value, visited);
			}
		}

		return count;
	}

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
	clear() {
		MapMethods.clear(this.caches);
		this.version++;

		this.slothlet.debug("cache", {
			key: "DEBUG_MODE_ALL_CACHES_CLEARED"
		});
	}

	/**
	 * Plan the reload of a path inside a module: the part of the module's folder that a normal load of that path builds.
	 *
	 * @description
	 * The module's folder is scanned and narrowed to the route to the path, so building it reads only what a load of the
	 * path reads. When the path is a folder, the unit is that folder (every file and folder in it) and any file at the
	 * folder above that shares its key. Otherwise the path is a file, a member of a file or a path nothing holds, and the
	 * unit is the level that holds it: that folder's files, with its subfolders left out (a subfolder that shares a key with
	 * one of the files stays, since the file's node merges it). Folders on the route keep no files of their own, but for a
	 * file that shares the key of the folder the unit rebuilds. A level something was left out of says so (`leftOut`), so
	 * the build takes no file or folder for the only entry of a folder that holds more.
	 *
	 * A level with a file that gives it its members (its `addapi` file or the file named like it) has no unit: any of its
	 * folders can be one node with a member of that file, which only running the file tells. The whole module is rebuilt
	 * there. A folder with a file beside it that shares its name is made of both too, and is built whole. The names on disk
	 * decide, and with them the files that are gone but still have nodes on the api: what those gave stays otherwise.
	 *
	 * At the module's root two units are the whole level: a folder that shares its key with a file beside other files (how
	 * many root files export a function decides where each goes), and a folder whose key the folder named like the mount's
	 * last segment holds too, since that one is poured into the level (Rule 13).
	 * @param {string} moduleID - The module the path lies in.
	 * @param {string[]} segments - The path below the module's mount.
	 * @param {object} [options] - Plan options.
	 * @param {boolean} [options.wholeLevel=false] - Plan the level that holds the path with its subfolders, leaving nothing out.
	 * @returns {Promise<{kind: "folder"|"level", target: string[], keep: Set<string>, structure: {files: Array, directories: Array}}|null>}
	 *   `target` is the node the unit rebuilds below the module's mount (a level's own folder, or the folder at the path),
	 *   `keep` the keys of that level that come from subfolders left out of the build. Null when the module is not a scan of
	 *   a folder (a single-file or in-memory add, or no folder), the path is the module's mount, or a level on the way to the
	 *   path has a file that gives it its members.
	 * @private
	 */
	async planUnit(moduleID, segments, { wholeLevel = false } = {}) {
		const entry = this.get(moduleID);
		if (!entry || entry.file || entry.syntheticExports || typeof entry.folderPath !== "string" || segments.length === 0) return null;
		if (this.slothlet.envTarget === "browser") return null;
		const sanitize = this.slothlet.helpers.sanitize;
		const keyOf = (name) => sanitize.sanitizePropertyName(name);
		const builder = this.slothlet.builders.modesProcessor;
		const structure = await this.slothlet.processors.loader.scanDirectory(entry.folderPath, {
			maxDepth: this.slothlet.config.depth,
			hidden: entry.hidden ?? null
		});
		const endpointParts = entry.endpoint === "." || entry.endpoint === "" ? [] : splitText(entry.endpoint, ".");
		const mountLeaf = endpointParts.length > 0 ? endpointParts[endpointParts.length - 1] : null;
		let plan = null;
		const gone = this.#goneFiles(moduleID, structure);
		/**
		 * The files of a folder: those on disk, and those gone from it whose nodes are still on the api.
		 * @param {string} folder - The folder's path.
		 * @param {{files: Array}} level - The folder's scan.
		 * @returns {Array<{name: string}>} The files.
		 */
		const filesOf = (folder, level) =>
			concatLists(
				level.files,
				filterList(gone, (file) => file.folder === path.resolve(folder))
			);
		/**
		 * The part of a level that is built, marked when the level holds more.
		 * @param {{files: Array, directories: Array}} level - The level's scan.
		 * @param {Array} files - The files built.
		 * @param {Array} directories - The folders built.
		 * @returns {{files: Array, directories: Array, leftOut: string|false}} The narrowed level.
		 */
		const part = (level, files, directories) => ({
			files,
			directories,
			leftOut: files.length < level.files.length ? "files" : directories.length < level.directories.length ? "folders" : false
		});
		/**
		 * Whether a folder's own level holds a key, below its same-named wrappers (Rule 22).
		 * @param {object} dir - The folder's scan node.
		 * @param {string} key - The key.
		 * @returns {boolean} Whether a file or a folder there has it.
		 */
		const holdsKey = (dir, key) => {
			const inner = builder.sameNamedInner(dir);
			if (inner !== null) return holdsKey(inner, key);
			const { files, directories } = dir.children;
			return ArrayMethods.some(concatLists(files, directories), (entryNode) => keyOf(entryNode.name) === key);
		};
		/**
		 * A folder narrowed to the route below it, its same-named wrappers (Rule 22) kept as they nest.
		 * @param {object} dir - The folder's scan node.
		 * @param {string[]} rest - The route below the folder.
		 * @param {string[]} route - The keys of the folders above and including this one.
		 * @param {boolean} merged - Whether a file beside the folder shares its key.
		 * @returns {object} The narrowed scan node.
		 */
		const narrowDir = (dir, rest, route, merged) => {
			const inner = builder.sameNamedInner(dir);
			if (inner !== null) return { ...dir, children: { files: [], directories: [narrowDir(inner, rest, route, merged)] } };
			return { ...dir, children: narrowLevel(dir.children, rest, route, dir.path, merged) };
		};
		/**
		 * One level narrowed to the route below it; records the plan once the unit is found.
		 * @param {{files: Array, directories: Array}} level - The level's scan.
		 * @param {string[]} rest - The route still to walk.
		 * @param {string[]} route - The keys walked so far.
		 * @param {string} folder - The level's folder.
		 * @param {boolean} [merged=false] - Whether a file beside the level's folder shares its key.
		 * @returns {{files: Array, directories: Array}} The narrowed level.
		 */
		const narrowLevel = (level, rest, route, folder, merged = false) => {
			const key = rest[0];
			const atRoot = route.length === 0;
			const levelKey = atRoot ? mountLeaf : route[route.length - 1];
			const known = filesOf(folder, level);
			// The folder named like the mount's last segment is no key of the mount: what it holds is.
			let poured =
				atRoot && mountLeaf !== null ? ArrayMethods.find(level.directories, (candidate) => keyOf(candidate.name) === mountLeaf) : undefined;
			const pouredEntry = poured;
			for (let inner = poured; inner; inner = builder.sameNamedInner(inner)) poured = inner;
			if (builder.hasLevelFile(known, levelKey) || (poured && builder.hasLevelFile(filesOf(poured.path, poured.children), levelKey)))
				return level;
			const whole = () => {
				plan = { kind: "level", target: route, keep: new Set() };
				return level;
			};
			if (merged) return whole();
			const dir = ArrayMethods.find(level.directories, (candidate) => candidate !== pouredEntry && keyOf(candidate.name) === key);
			const shares = (candidate) => ArrayMethods.some(known, (file) => keyOf(file.name) === keyOf(candidate.name));
			if (dir && !(poured && holdsKey(poured, key))) {
				let built = dir;
				if (rest.length === 1) plan = { kind: "folder", target: concatLists(route, [key]), keep: new Set() };
				else built = narrowDir(dir, copyList(rest, 1), concatLists(route, [key]), shares(dir));
				if (plan === null) return level;
				// The folder's node is the file's too when they share the key.
				const isTarget = plan.target.length === route.length + 1;
				const files = isTarget ? filterList(level.files, (file) => keyOf(file.name) === key) : [];
				if (!atRoot || files.length === 0 || files.length === level.files.length) return part(level, files, [built]);
			}
			if (wholeLevel) return whole();
			const kept = filterList(level.directories, (candidate) => candidate === dir || candidate === pouredEntry || shares(candidate));
			const keepKeys = new Set();
			for (let index = 0; index < level.directories.length; index++) {
				const candidate = level.directories[index];
				if (!ArrayMethods.includes(kept, candidate)) SetMethods.add(keepKeys, keyOf(candidate.name));
			}
			plan = { kind: "level", target: route, keep: keepKeys };
			return part(level, level.files, kept);
		};
		const narrowed = narrowLevel(structure, segments, [], entry.folderPath);
		if (plan === null) return null;
		return { ...plan, structure: narrowed };
	}

	/**
	 * The files a module's nodes on the api came from that its folder no longer holds.
	 * @param {string} moduleID - The module.
	 * @param {{files: Array, directories: Array}} structure - The scan of its folder.
	 * @returns {Array<{name: string, folder: string}>} The files' names, without extension, and their folders.
	 * @private
	 */
	#goneFiles(moduleID, structure) {
		const held = new Set();
		const collect = (level) => {
			for (let index = 0; index < level.files.length; index++) SetMethods.add(held, path.resolve(level.files[index].path));
			for (let index = 0; index < level.directories.length; index++) {
				SetMethods.add(held, path.resolve(level.directories[index].path));
				collect(level.directories[index].children);
			}
		};
		collect(structure);
		const files = mapList(this.slothlet.handlers.ownership?.getModuleFiles(moduleID) ?? [], (file) => path.resolve(file));
		return mapList(
			filterList(files, (file) => path.extname(file) !== "" && !SetMethods.has(held, file)),
			(file) => ({ name: path.basename(file, path.extname(file)), folder: path.dirname(file) })
		);
	}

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
	async rebuildCache(moduleID, { structure = null } = {}) {
		const entry = this.get(moduleID);

		if (!entry) {
			throw new this.SlothletError("CACHE_NOT_FOUND", {
				module: moduleID,
				operation: ["slothlet", "api", "reload"]
			});
		}

		this.slothlet.debug("cache", {
			key: "DEBUG_MODE_REBUILDING_CACHE_FROM_DISK",
			moduleID,
			folderPath: entry.folderPath,
			mode: entry.mode
		});

		// Build fresh API with stored parameters using the ORIGINAL mode.
		// Lazy mode rebuilds produce lazy wrapper shells for subdirectories - _restoreApiTree
		// uses ___resetLazy to swap the fresh materializeFunc onto existing wrappers, resetting
		// them to un-materialized state. This respects lazy mode's contract: only load what's
		// actually accessed. Root-level files are always eager in both modes.
		// Eager mode rebuilds produce fully materialized implementations as before.
		// CRITICAL: collisionContext must match the initial load context.
		// For base modules (endpoint "."), use "initial" - the same context used during load().
		// For addApi modules, use "api" — the actual key Config#normalizeCollision's { initial, api }
		// object uses (#367). The former value here, "addApi", matched neither key, so every
		// config-driven collision-mode fallback keyed by this value silently used its own hardcoded
		// "merge" default instead of the instance's actually configured api-level collision mode.
		// CRITICAL: Pass a cacheBust timestamp so dynamic import() returns fresh module objects.
		// Without cache-busting, the Node.js module cache returns the SAME function reference
		// used by the live API, and applyRootContributor's Object.assign overwrites the live
		// API's properties with fresh wrappers (destroying custom properties and proxy identity).
		// The moduleID itself must remain unchanged for ownership/metadata consistency.
		// A single-file add is rebuilt as the add built it: its folder, filtered to that one file, its exports at the
		// mount path.
		const file = entry.file ?? null;
		// The rebuild's stamp is noted on the loader before it builds: a lazy file of the module that loads later imports
		// under it, and a copy of a tree made in between loads it the same (#1302).
		const stamp = Dates.now();
		this.slothlet.processors?.loader?.noteReload?.(moduleID, stamp);
		const freshApi = await this.slothlet.builders.builder.buildAPI({
			dir: file ? file.dir : entry.folderPath,
			// #471: the base entry of an instance with no base directory rebuilds to an empty root.
			noBase: entry.folderPath === null,
			mode: entry.mode,
			sanitize: entry.sanitizeOptions,
			moduleID: moduleID,
			apiPathPrefix: entry.endpoint === "." ? "" : entry.endpoint,
			collisionMode: entry.collisionMode,
			hidden: entry.hidden ?? null,
			collisionContext: entry.endpoint === "." ? "initial" : "api",
			cacheBust: stamp,
			...(structure ? { structure } : {}),
			...(file ? { fileFilter: (fileName) => fileName === file.name, rootUnwrap: true } : {}),
			// Synthetic / in-memory leaf (#117): re-build from the stored exports — there's no file
			// to re-read. buildAPI ignores `dir` when syntheticExports is set; syntheticName mirrors
			// the add-time intermediate key (last endpoint segment) so the flatten matches the add.
			...(entry.syntheticExports
				? {
						// As the add built it: the exports stand on the mount itself, and their nodes record its path.
						rootUnwrap: true,
						syntheticExports: entry.syntheticExports,
						// Mirror the add-time syntheticName (parts.length ? last segment : "synthetic")
						// so the flatten matches: a root synthetic (endpoint "") uses "synthetic".
						syntheticName: entry.endpoint ? ArrayMethods.pop(splitText(entry.endpoint, ".")) : "synthetic"
					}
				: {})
		});

		this.slothlet.debug("cache", {
			key: "DEBUG_MODE_CACHE_REBUILT_SUCCESSFULLY",
			moduleID,
			timestamp: this.clock.now()
		});

		return freshApi;
	}
}
