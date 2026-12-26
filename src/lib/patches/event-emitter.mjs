/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/event-emitter.mjs
 *	@Date: 2026-11-30T23:42:04-08:00 (1796110924)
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
 * @fileoverview The `EventEmitter` patch: `on`, `once`, `prependListener`, `prependOnceListener`, `removeListener`,
 * `rawListeners` and `removeAllListeners` carry the registering module's identity and async store into the listener.
 * Its body is in `helpers/eventemitter-context`.
 * @module @cldmv/slothlet/patches/event-emitter
 * @internal
 *
 * @description
 * A listener registered in a `run()` / `scope()` keeps the run's count until it is taken off its emitter or the emitter
 * is collected. Once the patch is fully off, `release` gives every wrapper still attached its listener as it was
 * registered and drops what it captured (#605), so nothing is left that only the patched entry points could undo.
 */

import { internals as patchDeclarationInternals } from "#helpers/patch-declaration";
import { internals as eventEmitterInternals } from "#helpers/eventemitter-context";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

const { definePatch } = patchDeclarationInternals("lib/patches/event-emitter");

const { enableEventEmitterPatching, disableEventEmitterPatching, cleanupEventEmitterResources } =
	eventEmitterInternals("lib/patches/event-emitter");

export default definePatch({
	name: "event-emitter",
	order: 100,
	runtimes: "every",
	hosts: "every",
	keys: [
		["node:events.EventEmitter.prototype", "on"],
		["node:events.EventEmitter.prototype", "addListener"],
		["node:events.EventEmitter.prototype", "once"],
		["node:events.EventEmitter.prototype", "prependListener"],
		["node:events.EventEmitter.prototype", "prependOnceListener"],
		["node:events.EventEmitter.prototype", "removeListener"],
		["node:events.EventEmitter.prototype", "off"],
		["node:events.EventEmitter.prototype", "rawListeners"],
		["node:events.EventEmitter.prototype", "removeAllListeners"]
	],
	install: enableEventEmitterPatching,
	uninstall: disableEventEmitterPatching,
	release: cleanupEventEmitterResources
});
