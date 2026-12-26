/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/event-handler-attributes.mjs
 *	@Date: 2026-11-30T23:42:15-08:00 (1796110935)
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
 * @fileoverview The event-handler-attributes patch: assigning an IDL `on*` handler property pins the assigned handler
 * to the module that assigned it. Its body is in `helpers/eventtarget-property-context`.
 * @module @cldmv/slothlet/patches/event-handler-attributes
 * @internal
 *
 * @description
 * The `on*` accessors live on each interface's own prototype — `EventSource.prototype.onopen`, `WebSocket.prototype.onmessage`,
 * the global object's own handlers in a window or worker — and are discovered there at run time, so the patch has no
 * static key list: `keys` is empty, and the registry's tier-2 list deliberately holds nothing for it (the accessors it
 * wraps answer `isOriginal` false). `uninstall` gives every target still holding a wrapper its handler as it was
 * assigned and puts the original accessor back, so nothing lingers.
 */

import { internals as patchDeclarationInternals } from "#helpers/patch-declaration";
import { internals as eventTargetPropertyInternals } from "#helpers/eventtarget-property-context";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

const { definePatch } = patchDeclarationInternals("lib/patches/event-handler-attributes");

const { enableEventTargetPropertyPatching, disableEventTargetPropertyPatching } = eventTargetPropertyInternals(
	"lib/patches/event-handler-attributes"
);

export default definePatch({
	name: "event-handler-attributes",
	order: 130,
	runtimes: "every",
	hosts: "every",
	keys: [],
	install: enableEventTargetPropertyPatching,
	uninstall: disableEventTargetPropertyPatching
});
