/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/promise-hooks.mjs
 *	@Date: 2026-12-30T13:53:45-08:00 (1798667625)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:42:39-08:00 (1798825359)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The promise-hooks patch: a promise slothlet's own code made is not handed to a promise hook a module
 * installed (#1784). Its body is in `helpers/hook-context`.
 * @module @cldmv/slothlet/patches/promise-hooks
 * @internal
 *
 * @description
 * The loaders' promises settle with a module's raw exports — Node's own `import()` promise for a module file first of
 * all — and the guard decides, as each promise is made, whether the hook it fires for is one a module installed and
 * whether the promise is one a module's or the host's code made (see `helpers/hook-context`). The host's hooks are
 * handed everything as before, and slothlet's own hooks hold the registration functions as they were when slothlet
 * loaded. Every entry point is restored at `uninstall`.
 */

import { internals as patchDeclarationInternals } from "#helpers/patch-declaration";
import { internals as hookContextInternals } from "#helpers/hook-context";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

const { definePatch } = patchDeclarationInternals("lib/patches/promise-hooks");

const { enableHookGuardPatching, disableHookGuardPatching } = hookContextInternals("lib/patches/promise-hooks");

export default definePatch({
	name: "promise-hooks",
	order: 195,
	runtimes: "every",
	hosts: "every",
	keys: [
		["node:v8.promiseHooks", "onInit"],
		["node:v8.promiseHooks", "onBefore"],
		["node:v8.promiseHooks", "onAfter"],
		["node:v8.promiseHooks", "onSettled"],
		["node:v8.promiseHooks", "createHook"],
		["node:async_hooks", "createHook"]
	],
	install: enableHookGuardPatching,
	uninstall: disableHookGuardPatching
});
