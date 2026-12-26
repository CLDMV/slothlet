/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/function-source.mjs
 *	@Date: 2026-11-30T23:42:20-08:00 (1796110940)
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
 * @fileoverview The function-source patch: `Function.prototype.toString` answers the source of the function an api node
 * stands for, instead of the native-code text the language answers for a Proxy. Its body is in
 * `helpers/function-source-context`.
 * @module @cldmv/slothlet/patches/function-source
 * @internal
 *
 * @description
 * Every other receiver is passed to what the wrapper wraps with exactly what it was given, so nothing changes for any
 * other value. Slothlet's own reads of a function's text never go through the wrapper, so what the handlers decide from
 * a function's text is decided as before. Held on every host: `Function.prototype.toString` is a language member, and
 * the wrapper is inert where nothing stands for a function.
 */

import { internals as patchDeclarationInternals } from "#helpers/patch-declaration";
import { internals as functionSourceInternals } from "#helpers/function-source-context";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

const { definePatch } = patchDeclarationInternals("lib/patches/function-source");

const { disableFunctionSourcePatching, enableFunctionSourcePatching } = functionSourceInternals("lib/patches/function-source");

export default definePatch({
	name: "function-source",
	order: 200,
	runtimes: "every",
	hosts: "every",
	keys: [["Function.prototype", "toString"]],
	install: enableFunctionSourcePatching,
	uninstall: disableFunctionSourcePatching
});
