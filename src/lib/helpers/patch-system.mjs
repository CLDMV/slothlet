/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/patch-system.mjs
 *	@Date: 2026-11-30T21:14:37-08:00 (1796102077)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T01:52:20-08:00 (1796118740)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The patch manager: installs and removes slothlet's process-wide patches (the declarations in
 * `src/lib/patches/`) as instances and lifecycle tokens hold and release them.
 * @module @cldmv/slothlet/helpers/patch-system
 * @internal
 *
 * @description
 * A patch is process-wide: what it replaces (a built-in's member, a Node function) is shared by every instance in the
 * process. So each patch keeps a set of holders, and is installed when its set goes from empty to one and uninstalled
 * when it goes back to empty. A holder is an instance ID or a lifecycle token: a restart holds what the instance held
 * under a token from before its teardown until after the rebuild's load, so nothing comes off in between.
 *
 * - Installs run in ascending `order`, uninstalls in descending `order`.
 * - A declaration's `runtimes` and `hosts` decide which holders hold it at all.
 * - `hold(holder, instance)` runs for every holder once its install is done; `drop(holder)` runs before the release
 *   that may uninstall it. `instance` is null for a lifecycle token.
 * - A patch that still has things handed out that only it can undo (`pending() > 0` at uninstall) keeps what it needs
 *   until it calls `settled()`; `release()` runs then, once, unless a holder came back first.
 *
 * One manager per copy of slothlet, over the generated index; {@link createPatchManager} builds others over given
 * declarations, for tests.
 */

import {
	FinalizationRegistry,
	FinalizationRegistryMethods,
	Map,
	MapMethods,
	Objects,
	Set,
	SetMethods,
	TypeError
} from "#helpers/intrinsics";
import { guardInternal, isOwnTopLevelOf, ownBindingsRefusal } from "#helpers/instance-imports";
import { isNode } from "#helpers/platform";
import { internals as patchDeclarationInternals } from "#helpers/patch-declaration";
import declarations from "#patches/index";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

const { rawOf } = patchDeclarationInternals("lib/helpers/patch-system");

/**
 * Whether a declaration's `hosts` lets it be held here.
 * @param {string} hosts - The field.
 * @returns {boolean} True when it does.
 * @private
 */
function onThisHost(hosts) {
	if (hosts === "every") return true;
	return hosts === "node" ? isNode === true : isNode !== true;
}

/**
 * Whether a declaration's `runtimes` lets an instance of a runtime hold it.
 * @param {string} runtimes - The field.
 * @param {string} runtime - `"live"` for the live context runtime, anything else for the async one.
 * @returns {boolean} True when it does.
 * @private
 */
function forRuntime(runtimes, runtime) {
	if (runtimes === "every") return true;
	return runtimes === "live" ? runtime === "live" : runtime !== "live";
}

/**
 * Build a manager over a list of declarations.
 * @param {ReadonlyArray<object>} list - Declarations made by `definePatch`.
 * @returns {Readonly<{hold: Function, release: Function, retain: Function, status: Function}>} The manager.
 * @throws {TypeError} When an entry was not made by `definePatch`, or two share a name or an order.
 * @private
 */
function buildManager(list) {
	/**
	 * Each declaration's state, in ascending order.
	 * @type {Array<{declaration: object, raw: object, holders: Set<string>, installed: boolean, lingering: boolean, context: object}>}
	 */
	const entries = [];
	for (let index = 0; index < list.length; index++) {
		const declaration = list[index];
		const raw = rawOf(declaration);
		if (raw === undefined) throw new TypeError(`slothlet patch manager: entry ${index} is not a declaration made by definePatch`);
		for (let other = 0; other < entries.length; other++) {
			if (entries[other].declaration.name === declaration.name)
				throw new TypeError(`slothlet patch manager: two patches named "${declaration.name}"`);
			if (entries[other].declaration.order === declaration.order)
				throw new TypeError(
					`slothlet patch manager: "${declaration.name}" and "${entries[other].declaration.name}" share order ${declaration.order}`
				);
		}
		const entry = { declaration, raw, holders: new Set(), installed: false, lingering: false, context: null };
		entry.context = Objects.freeze({ __proto__: null, settled: () => settle(entry) });
		// Insertion sort by order: the lists are short.
		let at = entries.length;
		while (at > 0 && entries[at - 1].declaration.order > declaration.order) {
			entries[at] = entries[at - 1];
			at--;
		}
		entries[at] = entry;
	}

	/**
	 * What each holder holds, in ascending order.
	 * @type {Map<string, object[]>}
	 */
	const held = new Map();

	/**
	 * What lets each instance holder go when its instance is collected without shutting down, by holder (see
	 * {@link collected}).
	 * @type {Map<string, object>}
	 */
	const unregisterTokens = new Map();

	/**
	 * Lets an instance holder go once its instance is collected: an instance dropped without `shutdown()` holds no patch
	 * after it is gone. What went wrong in the release has no one to answer to by then, so it is not thrown.
	 * @type {FinalizationRegistry<string>}
	 */
	const collected = new FinalizationRegistry((holder) => {
		try {
			release(holder);
		} catch {
			// The instance is gone: no caller to report to (a drop or uninstall that throws runs again on the next holder).
		}
	});

	/**
	 * A patch kept partly on for things it handed out reports they are gone: its release runs, once, unless a holder came
	 * back and installed it again first.
	 * @param {object} entry - The patch.
	 * @returns {void}
	 */
	function settle(entry) {
		if (!entry.lingering) return;
		entry.lingering = false;
		if (SetMethods.size(entry.holders) === 0 && entry.raw.release) entry.raw.release();
	}

	/**
	 * Add a holder to the given patches, installing each that had none, then registering the holder with each.
	 * @param {string} holder - The holder.
	 * @param {object[]} chosen - The patches, ascending.
	 * @param {object|null} instance - The instance, or null for a lifecycle token.
	 * @returns {void}
	 * @throws {*} The first error an install or a hold threw, once every patch has been gone through.
	 */
	function add(holder, chosen, instance) {
		MapMethods.set(held, holder, chosen);
		let failed = false;
		let first;
		for (let index = 0; index < chosen.length; index++) {
			const entry = chosen[index];
			SetMethods.add(entry.holders, holder);
			if (SetMethods.size(entry.holders) !== 1) continue;
			// A holder came back while the patch still kept part of itself on: its release is not due this time.
			entry.lingering = false;
			entry.installed = true;
			try {
				entry.raw.install(entry.context);
			} catch (error) {
				if (!failed) first = error;
				failed = true;
			}
		}
		for (let index = 0; index < chosen.length; index++) {
			const { raw } = chosen[index];
			if (!raw.hold) continue;
			try {
				raw.hold(holder, instance);
			} catch (error) {
				if (!failed) first = error;
				failed = true;
			}
		}
		if (failed) throw first;
	}

	/**
	 * Hold every patch the holder's runtime and this host call for.
	 * @param {string} holder - An instance ID.
	 * @param {{runtime?: string, instance?: object|null}} [options] - Its context runtime and the instance.
	 * @returns {void}
	 */
	function hold(holder, options) {
		if (MapMethods.has(held, holder)) return;
		const runtime = options?.runtime;
		const chosen = [];
		for (let index = 0; index < entries.length; index++) {
			const { declaration } = entries[index];
			if (onThisHost(declaration.hosts) && forRuntime(declaration.runtimes, runtime)) chosen[chosen.length] = entries[index];
		}
		const instance = options?.instance ?? null;
		if (instance !== null && (typeof instance === "object" || typeof instance === "function")) {
			const token = Objects.freeze({ __proto__: null });
			MapMethods.set(unregisterTokens, holder, token);
			FinalizationRegistryMethods.register(collected, instance, holder, token);
		}
		add(holder, chosen, instance);
	}

	/**
	 * Hold, under a lifecycle token, exactly what another holder holds now.
	 * @param {string} token - The token.
	 * @param {string} fromHolder - The holder whose patches it takes.
	 * @returns {void}
	 */
	function retain(token, fromHolder) {
		if (MapMethods.has(held, token)) return;
		const from = MapMethods.get(held, fromHolder);
		if (from === undefined) return;
		const chosen = [];
		for (let index = 0; index < from.length; index++) chosen[index] = from[index];
		add(token, chosen, null);
	}

	/**
	 * Let a holder go: drop it from each patch it holds, and uninstall each that no one holds any more.
	 * @param {string} holder - The holder.
	 * @returns {void}
	 * @throws {*} The first error a drop, an uninstall or a release threw, once every patch has been gone through.
	 */
	function release(holder) {
		const chosen = MapMethods.get(held, holder);
		if (chosen === undefined) return;
		MapMethods.delete(held, holder);
		const token = MapMethods.get(unregisterTokens, holder);
		if (token !== undefined) {
			MapMethods.delete(unregisterTokens, holder);
			FinalizationRegistryMethods.unregister(collected, token);
		}
		let failed = false;
		let first;
		for (let index = chosen.length - 1; index >= 0; index--) {
			const { raw } = chosen[index];
			if (!raw.drop) continue;
			try {
				raw.drop(holder);
			} catch (error) {
				if (!failed) first = error;
				failed = true;
			}
		}
		for (let index = chosen.length - 1; index >= 0; index--) {
			const entry = chosen[index];
			if (!SetMethods.delete(entry.holders, holder) || SetMethods.size(entry.holders) !== 0) continue;
			entry.installed = false;
			try {
				entry.raw.uninstall(entry.context);
				if (entry.raw.pending && entry.raw.pending() > 0) entry.lingering = true;
				else if (entry.raw.release) entry.raw.release();
			} catch (error) {
				if (!failed) first = error;
				failed = true;
			}
		}
		if (failed) throw first;
	}

	/**
	 * Each patch's state now.
	 * @returns {Readonly<Record<string, Readonly<{installed: boolean, holders: number, lingering: boolean}>>>} By name.
	 */
	function status() {
		const result = { __proto__: null };
		for (let index = 0; index < entries.length; index++) {
			const entry = entries[index];
			result[entry.declaration.name] = Objects.freeze({
				installed: entry.installed,
				holders: SetMethods.size(entry.holders),
				lingering: entry.lingering
			});
		}
		return Objects.freeze(result);
	}

	return Objects.freeze({ __proto__: null, hold, release, retain, status });
}

/**
 * This copy's manager, over the declarations in `src/lib/patches/`.
 * @type {ReturnType<typeof buildManager>}
 * @private
 */
const MANAGER = buildManager(declarations);

/**
 * Hold the patches an instance calls for under its ID: each installs with its first holder.
 * @param {string} holder - The instance ID.
 * @param {{runtime: string, instance: object}} options - `"live"` or `"async"`, and the instance.
 * @returns {void}
 * @private
 */
function holdPatches(holder, options) {
	MANAGER.hold(holder, options);
}

/**
 * Let a holder go: each patch it was the last holder of comes off.
 * @param {string} holder - An instance ID or a lifecycle token.
 * @returns {void}
 * @private
 */
function releasePatches(holder) {
	MANAGER.release(holder);
}

/**
 * Hold, under a lifecycle token, exactly what a holder holds now (a restart, across its teardown and rebuild).
 * @param {string} token - The token.
 * @param {string} fromHolder - The holder.
 * @returns {void}
 * @private
 */
function retainPatches(token, fromHolder) {
	MANAGER.retain(token, fromHolder);
}

/**
 * Each of this copy's patches, as it stands now.
 * @returns {Readonly<Record<string, Readonly<{installed: boolean, holders: number, lingering: boolean}>>>} By name.
 * @internal
 * @example
 * patchStatus()["event-target"].installed; // true while an instance is up
 */
function patchStatus() {
	return MANAGER.status();
}

/**
 * A manager of its own over given declarations, sharing nothing with this copy's.
 * @param {ReadonlyArray<object>} list - Declarations made by `definePatch`.
 * @returns {Readonly<{hold: Function, release: Function, retain: Function, status: Function}>} The manager.
 * @internal
 * @example
 * const manager = createPatchManager([declaration]);
 * manager.hold("a", { runtime: "async", instance: null });
 */
function createPatchManager(list) {
	return buildManager(list);
}

/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`).
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer) {
	if (!mayTakeInternals(consumer, ["slothlet"])) throw ownBindingsRefusal("lib/helpers/patch-system", import.meta.url);
	return { holdPatches, releasePatches, retainPatches };
}

/**
 * The files of slothlet's own that took this file's bindings (see {@link internals}). A `var` with no initializer, so a
 * file can take them before this file's top level has run, and that run does not reset what was taken.
 * @type {object|undefined}
 * @private
 */
var internalsTaken;

/**
 * Whether a file may take this file's bindings: it is one of those listed, and has not taken them yet.
 * @param {string} consumer - The file asking.
 * @param {string[]} consumers - The files that take them.
 * @returns {boolean} True, once, for each file listed.
 * @private
 */
function mayTakeInternals(consumer, consumers) {
	if (internalsTaken === undefined) internalsTaken = { __proto__: null };
	let listed = false;
	for (let i = 0; i < consumers.length; i++) if (consumers[i] === consumer) listed = true;
	if (!listed || typeof consumer !== "string") return false;
	if (internalsTaken[consumer] === true) return isOwnTopLevelOf(consumer);
	internalsTaken[consumer] = true;
	return true;
}

// The exports below answer slothlet's own files and the host only (see `guardInternal` in `helpers/instance-imports`).
/** @type {typeof createPatchManager} */
const guarded_createPatchManager = guardInternal(createPatchManager, "createPatchManager", import.meta.url);
/** @type {typeof patchStatus} */
const guarded_patchStatus = guardInternal(patchStatus, "patchStatus", import.meta.url);
export { guarded_createPatchManager as createPatchManager, guarded_patchStatus as patchStatus };
