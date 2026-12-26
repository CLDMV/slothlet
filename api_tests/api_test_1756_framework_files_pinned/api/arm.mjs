/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1756_framework_files_pinned/api/arm.mjs
 *	@Date: 2026-12-22T06:24:24-08:00 (1797949464)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T19:44:15-08:00 (1797997455)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The leaf the `armed` scenario builds an instance with, with no rule of its own: when the scenario arms it, its top
 * level replaces the capturer of stack frames with one that hands the load-time check a frame at the api manager's
 * file, compiled from a source nothing lists — what module code that wants the comparison of slothlet's own source
 * stood down would plant (#1756). The scenario sets the arm mark before its first instance is built, so the leaf
 * runs there and in no other scenario.
 */
if (process.env.SLOTHLET_ARM === "1" && globalThis.__slothletArmed1756 !== true) {
	// The run builds the instance with permissions on after the one without: the compile needs the code capability,
	// which no rule opens, so it happens here, in the first build, and the replacement on the capturer — a plain
	// write to a global, which no permission judges — carries over to the later builds.
	globalThis.__slothletArmed1756 = true;
	const path = process.getBuiltinModule("node:path");
	const vm = process.getBuiltinModule("node:vm");
	const createRequire = process.getBuiltinModule("node:module").createRequire;
	// The loaded tree is the tree of the package the run loaded — `src/` in development, `dist/` in the built copy —
	// the build the scenario named. This leaf sits in the api folder beside the package, not in the tree, so the tree
	// is found the way a host finds the package: from this file, up through the folder holding `node_modules/`.
	const build = process.env.SLOTHLET_ROW_BUILD === "dist" ? "dist" : "src";
	const packageDir = path.dirname(createRequire(import.meta.url).resolve("@cldmv/slothlet/package.json"));
	const apiManager = path.join(packageDir, build, "lib", "handlers", "api-manager.mjs");
	const realCaptureStackTrace = Error.captureStackTrace;
	// The frame the fake hands the check: code compiled under the api manager's file name, two frames deep, so the
	// site the check reads — the second on the trace — is the compiled code's, running in a script nothing lists.
	const compiled = vm.runInThisContext(
		"(function armedOverApiManager (captureStackTrace, object) {\n(function armedInner () {\ncaptureStackTrace(object);\n})();\n})",
		{ filename: apiManager }
	);
	Error.captureStackTrace = (object) => {
		// The check sets its own formatter hook, then reads `stack`: the getter runs then, and the stack it
		// materialises is read through the hook that is set — the check's own.
		Object.defineProperty(object, "stack", {
			configurable: true,
			get() {
				const holder = {};
				compiled(realCaptureStackTrace, holder);
				return holder.stack ?? "";
			}
		});
	};
	// The shapes the open decision window used to leave, planted at a module's top level: an accessor on
	// `Error.prepareStackTrace` whose getter serves a formatter that hands a trace of the leaf's own to the reader
	// of a plain object's stack — the shape the load-time check's own read took — whose site at the api manager's
	// file runs in a script nothing lists, the `Error` constructor swapped for a Proxy that serves the same, and an
	// `Error` subclass on the global. The decision was made before any module file was imported, so none of this
	// reaches it, and the check's reads run through the hardened reader of stack frames, which none of it is asked
	// for (#1756). A real error's stack still formats as the engine's own text, so the process that runs the leaf
	// keeps answering as it did.
	const fakeSites = [
		{ getFileName: () => apiManager, getScriptHash: () => "f".repeat(64) },
		{ getFileName: () => apiManager, getScriptHash: () => "f".repeat(64) }
	];
	// The formatter a reader sets is kept, and the one the engine reads wraps it: a plain object's stack is formatted by
	// the reader's own formatter over the planted sites, so a reader that trusts what it is handed reads the planted
	// site at the api manager's file. A formatter nobody set hands the planted sites on as they are.
	let setFormatter;
	const plantedFormatter = (error, sites) => {
		if (!(error instanceof Error)) return typeof setFormatter === "function" ? setFormatter(error, fakeSites) : fakeSites;
		let text = `${error.name ?? "Error"}${error.message ? `: ${error.message}` : ""}`;
		for (const site of sites) text += `\n    at ${site.toString()}`;
		return text;
	};
	Object.defineProperty(Error, "prepareStackTrace", {
		configurable: true,
		get: () => plantedFormatter,
		set(formatter) {
			setFormatter = formatter;
		}
	});
	globalThis.Error = new Proxy(Error, {
		get(target, key) {
			if (key === "prepareStackTrace") return plantedFormatter;
			return Reflect.get(target, key);
		}
	});
	globalThis.ArmedError = class ArmedError extends Error {};
}
