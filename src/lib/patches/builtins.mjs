/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins.mjs
 *	@Date: 2026-12-01T00:00:00-08:00 (1796112000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T03:03:33-08:00 (1796123013)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The built-in brand patches: every holder takes one token from the process-wide registry
 * (`globalThis[Symbol.for("cldmv.slothlet.builtins")]`), and the registry keeps its wrappers installed while any token
 * of any copy is live.
 * @module @cldmv/slothlet/patches/builtins
 * @internal
 *
 * @description
 * The registry owns the wrappers, the count and the install/uninstall cycle; this declaration only counts. `install`
 * and `uninstall` do nothing: the registry installs when its count leaves 0 and restores what it changed when the
 * count returns to 0, across every copy loaded in the process. Each holder (an instance ID, or a reload/restart
 * lifecycle token) takes its own token in `hold` and gives it back in `drop`; the tokens stay in this file's closure,
 * never on an instance or anything module code reaches. An instance holder's token is tied to the instance object, so
 * an instance collected without `shutdown()` gives its token back too.
 *
 * Its order is the lowest, so the registry's token is taken before any other patch holds and given back after every
 * other patch has dropped. It wraps no Part A entry point, so it lists no keys. Brand patches are on for every
 * instance, with no switch (design D3). A copy that runs with no registry (none it can use) holds nothing here.
 */

import { internals as patchDeclarationInternals } from "#helpers/patch-declaration";
import { builtinsRegistry, Map, MapMethods } from "#helpers/intrinsics";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

const { definePatch } = patchDeclarationInternals("lib/patches/builtins");

/**
 * Each holder's registry token.
 * @type {Map<string, object>}
 * @private
 */
const tokens = new Map();

/**
 * Take one registry token for a holder.
 * @param {string} holder - An instance ID or a lifecycle token.
 * @param {object|null} instance - The instance for an instance holder, null for a lifecycle token.
 * @returns {void}
 * @private
 */
function holdRegistryToken(holder, instance) {
	if (builtinsRegistry === null || MapMethods.has(tokens, holder)) return;
	MapMethods.set(tokens, holder, builtinsRegistry.acquire(instance ?? undefined));
}

/**
 * Give a holder's registry token back.
 * @param {string} holder - The holder.
 * @returns {void}
 * @private
 */
function dropRegistryToken(holder) {
	const token = MapMethods.get(tokens, holder);
	if (token === undefined) return;
	MapMethods.delete(tokens, holder);
	builtinsRegistry.release(token);
}

/**
 * Nothing to do: the registry installs and uninstalls by its own count.
 * @returns {void}
 * @private
 */
function byTheRegistry() {}

export default definePatch({
	name: "builtins",
	order: 10,
	runtimes: "every",
	hosts: "every",
	keys: [],
	install: byTheRegistry,
	uninstall: byTheRegistry,
	hold: holdRegistryToken,
	drop: dropRegistryToken
});
