/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/loads-in-flight.mjs
 *	@Date: 2026-12-19T19:01:24-08:00 (1797735684)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T19:53:49-08:00 (1797738829)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview How many file loads are running across every loader now, and which files' own top levels may be
 * evaluating outside any load, so a read of `self` can skip the walk over the stack when none is (#1696).
 * @module @cldmv/slothlet/helpers/loads-in-flight
 * @internal
 */
import { Map, mapKeysToArray, MapMethods } from "#helpers/intrinsics";

/**
 * The count of file loads in flight; a loader raises it where it starts a file load and lowers it where the load ends.
 * @type {{count: number}}
 * @internal
 */
export const loadsInFlight = { count: 0 };

/**
 * The files whose own top level is evaluating now, whenever they run: an ES module an instance's file imports, from
 * when Node loads its source until its top level has run its last statement, and a CommonJS file (or an ES module a
 * `require()` evaluates), from when Node loads its source until Node marks its module loaded. A file a leaf first imports or requires during a call, after every load has ended, is
 * one of them (#1696). The load hook records them (see `helpers/instance-imports`); `count` is how many are recorded,
 * so a read of `self` with none skips the stack.
 *
 * - `modules`: an ES module's URL, query included, as its frames name it, to how many evaluations of it are recorded.
 * - `commonJS`: a CommonJS file's path, as Node's module cache keys it, to its path in the comparable form frames are
 *   read in, once a read has worked it out (null before).
 * - `cache`: Node's module cache, set by the load hook, where a CommonJS file's module says whether it has evaluated.
 * @type {{count: number, modules: Map<string, number>, commonJS: Map<string, string|null>, cache: object|null}}
 * @internal
 */
export const evaluationsInFlight = { count: 0, modules: new Map(), commonJS: new Map(), cache: null };

/**
 * Keep `count` in step with what is recorded.
 * @returns {void}
 * @private
 */
function recount() {
	evaluationsInFlight.count = MapMethods.size(evaluationsInFlight.modules) + MapMethods.size(evaluationsInFlight.commonJS);
}

/**
 * Record that Node is loading an ES module, whose top level it runs next.
 * @param {string} url - The module's URL, query included.
 * @returns {void}
 * @internal
 */
export function startModuleEvaluation(url) {
	const { modules } = evaluationsInFlight;
	MapMethods.set(modules, url, (MapMethods.get(modules, url) ?? 0) + 1);
	recount();
}

/**
 * Record that an ES module's top level has run its last statement.
 * @param {string} url - The module's URL, query included.
 * @returns {void}
 * @internal
 */
export function endModuleEvaluation(url) {
	const { modules } = evaluationsInFlight;
	const running = MapMethods.get(modules, url) ?? 0;
	if (running <= 1) MapMethods.delete(modules, url);
	else MapMethods.set(modules, url, running - 1);
	recount();
}

/**
 * Record that a CommonJS file's top level is about to evaluate.
 * @param {string} file - The file's path, as Node's module cache keys it.
 * @param {object} cache - Node's module cache.
 * @returns {void}
 * @internal
 */
export function startCommonJSEvaluation(file, cache) {
	evaluationsInFlight.cache = cache;
	MapMethods.set(evaluationsInFlight.commonJS, file, null);
	recount();
}

/**
 * Whether any file's top level may be evaluating now. A CommonJS file whose module Node has marked loaded (or dropped,
 * when its top level threw) has evaluated, and is forgotten here.
 * @returns {boolean} True when one may be.
 * @internal
 */
export function evaluationsRunning() {
	if (evaluationsInFlight.count === 0) return false;
	const { commonJS, cache } = evaluationsInFlight;
	if (MapMethods.size(commonJS)) {
		const files = mapKeysToArray(commonJS);
		for (let index = 0; index < files.length; index++) {
			const module = cache?.[files[index]];
			if (!module || module.loaded !== false) MapMethods.delete(commonJS, files[index]);
		}
		recount();
	}
	return evaluationsInFlight.count > 0;
}

/**
 * Whether a frame's code is that of a file whose own top level is evaluating now (see {@link evaluationsInFlight}).
 * @param {string|null|undefined} location - The frame's location: a URL with its query, or a CommonJS file's path.
 * @param {string} path - The frame's file in comparable form.
 * @param {function(string): string} comparable - How a path is put in that form.
 * @returns {boolean} True when it is.
 * @internal
 */
export function evaluatingAt(location, path, comparable) {
	const { modules, commonJS, cache } = evaluationsInFlight;
	if (typeof location === "string" && MapMethods.has(modules, location)) return true;
	if (!MapMethods.size(commonJS)) return false;
	const files = mapKeysToArray(commonJS);
	for (let index = 0; index < files.length; index++) {
		const file = files[index];
		let form = MapMethods.get(commonJS, file);
		if (form === null) MapMethods.set(commonJS, file, (form = comparable(file)));
		if (form === path && cache?.[file]?.loaded === false) return true;
	}
	return false;
}
