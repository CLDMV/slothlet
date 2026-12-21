/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/builders/builder.mjs
 *	@Date: 2026-01-20T20:25:54-08:00 (1768969554)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:42:18-08:00 (1798825338)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview API building orchestration (mode-agnostic)
 * @module @cldmv/slothlet/builder
 * @internal
 */
import { ComponentBase } from "#factories/component-base";
import { Objects, Arrays, ArrayMethods, splitText } from "#helpers/intrinsics";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

/**
 * API builder class for orchestrating mode-based API construction.
 * @class Builder
 * @extends ComponentBase
 * @package
 *
 * @description
 * Orchestrates API building by delegating to mode-specific builders (eager/lazy).
 * Extends ComponentBase for access to Slothlet configuration and error classes.
 *
 * @example
 * const builder = new Builder(slothlet);
 * const api = await builder.buildAPI({ dir: "./api" });
 */
export class Builder extends ComponentBase {
	static slothletProperty = "builder";

	/**
	 * Create Builder instance.
	 * @param {object} slothlet - Slothlet orchestrator instance.
	 * @package
	 *
	 * @description
	 * Stores Slothlet reference for accessing configuration and components.
	 *
	 * @example
	 * const builder = new Builder(slothlet);
	 */
	constructor(slothlet) {
		super(slothlet);
	}

