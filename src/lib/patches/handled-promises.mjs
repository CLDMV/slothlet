/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/handled-promises.mjs
 *	@Date: 2026-12-02T09:00:00-08:00 (1796230800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T17:12:04-08:00 (1796260324)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The handled-promises patch: the engine's promise hook that tells a handler of a call's promise from
 * slothlet's own reactions (#745), so a rejected promise a call hands back counts as handled when the file's own
 * promise has a handler. Its hold and release live in `helpers/promise-context`.
 * @module @cldmv/slothlet/patches/handled-promises
 * @internal
 *
 * @description
 * Every instance holds it, from its first load until its shutdown: held before any of the instance's files is
 * evaluated, so a handler a file attaches at its top level is seen. Where the engine has no promise hook (a browser)
 * the hold counts nothing to install, and the `then` patch tells reactions there. As a patch it rides the lifecycle
 * every patch rides: held per instance ID, retained across a restart, and released by a failed first load, a
 * shutdown, or the collection of an instance dropped without one.
 */

import { internals as patchDeclarationInternals } from "#helpers/patch-declaration";
import { internals as promiseContextInternals } from "#helpers/promise-context";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

const { definePatch } = patchDeclarationInternals("lib/patches/handled-promises");

const { holdHandledPromises, releaseHandledPromises } = promiseContextInternals("lib/patches/handled-promises");

export default definePatch({
	name: "handled-promises",
	order: 105,
	runtimes: "every",
	hosts: "every",
	keys: [],
	install: holdHandledPromises,
	uninstall: releaseHandledPromises
});
