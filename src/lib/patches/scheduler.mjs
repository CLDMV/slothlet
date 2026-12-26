/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/scheduler.mjs
 *	@Date: 2026-11-30T23:42:10-08:00 (1796110930)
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
 * @fileoverview The scheduler patch: the timer, microtask and task entry points of the global, `process.nextTick` and
 * `node:timers` pin their callbacks to the module that scheduled them, and the clearing functions and the handle
 * prototypes' clearing methods release a run's count of the work behind a handle. Its body is in
 * `helpers/scheduler-context`.
 * @module @cldmv/slothlet/patches/scheduler
 * @internal
 *
 * @description
 * Nothing a callback or a handle holds needs the patch to undo: a callback scheduled under it runs its wrapper once,
 * which releases the count it took, a handle is cleared by the wrapper already scheduled behind it or by the clearing
 * patch, and the ids of handles still held outlive an uninstall on purpose, so a run kept across a `restart()` clears
 * its timers by them (see `HELD` in the helper). Every entry point is restored at `uninstall`, so no `pending`.
 */

import { internals as patchDeclarationInternals } from "#helpers/patch-declaration";
import { internals as schedulerInternals } from "#helpers/scheduler-context";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

const { definePatch } = patchDeclarationInternals("lib/patches/scheduler");

const { enableSchedulerPatching, disableSchedulerPatching } = schedulerInternals("lib/patches/scheduler");

export default definePatch({
	name: "scheduler",
	order: 110,
	runtimes: "every",
	hosts: "every",
	keys: [
		["globalThis", "setTimeout"],
		["globalThis", "setInterval"],
		["globalThis", "setImmediate"],
		["globalThis", "queueMicrotask"],
		["globalThis", "requestAnimationFrame"],
		["globalThis", "requestIdleCallback"],
		["globalThis", "clearTimeout"],
		["globalThis", "clearInterval"],
		["globalThis", "clearImmediate"],
		["globalThis", "cancelAnimationFrame"],
		["globalThis", "cancelIdleCallback"],
		["process", "nextTick"],
		["scheduler", "postTask"],
		["node:timers", "setTimeout"],
		["node:timers", "setInterval"],
		["node:timers", "setImmediate"],
		["node:timers", "clearTimeout"],
		["node:timers", "clearInterval"],
		["node:timers", "clearImmediate"],
		["%Timeout.prototype%", "close"],
		["%Timeout.prototype%", "refresh"],
		["%Timeout.prototype%", "Symbol.dispose"],
		["%Timeout.prototype%", "Symbol.toPrimitive"],
		["%Immediate.prototype%", "Symbol.dispose"]
	],
	install: enableSchedulerPatching,
	uninstall: disableSchedulerPatching
});
