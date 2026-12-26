/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/frame-walk-forged-source-url.test.vitest.mjs
 *	@Date: 2026-12-19T15:13:19-08:00 (1797721999)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T15:55:56-08:00 (1797724556)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Evaluated code that names one of slothlet's own files in a `//# sourceURL` is read as evaluated code by
 * the frame walk, never passed over as a frame that stands for a built-in member (#1524).
 *
 * @description
 * The frame walk passes over the frames of a wrapper that stands for a built-in member: the brand-patch registry's
 * file, and the async runtime's wrapper over `AsyncResource.prototype.runInAsyncScope()`. Both are told by where the
 * frame's code was loaded from. A `//# sourceURL` names whatever the evaluating code chose, so a frame of evaluated
 * code that names either file, with the wrapper's function name, is yielded as evaluated (attributed to evaluated
 * code), the same as any other evaluated frame. A lean walk, which describes slothlet's own frames by their path alone,
 * reads such a frame as evaluated code too, not as slothlet's own. So does code compiled under the scope-entry file's
 * name (`vm.runInThisContext()` with that `filename`): it runs in a script other than the one that file was loaded as,
 * so it is read as evaluated code in both walks, with the permission system off and on, while the wrapper's own frames
 * are still passed over.
 * @module tests/vitests/suites/context/frame-walk-forged-source-url
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { AsyncResource } from "node:async_hooks";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import vm from "node:vm";
import "#helpers/intrinsics";
import { FRAMEWORK_DIR, runtime_captureFrames } from "#handlers/frame-placement";
import slothlet from "@cldmv/slothlet";

/**
 * Evaluate a function named `name` whose source names `file` (below slothlet's own folder) as its `//# sourceURL`,
 * run a capture through it, and answer the frame the evaluated function ran in.
 * @param {string} name - The evaluated function's name.
 * @param {string} file - The file named, relative to slothlet's own folder.
 * @param {boolean} [lean] - Read the capture as a lean walk does, which describes slothlet's own frames by path alone.
 * @returns {object|undefined} The evaluated function's frame, as the walk yields it.
 */
function forgedFrame(name, file, lean = false) {
	const sourceURL = `file://${FRAMEWORK_DIR}/${file}`;
	const forged = (0, eval)(`(function ${name}(capture) { return capture(); })\n//# sourceURL=${sourceURL}`);
	const capture = forged(() => runtime_captureFrames(32));
	const frames = lean ? [...capture.lean()] : [...capture];
	return frames.find((frame) => frame.location === sourceURL);
}

describe("frame walk > evaluated code naming slothlet's own file", () => {
	it("a frame naming the async runtime's scope-entry file with a wrapper's prefixed name is yielded as evaluated", () => {
		const frame = forgedFrame("slothlet_asBuiltin_runInAsyncScope", "lib/handlers/context-async.mjs");
		expect(frame?.evaluated).toBe(true);
	});

	it("a frame naming the async runtime's scope-entry file with the wrapper's name is yielded as evaluated", () => {
		const frame = forgedFrame("runInAsyncScope", "lib/handlers/context-async.mjs");
		expect(frame?.evaluated).toBe(true);
	});

	it("a lean walk yields a frame naming one of slothlet's own files as evaluated, not as slothlet's own", () => {
		const frame = forgedFrame("read", "lib/handlers/context-async.mjs", true);
		expect(frame?.evaluated).toBe(true);
	});

	it("a frame naming the brand-patch registry's file is yielded as evaluated", () => {
		const frame = forgedFrame("get", "lib/helpers/builtins-registry.mjs");
		expect(frame?.evaluated).toBe(true);
	});
});

/**
 * Compile a function named `name` with `vm.runInThisContext()` under the file name of `file` (below slothlet's own
 * folder), run a capture through it, and answer the frame the compiled function ran in.
 * @param {string} name - The compiled function's name.
 * @param {string} file - The file named, relative to slothlet's own folder.
 * @param {boolean} [lean] - Read the capture as a lean walk does.
 * @returns {object|undefined} The compiled function's frame, as the walk yields it.
 */
function compiledFrame(name, file, lean = false) {
	const filename = `${FRAMEWORK_DIR}/${file}`;
	const compiled = vm.runInThisContext(`(function ${name}(capture) { return capture(); })`, { filename });
	const capture = compiled(() => runtime_captureFrames(32));
	const frames = lean ? [...capture.lean()] : [...capture];
	return frames.find((frame) => frame.path === filename);
}

const ROOT = path.join(process.cwd(), "tmp", "frame-walk-forged-source-url");

describe.each([
	["permissions off", undefined],
	["permissions on", { mode: "on", policy: "allow", rules: [{ caller: "guest.**", target: "job.**", effect: "deny" }] }]
])("frame walk > code compiled under the name of the async runtime's scope-entry file > %s", (_name, permissions) => {
	let api;

	beforeAll(async () => {
		rmSync(ROOT, { recursive: true, force: true });
		mkdirSync(path.join(ROOT, "api", "guest"), { recursive: true });
		writeFileSync(path.join(ROOT, "api", "guest", "guest.mjs"), "export function ping() {\n\treturn 1;\n}\n");
		api = await slothlet({ base: path.join(ROOT, "api"), runtime: "async", silent: true, ...(permissions ? { permissions } : {}) });
	});

	afterAll(async () => {
		await api?.shutdown();
		api = null;
		rmSync(ROOT, { recursive: true, force: true });
	});

	it.each(["runInAsyncScope", "slothlet_asBuiltin_enteredScope"])(
		"a frame of a compiled function named %s is yielded as evaluated",
		(name) => {
			const frame = compiledFrame(name, "lib/handlers/context-async.mjs");
			expect(frame?.evaluated).toBe(true);
		}
	);

	it.each(["runInAsyncScope", "slothlet_asBuiltin_enteredScope"])(
		"a lean walk yields a frame of a compiled function named %s as evaluated, not as slothlet's own",
		(name) => {
			const frame = compiledFrame(name, "lib/handlers/context-async.mjs", true);
			expect(frame?.evaluated).toBe(true);
		}
	);

	it("the wrapper's own frames are still passed over", () => {
		const file = `${FRAMEWORK_DIR}/lib/handlers/context-async.mjs`;
		const frames = new AsyncResource("job").runInAsyncScope(() => [...runtime_captureFrames(32)]);
		expect(frames.filter((frame) => frame.path === file)).toEqual([]);
	});
});
