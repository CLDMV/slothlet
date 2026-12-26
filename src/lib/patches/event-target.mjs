/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/event-target.mjs
 *	@Date: 2026-11-30T21:16:03-08:00 (1796102163)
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
 * @fileoverview The `EventTarget` patch: `addEventListener` and `removeEventListener` carry the registering module's
 * identity and async store into the listener. Its body is in `helpers/eventtarget-context`.
 * @module @cldmv/slothlet/patches/event-target
 * @internal
 *
 * @description
 * A listener wrapped under the patch is removed by the listener code passed, which only the patched
 * `removeEventListener` maps to its wrapper. So while wrapped listeners are attached (`pending()`), uninstalling keeps
 * that one method in place and calls `settled()` once the last of them is gone (#1076).
 */

import { internals as patchDeclarationInternals } from "#helpers/patch-declaration";
import { internals as eventTargetInternals } from "#helpers/eventtarget-context";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

const { definePatch } = patchDeclarationInternals("lib/patches/event-target");

const { enableEventTargetPatching, disableEventTargetPatching, eventTargetPending } = eventTargetInternals("lib/patches/event-target");

export default definePatch({
	name: "event-target",
	order: 120,
	runtimes: "every",
	hosts: "every",
	keys: [
		["EventTarget.prototype", "addEventListener"],
		["EventTarget.prototype", "removeEventListener"]
	],
	install: enableEventTargetPatching,
	uninstall: disableEventTargetPatching,
	pending: eventTargetPending
});
