/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/code-capabilities.mjs
 *	@Date: 2026-11-30T21:16:03-08:00 (1796102163)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T02:14:53-08:00 (1797761693)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The built-in capability entry points: the function constructors by every route, the `vm` compile
 * functions, `Module.prototype._compile`, `process.binding`, `module.register`/`registerHooks`, and the heap snapshots,
 * `queryObjects()` and `setFlagsFromString()` of `node:v8`, wrapped while any instance holds the
 * patch. Its body is in `helpers/capability-context`.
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
		["node:v8", "getHeapSnapshot"],
		["node:v8", "writeHeapSnapshot"],
		["node:v8", "setHeapSnapshotNearHeapLimit"],
		["node:v8", "queryObjects"],
		["node:v8", "setFlagsFromString"]
	],
	install: installCapabilityWrappers,
	uninstall: removeCapabilityWrappers,
	hold: holdCapabilityCheck,
	drop: releaseCapabilityCheck
});
