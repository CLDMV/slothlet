/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/code-capabilities.mjs
 *	@Date: 2026-11-30T21:16:03-08:00 (1796102163)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T02:28:01-08:00 (1797762481)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The built-in capability entry points: the function constructors by every route, the `vm` compile
 * functions, `Module.prototype._compile`, `process.binding` and `module.register`/`registerHooks`, wrapped while any
 * instance holds the patch. Also the inspector's entry points: `inspector.Session`'s `connect`, `connectToMainThread`
 * and `post`, `inspector.open`, `inspector.url`, `process._debugProcess`, `process.kill` and `process._kill`. Its body
 * is in `helpers/capability-context`.
 * @module @cldmv/slothlet/patches/code-capabilities
 * @internal
 *
 * @description
 * The wrappers and the checks they ask are separate. The patch manager installs the wrappers with the first holder and
 * removes them with the last; each instance registers its own check in `hold` and releases it in `drop`. A reload holds
 * the new ID (and registers its check) before it lets the old one go, so the entry points stay wrapped and the instance
 * is checked once per call. A restart keeps the wrappers through a lifecycle token, which registers no check: between
 * the teardown and the rebuild's load no instance's check is registered.
 */

import { internals as patchDeclarationInternals } from "#helpers/patch-declaration";
import { internals as capabilityContextInternals } from "#helpers/capability-context";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

const { definePatch } = patchDeclarationInternals("lib/patches/code-capabilities");

const { installCapabilityWrappers, removeCapabilityWrappers, holdCapabilityCheck, releaseCapabilityCheck } =
	capabilityContextInternals("lib/patches/code-capabilities");

export default definePatch({
	name: "code-capabilities",
	order: 210,
	runtimes: "every",
	hosts: "every",
	keys: [
		["Function.prototype", "constructor"],
		["%AsyncFunction.prototype%", "constructor"],
		["%GeneratorFunction.prototype%", "constructor"],
		["%AsyncGeneratorFunction.prototype%", "constructor"],
		["globalThis", "Function"],
		["node:vm", "runInThisContext"],
		["node:vm", "runInNewContext"],
		["node:vm", "runInContext"],
		["node:vm", "compileFunction"],
		["node:vm", "createScript"],
		["node:vm", "Script"],
		["node:vm", "SourceTextModule"],
		["node:module.Module.prototype", "_compile"],
		["process", "binding"],
		["node:module", "registerHooks"],
		["node:module", "register"],
		["node:inspector.Session.prototype", "connect"],
		["node:inspector.Session.prototype", "connectToMainThread"],
		["node:inspector.Session.prototype", "post"],
		["node:inspector", "open"],
		["node:inspector", "url"],
		["node:inspector/promises.Session.prototype", "post"],
		["process", "_debugProcess"],
		["process", "kill"],
		["process", "_kill"]
	],
	install: installCapabilityWrappers,
	uninstall: removeCapabilityWrappers,
	hold: holdCapabilityCheck,
	drop: releaseCapabilityCheck
});
