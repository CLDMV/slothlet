/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/promise.mjs
 *	@Date: 2026-11-30T23:41:59-08:00 (1796110919)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T03:03:35-08:00 (1796123015)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The `Promise` patch: `Promise.prototype.then` pins both reactions it registers to the caller that
 * registers them, so a reaction runs as the call that handed it in. Its body is in `helpers/promise-context`.
 * @module @cldmv/slothlet/patches/promise
 * @internal
 *
 * @description
 * Only instances on the live runtime hold this patch: under the async runtime `AsyncLocalStorage` already carries the
 * store into a reaction, and the live runtime keeps identity in fields that unwind with the call, so there the reaction
 * would otherwise run with whatever identity happened to be ambient (#595). `catch` and `finally` register their
 * reactions through the promise's own `then`, so they are covered by the same patch.
 */

import { internals as patchDeclarationInternals } from "#helpers/patch-declaration";
import { internals as promiseInternals } from "#helpers/promise-context";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

const { definePatch } = patchDeclarationInternals("lib/patches/promise");

const { disablePromisePatching, enablePromisePatching } = promiseInternals("lib/patches/promise");

export default definePatch({
	name: "promise",
	order: 150,
	runtimes: "live",
	hosts: "every",
	keys: [["Promise.prototype", "then"]],
	install: enablePromisePatching,
	uninstall: disablePromisePatching
});