	/**
	 * Build API from directory or file.
	 * @param {Object} options - Build options
	 * @param {string} [options.dir] - Directory or file to build from. Required unless `syntheticExports` is set (synthetic / in-memory leaf, #117).
	 * @param {string} [options.mode="eager"] - Loading mode (eager or lazy)
	 * @param {Object} [options.ownership] - Ownership manager (uses slothlet's if not provided)
	 * @param {Object} [options.contextManager] - Context manager (uses slothlet's if not provided)
	 * @param {string} [options.instanceID] - Instance ID (uses slothlet's if not provided)
	 * @param {Object} [options.config] - Configuration (uses slothlet's if not provided)
	 * @param {string} [options.apiPathPrefix=""] - Prefix for API paths (for api.add support)
	 * @param {string} [options.collisionContext="initial"] - Collision context
	 * @param {string} [options.moduleID] - Stable module identifier (cache key; enables later reload/remove)
	 * @param {string|null} [options.cacheBust=null] - Cache-busting value forwarded to the loader/mode
	 * @param {string|null} [options.collisionMode=null] - Per-call collision mode override (lazy builds)
	 * @param {Function|null} [options.fileFilter=null] - Optional filter function (fileName) => boolean to load specific files only
	 * @param {Object|null} [options.syntheticExports=null] - Inline `{ default?, ...named }` exports to build
	 *   from instead of scanning `dir` (synthetic / in-memory leaf, #117). When set, `dir` is not required.
	 * @param {string} [options.syntheticName] - Intermediate key name for the synthetic build; the mount path's
	 *   last name when not given, or "synthetic" for a mount at the root.
	 * @param {boolean} [options.rootUnwrap] - The mount exposes the single root entry's exports directly at the
	 *   mount path, so that entry creates no api level and contributes no path segment. True when not given for a
	 *   build from one root entry (a file filter or synthetic exports).
	 * @param {{files: Array, directories: Array}|null} [options.structure=null] - A scan of `dir` the caller already
	 *   made, and narrowed, to build from instead of scanning `dir` again (a reload of a path).
	 * @param {boolean} [options.noBase=false] - Build the empty root of an instance with no base directory
	 *   (#471); requires `dir === null`. Without it a null `dir` is still rejected.
	 * @returns {Promise<Object>} Raw API object (unwrapped)
	 * @public
	 *
	 * @description
	 * Validates inputs and delegates to mode-specific builder (buildEagerAPI or buildLazyAPI).
	 * When fileFilter is provided, only files matching the filter are loaded.
	 *
	 * @example
	 * const api = await builder.buildAPI({ dir: "./api_tests/api_test", mode: "eager" });
	 *
	 * @example
	 * // Load specific file only
	 * const api = await builder.buildAPI({
	 *   dir: "./api_tests/api_test",
	 *   mode: "eager",
	 *   fileFilter: (fileName) => fileName === "math.mjs"
	 * });
	 */
	async buildAPI(options) {
		const {
			dir,
			mode = "eager",
			apiPathPrefix = "",
			collisionContext = "initial",
			moduleID,
			cacheBust = null,
			fileFilter = null,
			hidden = null,
			collisionMode = null,
			syntheticExports = null,
			// A mount built from one root entry — the single file a file filter names, or the inline exports
			// of a synthetic one — exposes that entry's exports directly at the mount path (the intermediate
			// filename / name key is unwrapped). The default is decided here, where the build's own shape is
			// known, so the add and the reload's rebuild cannot disagree (#2009).
			rootUnwrap = fileFilter != null || syntheticExports != null,
			// The intermediate key a synthetic build is flattened under: the mount path's last name, or
			// "synthetic" for a mount at the root. An empty prefix is a root mount — no parts at all, not a
			// one-piece split of an empty string, which would name the build "" and fail the check below.
			syntheticName = (apiPathPrefix === "" ? undefined : ArrayMethods.pop(splitText(apiPathPrefix, "."))) ?? "synthetic",
			noBase = false,
			structure = null
		} = options;

		// Synthetic / in-memory build (#117): build the API from supplied exports rather than a
		// directory. A single synthetic "file" carries the `{ default?, ...named }` exports and
		// flows through the same flatten + wrap pipeline a real file would. `dir` is not required.
		let preloadedStructure = null;
		let effectiveDir = dir;
		// Gate on presence (`!= null`), not truthiness: a present-but-falsy syntheticExports (e.g. ""
		// or 0) signals synthetic intent and must hit the structured synthetic validation below, not
		// fall through to `dir` validation and surface a misleading FOLDER_INVALID.
		if (noBase && dir === null) {
			// #471: an instance with no base directory — its tree is built entirely through
			// api.slothlet.api.add(). Compose an empty root through the normal pipeline (no scan, so no
			// WARNING_FOLDER_EMPTY); the sentinel stands in for the directory nothing is read from.
			effectiveDir = "slothlet:no-base";
			preloadedStructure = { files: [], directories: [] };
		} else if (syntheticExports != null) {
			// Validate synthetic inputs up front so a malformed value fails with a structured
			// SlothletError rather than a raw TypeError deep in the flatten pipeline (#136 review).
			// The export map must be a PLAIN object: the flatten pipeline expects a
			// `{ default?, ...named }` shape, so class instances (Map/Date/Buffer/TypedArray/…)
			// would otherwise pass a bare `typeof === "object"` check and produce empty/odd mounts.
			const isPlainObject = (value) => {
				if (value === null || typeof value !== "object") return false;
				const proto = Objects.getPrototypeOf(value);
				return proto === Objects.prototype || proto === null;
			};
			if (!isPlainObject(syntheticExports)) {
				throw new this.SlothletError("INLINE_EXPORTS_INVALID", {
					received: Arrays.isArray(syntheticExports)
						? "array"
						: typeof syntheticExports === "object"
							? `${syntheticExports.constructor?.name ?? "non-plain object"} instance`
							: typeof syntheticExports
				});
			}
			if (typeof syntheticName !== "string" || !syntheticName) {
				// An empty string passes `typeof === "string"`, so reporting the type alone
				// ("received string") hides the real fault; surface it as "<empty>" instead.
				throw new this.SlothletError("INLINE_NAME_INVALID", {
					received: typeof syntheticName === "string" ? "<empty>" : typeof syntheticName
				});
			}
			const sentinel = `synthetic:${syntheticName}`;
			effectiveDir = sentinel;
			preloadedStructure = {
				files: [
					{
						path: sentinel,
						name: syntheticName,
						fullName: `${syntheticName}.mjs`,
						moduleID,
						synthetic: true,
						exports: syntheticExports
					}
				],
				directories: []
			};
		} else if (!dir || typeof dir !== "string") {
			// Validate inputs — dir is required for a filesystem build.
			throw new this.SlothletError("FOLDER_INVALID", {
				folder: dir
			});
		}

		// A scan the caller already made and narrowed (a reload of a path builds only the part of the folder it names):
		// built as a scan of the folder would be, with no second scan.
		if (structure !== null && preloadedStructure === null) preloadedStructure = structure;

		if (mode !== "eager" && mode !== "lazy") {
			throw new this.SlothletError("INVALID_CONFIG_MODE_INVALID", {
				value: mode
			});
		}

		// Build based on mode - each mode handles its own scanning and flattening.
		// Track build phase (depth) so the UnifiedWrapper set trap can distinguish framework build-time
		// namespace scaffolding (internal — e.g. modes-processor's `api[categoryName] = {}`) from genuine
		// user `self.X = …` wrap-on-set assignments made OUTSIDE any build (#329).
		let rawAPI;
		this.slothlet.____buildDepth = (this.slothlet.____buildDepth || 0) + 1;
		try {
			if (mode === "eager") {
				rawAPI = await this.slothlet.modes.eager.buildAPI({
					dir: effectiveDir,
					apiPathPrefix,
					collisionContext,
					collisionMode,
					moduleID,
					apiDepth: this.slothlet.config.depth,
					cacheBust,
					fileFilter,
					hidden,
					preloadedStructure,
					rootUnwrap
				});
			} else {
				rawAPI = await this.slothlet.modes.lazy.buildAPI({
					dir: effectiveDir,
					apiPathPrefix,
					collisionContext,
					collisionMode,
					moduleID,
					apiDepth: this.slothlet.config.depth,
					cacheBust,
					fileFilter,
					hidden,
					preloadedStructure,
					rootUnwrap
				});
			}
		} finally {
			this.slothlet.____buildDepth--;
		}

		return rawAPI;
	}
}
