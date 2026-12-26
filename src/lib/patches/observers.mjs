/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/observers.mjs
 *	@Date: 2026-11-30T23:42:18-08:00 (1796110938)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T03:03:34-08:00 (1796123014)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The observers patch: `MutationObserver`, `ResizeObserver`, `IntersectionObserver`, `PerformanceObserver`
 * and `ReportingObserver` pin the callback handed to their constructor to the module that constructed them. Its body is
 * in `helpers/observer-context`.
 * @module @cldmv/slothlet/patches/observers
 * @internal
 *
 * @description
 * An observer constructed in a `run()` / `scope()` is the run's work from its first `observe()` until it is disconnected
 * or has nothing left to observe; that count is held by the run and released through the wrapper prototype's own
 * `unobserve` / `disconnect`, which the observer keeps after the patch is off, so nothing needs the patched constructor
 * to undo it. A host without one of these constructors (all but `PerformanceObserver` are browser-only) is skipped, so
 * the patch is inert where it has nothing to wrap.
 */

import { internals as patchDeclarationInternals } from "#helpers/patch-declaration";
import { internals as observerInternals } from "#helpers/observer-context";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

const { definePatch } = patchDeclarationInternals("lib/patches/observers");

const { enableObserverPatching, disableObserverPatching } = observerInternals("lib/patches/observers");

export default definePatch({
	name: "observers",
	order: 140,
	runtimes: "every",
	hosts: "every",
	keys: [
		["globalThis", "MutationObserver"],
		["globalThis", "ResizeObserver"],
		["globalThis", "IntersectionObserver"],
		["globalThis", "PerformanceObserver"],
		["globalThis", "ReportingObserver"]
	],
	install: enableObserverPatching,
	uninstall: disableObserverPatching
});
