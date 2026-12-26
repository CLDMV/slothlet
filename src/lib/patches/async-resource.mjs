/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/async-resource.mjs
 *	@Date: 2026-11-30T23:42:03-08:00 (1796110923)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T03:03:31-08:00 (1796123011)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The `AsyncResource` patch: `AsyncLocalStorage.snapshot()`, `AsyncLocalStorage.bind()` and
 * `AsyncResource` remember the caller that made them and re-enter it when they run code. Its body is in
 * `helpers/async-resource-context`.
 * @module @cldmv/slothlet/patches/async-resource
 * @internal
 *
 * @description
 * Only instances on the live runtime hold this patch: under the async runtime Node's own async context already carries
 * the store, and the live runtime keeps identity outside it, so a snapshot or resource a file made while it loaded
 * would otherwise run its code held only to the call that happened to run it. Node-only: a browser has neither class,
 * and the helper installs nothing there.
 */

import { internals as patchDeclarationInternals } from "#helpers/patch-declaration";
import { internals as asyncResourceInternals } from "#helpers/async-resource-context";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

const { definePatch } = patchDeclarationInternals("lib/patches/async-resource");

const { disableAsyncResourcePatching, enableAsyncResourcePatching } = asyncResourceInternals("lib/patches/async-resource");

export default definePatch({
	name: "async-resource",
	order: 160,
	runtimes: "live",
	hosts: "node",
	keys: [
		["node:async_hooks.AsyncLocalStorage", "snapshot"],
		["node:async_hooks.AsyncLocalStorage", "bind"],
		["node:async_hooks", "AsyncResource"]
	],
	install: enableAsyncResourcePatching,
	uninstall: disableAsyncResourcePatching
});
