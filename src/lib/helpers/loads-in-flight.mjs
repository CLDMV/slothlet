/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/loads-in-flight.mjs
 *	@Date: 2026-12-19T19:01:24-08:00 (1797735684)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T21:28:17-08:00 (1797744497)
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
import { Map, mapKeysToArray, MapMethods, Objects, Set, SetMethods, StringMethods, WeakSet, WeakSetMethods } from "#helpers/intrinsics";
import { readStack } from "#helpers/stack-read";

/**
 * The count of file loads in flight; a loader raises it where it starts a file load and lowers it where the load ends.
 * @type {{count: number}}
 * @internal
 */
export const loadsInFlight = { count: 0 };

/**
 * The files whose own top level is evaluating now, whenever they run (#1696), a file a leaf first imports or requires
 * during a call after every load has ended included: an ES module an instance's file imports, from when Node loads its
 * source until its top level has run its last statement or its evaluation has failed, and a CommonJS file (or an ES
 * module a `require()` evaluates), from when Node loads its source until Node marks its module loaded. The load hook
 * records them (see `helpers/instance-imports`). `count` says how many are recorded: with none, a read of `self` skips
 * the stack.
 *
 * - `modules`: an ES module's URL, query included, as its frames name it, to how many evaluations of it are recorded.
 * - `commonJS`: a CommonJS file's evaluation, by the module Node's module cache held for it when its source loaded (by
 *   the file's path when the cache held none): the file's path as the cache keys it, its path in the comparable form
 *   frames are read in once a read has worked it out (null before), the URL Node loads it under, and the module (null
 *   when there was none).
 * - `cache`: Node's module cache, set by the load hook.
 * @type {{count: number, modules: Map<string, number>, commonJS: Map<object|string, {file: string, url: string, form: string|null, module: object|null}>, cache: object|null}}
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
 * The modules of CommonJS files Node's own loader has marked loaded, once their top level has run (see {@link holdLoaded}).
 * @type {WeakSet<object>}
 * @private
 */
const LOADED = new WeakSet();

/**
 * The modules whose `loaded` this file holds (see {@link holdLoaded}).
 * @type {WeakSet<object>}
 * @private
 */
const HELD = new WeakSet();

/**
 * Whether two frames, as V8 call sites, are Node's own CommonJS loader's.
 * @param {Array<object>} sites - The call sites, innermost first, from the setter's caller on.
 * @returns {boolean} True when the first two are.
 * @private
 */
function setByNodeLoader(sites) {
	for (let index = 0; index < 2; index++) {
		const site = sites[index];
		if (!site || site.isEval?.() || site.getFileName?.() !== "node:internal/modules/cjs/loader") return false;
	}
	return true;
}

/**
 * Hold a CommonJS module's `loaded`, so its end is taken from Node's own loader alone: the property reads and takes
 * what is written to it as before, and the module counts as loaded (see {@link LOADED}) only once Node's loader writes
 * `true` there, after the file's top level has run. A file's own code writing `module.loaded = true` ends nothing.
 * @param {object} module - The module.
 * @returns {void}
 * @private
 */
function holdLoaded(module) {
	if (WeakSetMethods.has(HELD, module)) return;
	let value = module.loaded;
	/**
	 * The `loaded` setter.
	 * @param {unknown} next - What is written.
	 * @returns {void}
	 */
	function setLoaded(next) {
		value = next;
		if (next === true && readStack((_error, sites) => setByNodeLoader(sites), { limit: 4, skip: setLoaded })?.value === true)
			WeakSetMethods.add(LOADED, module);
	}
	try {
		Objects.defineProperty(module, "loaded", { __proto__: null, configurable: false, enumerable: true, get: () => value, set: setLoaded });
		WeakSetMethods.add(HELD, module);
	} catch {
		// A module that cannot take the accessor is told loaded by its own property, as Node leaves it.
	}
}

/**
 * Record that a CommonJS file's top level is about to evaluate.
 * @param {string} file - The file's path, as Node's module cache keys it.
 * @param {object} cache - Node's module cache.
 * @param {string} [url] - The URL Node loads it under: the name its frames carry when it is an ES module.
 * @returns {void}
 * @internal
 */
export function startCommonJSEvaluation(file, cache, url = file) {
	evaluationsInFlight.cache = cache;
	const held = cache?.[file];
	const module = held !== null && typeof held === "object" ? held : null;
	if (module !== null) holdLoaded(module);
	MapMethods.set(evaluationsInFlight.commonJS, module ?? file, { file, url, form: null, module });
	recount();
}

/**
 * Whether a CommonJS file's evaluation has ended: Node's loader marked its module loaded, or, for one whose module
 * could not be held, the module says it is loaded.
 * @param {{file: string, module: object|null}} entry - The evaluation.
 * @returns {boolean} True when it has.
 * @private
 */
function commonJSEnded(entry) {
	const { module } = entry;
	if (module !== null && WeakSetMethods.has(HELD, module)) return WeakSetMethods.has(LOADED, module);
	const current = module ?? evaluationsInFlight.cache?.[entry.file];
	return !current || current.loaded !== false;
}

/**
 * The files with a frame on the stack now, by the name V8 gives each frame's script.
 * @returns {Set<string>|null} The names, or null when the stack cannot be read.
 * @private
 */
function filesOnStack() {
	const read = readStack(
		(_error, sites) => {
			const files = new Set();
			for (let index = 0; index < sites.length; index++) {
				const name = sites[index].getFileName?.();
				if (typeof name === "string" && !StringMethods.startsWith(name, "node:")) SetMethods.add(files, name);
			}
			return files;
		},
		{ limit: Infinity }
	);
	return read?.value ?? null;
}

/**
 * Whether any file's top level may be evaluating now. A CommonJS file whose evaluation has ended (see
 * {@link commonJSEnded}) is forgotten here, and so is one with no frame on the stack: a CommonJS top level runs from
 * start to end without yielding, so one that is not on the stack is not running (a top level that threw, whose module
 * Node dropped from its cache, included).
 * @returns {boolean} True when one may be.
 * @internal
 */
export function evaluationsRunning() {
	if (evaluationsInFlight.count === 0) return false;
	const { commonJS } = evaluationsInFlight;
	if (MapMethods.size(commonJS)) {
		const keys = mapKeysToArray(commonJS);
		let stack;
		for (let index = 0; index < keys.length; index++) {
			const entry = MapMethods.get(commonJS, keys[index]);
			if (commonJSEnded(entry)) {
				MapMethods.delete(commonJS, keys[index]);
				continue;
			}
			stack ??= filesOnStack();
			if (stack !== null && !SetMethods.has(stack, entry.file) && !SetMethods.has(stack, entry.url))
				MapMethods.delete(commonJS, keys[index]);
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
	const { modules, commonJS } = evaluationsInFlight;
	if (typeof location === "string" && MapMethods.has(modules, location)) return true;
	if (!MapMethods.size(commonJS)) return false;
	const keys = mapKeysToArray(commonJS);
	for (let index = 0; index < keys.length; index++) {
		const entry = MapMethods.get(commonJS, keys[index]);
		entry.form ??= comparable(entry.file);
		if (entry.form === path && !commonJSEnded(entry)) return true;
	}
	return false;
}
