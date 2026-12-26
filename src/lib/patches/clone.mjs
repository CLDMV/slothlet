/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/clone.mjs
 *	@Date: 2026-11-30T23:42:22-08:00 (1796110942)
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
 * @fileoverview The clone patch: `structuredClone`, the platform's `postMessage` and `v8.serialize` take slothlet's
 * views of another module's data instead of refusing them. Its body is in `helpers/clone-context`.
 * @module @cldmv/slothlet/patches/clone
 * @internal
 *
 * @description
 * A wrapper hands the value it was given to the platform's own function first, and only when that refuses it looks for
 * slothlet's views and api nodes in it and hands a copy of the plain data instead. Nothing is handed out that the patch
 * would have to undo: every entry point is restored at `uninstall`, and the sites the helper found at load (a browser's
 * `window.postMessage`, the Node builtins) are simply absent where the platform has none of them.
 */

import { internals as patchDeclarationInternals } from "#helpers/patch-declaration";
import { internals as cloneInternals } from "#helpers/clone-context";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

const { definePatch } = patchDeclarationInternals("lib/patches/clone");

const { enableClonePatching, disableClonePatching } = cloneInternals("lib/patches/clone");

export default definePatch({
	name: "clone",
	order: 190,
	runtimes: "every",
	hosts: "every",
	keys: [
		["globalThis", "structuredClone"],
		["globalThis", "postMessage"],
		["MessagePort.prototype", "postMessage"],
		["BroadcastChannel.prototype", "postMessage"],
		["Worker.prototype", "postMessage"],
		["node:v8", "serialize"],
		["node:worker_threads.Worker.prototype", "postMessage"]
	],
	install: enableClonePatching,
	uninstall: disableClonePatching
});
