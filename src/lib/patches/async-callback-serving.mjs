/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/async-callback-serving.mjs
 *	@Date: 2026-11-30T23:42:17-08:00 (1796110937)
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
 * @fileoverview The async callback-serving patch: `crypto.randomInt(…, cb)` hands its value to the callback through
 * `process.nextTick()`, in the async context the call was made in. Its body is in `helpers/node-callback-context`.
 * @module @cldmv/slothlet/patches/async-callback-serving
 * @internal
 *
 * @description
 * Only instances on the async runtime hold this patch. Node serves `crypto.randomInt` from a shared cache of random
 * bytes; a call that finds it empty waits on one shared refill, and every waiting callback is called from the async
 * context of the call that started it, so `AsyncLocalStorage` would hand a second flow the first one's store. The
 * wrapper takes the value from the synchronous form, which refills the cache in place, and delivers it the way Node
 * delivers every value the cache already holds. No other covered function mixes flows this way, so this is the one
 * member it replaces.
 */

import { internals as patchDeclarationInternals } from "#helpers/patch-declaration";
import { internals as nodeCallbackInternals } from "#helpers/node-callback-context";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

const { definePatch } = patchDeclarationInternals("lib/patches/async-callback-serving");

const { disableAsyncCallbackServing, enableAsyncCallbackServing } = nodeCallbackInternals("lib/patches/async-callback-serving");

export default definePatch({
	name: "async-callback-serving",
	order: 180,
	runtimes: "async",
	hosts: "node",
	keys: [["node:crypto", "randomInt"]],
	install: enableAsyncCallbackServing,
	uninstall: disableAsyncCallbackServing
});
