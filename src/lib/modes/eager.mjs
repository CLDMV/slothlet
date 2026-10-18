/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /src/lib/modes/eager.mjs
 *	@Date: 2026-01-20T20:25:54-08:00 (1768969554)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-17T23:18:15-07:00 (1792304295)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Eager mode implementation - loads all modules immediately with unified wrapper
 * @module @cldmv/slothlet/modes/eager
 * @internal
 */
import { ComponentBase } from "#factories/component-base";
import { DEFAULT_API_DEPTH } from "@cldmv/slothlet/helpers/defaults";

/**
 * Eager mode component - builds APIs by loading all modules immediately.
 * @class EagerMode
 * @extends ComponentBase
 * @package
 */
export class EagerMode extends ComponentBase {
	static slothletProperty = "eager";

	/**
	 * Create EagerMode instance.
	 * @param {object} slothlet - Slothlet orchestrator instance.
	 * @package
	 */
	constructor(slothlet) {
		super(slothlet);
	}

	/**
	 * Build API in eager mode (load all modules immediately).
	 * @param {Object} options - Build options
	 * @param {string} options.dir - Directory path to load from
	 * @param {string} [options.apiPathPrefix=""] - Prefix for API paths
	 * @param {string} [options.collisionContext="initial"] - Collision context
	 * @param {string|null} [options.collisionMode=null] - Per-call collision mode override (e.g. from `api.add()`'s `forceOverwrite`) — see `lazy.mjs`'s identical parameter
	 * @param {string} [options.moduleID] - Module ID
	 * @param {number} [options.apiDepth=DEFAULT_API_DEPTH] - Maximum directory depth ({@link DEFAULT_API_DEPTH})
	 * @param {string|null} [options.cacheBust=null] - Cache-busting value
	 * @param {Function|null} [options.fileFilter=null] - Optional filter (fileName) => boolean
	 * @param {string|string[]|null} [options.hidden=null] - Glob(s) hiding files/folders, matched against each entry's path relative to the API root
	 * @param {boolean} [options.scanHiddenFolders=false] - Deprecated: restore the pre-v3.11 scanning of `.`/`__`-prefixed folders
	 * @param {Object|null} [options.preloadedStructure=null] - Pre-built `{ files, directories }` structure
	 *   to use instead of scanning `dir` (synthetic / in-memory build, #117). Each synthetic file entry
	 *   carries its exports directly so no module is loaded from disk.
	 * @param {boolean} [options.rootUnwrap=false] - The mount exposes the single root entry's exports
	 *   directly at the mount path (a single-file or synthetic `api.add()`), so that entry creates no api
	 *   level and must contribute no path segment either.
	 * @returns {Promise<Object>} Built API object
	 * @public
	 *
	 * @example
	 * const api = await slothlet.modes.eager.buildAPI({ dir: "./api", moduleID: "base" });
	 */
	async buildAPI({
		dir,
		apiPathPrefix = "",
		collisionContext = "initial",
		collisionMode = null,
		moduleID,
		apiDepth = DEFAULT_API_DEPTH,
		cacheBust = null,
		fileFilter = null,
		hidden = null,
		scanHiddenFolders = false,
		preloadedStructure = null,
		rootUnwrap = false
	}) {
		const api = {};

		const { modesProcessor } = this.slothlet.builders;
		const { loader } = this.slothlet.processors;

		// Synthetic / in-memory build (#117): use the provided structure (files carry their
		// exports) instead of scanning the filesystem.
		// A non-null preloadedStructure must honor the internal `{ files: [], directories: [] }` contract;
		// a malformed value would otherwise throw a confusing TypeError deep in processFiles, so fail fast
		// with a structured error instead (#136 review).
		if (preloadedStructure != null && (!Array.isArray(preloadedStructure.files) || !Array.isArray(preloadedStructure.directories))) {
			const filesType = Array.isArray(preloadedStructure.files) ? "array" : typeof preloadedStructure.files;
			const directoriesType = Array.isArray(preloadedStructure.directories) ? "array" : typeof preloadedStructure.directories;
			const received = `{ files: ${filesType}, directories: ${directoriesType} }`;
			throw new this.SlothletError("INVALID_CONFIG_PRELOADED_STRUCTURE", { received }, null, { validationError: true });
		}
		const structure =
			preloadedStructure ?? (await loader.scanDirectory(dir, { maxDepth: apiDepth, fileFilter, hidden, scanHiddenFolders }));
		// Leaves imported by another file of the instance are served a gated shim (#626).
		if (!preloadedStructure) loader.registerLeafFiles(structure, moduleID, cacheBust);

		const rootDirectory = {
			name: ".",
			path: dir,
			children: {
				files: structure.files,
				directories: structure.directories
			}
		};

		const rootDefaultFunction = await modesProcessor.processFiles(
			api,
			structure.files,
			rootDirectory,
			0,
			"eager",
			true, // isRoot
			true, // recursive — load all subdirectories immediately
			false, // populateDirectly=false
			apiPathPrefix,
			collisionContext,
			moduleID,
			dir,
			cacheBust,
			collisionMode,
			rootUnwrap
		);

		return modesProcessor.applyRootContributor(api, rootDefaultFunction, "eager");
	}
}
