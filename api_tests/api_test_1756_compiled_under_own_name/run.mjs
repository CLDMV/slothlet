/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1756_compiled_under_own_name/run.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T01:11:34-08:00 (1797844294)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Run by `frame-walk-compiled-under-own-name` in a plain Node process (no vitest): code compiled with
 * `vm` under the file name of one of slothlet's own files, with the permission system off, and the walk's decision
 * for each frame, printed as JSON lines (#1756). In plain Node the file on disk holds the source that runs (#597),
 * so every file of slothlet's own is told by its script — `api-manager.mjs`, which each instance loads after
 * slothlet has loaded, included.
 *
 * @module api_test_1756_compiled_under_own_name.run
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import slothlet from "@cldmv/slothlet";
import { runtime_captureFrames, toComparablePath } from "#handlers/frame-placement";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// The files of slothlet's own the child probes, as the copy this process runs holds them: `src/` in an ordinary
// run, `dist/` in a run against the build (the conditions resolve the walk, and the paths follow it).
const HANDLERS = path.dirname(fileURLToPath(import.meta.resolve("#handlers/frame-placement")));
const API_MANAGER = path.join(HANDLERS, "api-manager.mjs");
const CONTEXT_ASYNC = path.join(HANDLERS, "context-async.mjs");

/**
 * Print one result as a JSON line the test reads.
 * @param {string} name - The line's name.
 * @param {*} value - The result.
 * @returns {void}
 */
const say = (name, value) => process.stdout.write(`${name} ${JSON.stringify(value)}\n`);

/**
 * What the walk made of a capture for one file of slothlet's own: whether its frame is read as evaluated code, and
 * whether the lean walk still names it a frame of slothlet's own (a shorthand frame, no `evaluated` read).
 * @param {object} capture - A `runtime_captureFrames` capture, read where its frames are on the stack.
 * @param {string} file - The file's path.
 * @returns {{found: boolean, evaluated: boolean|null, shorthand: boolean}} The decision.
 */
function decision(capture, file) {
	const target = toComparablePath(file);
	const full = [...capture];
	const lean = [...capture.lean()];
	const frame = full.find((candidate) => candidate.path === target);
	const leanFrame = lean.find((candidate) => candidate.path === target);
	return {
		found: frame !== undefined,
		evaluated: frame ? Boolean(frame.evaluated) : null,
		shorthand: leanFrame !== undefined && leanFrame.evaluated === undefined
	};
}

/**
 * Run one step, printing its failure as a line the test reports if it throws.
 * @param {string} name - The step's line name.
 * @param {function(): *} step - The step.
 * @returns {Promise<void>} Nothing.
 */
async function step(name, run) {
	try {
		say(name, await run());
	} catch (error) {
		say(name, { error: error?.code ?? String(error?.message ?? error) });
	}
}

const api = await slothlet({ base: path.join(HERE, "api"), silent: true });

// The issue's shape: code compiled under api-manager.mjs's name, with the permission system off.
await step("COMPILED-UNDER-OWN-API-MANAGER", () => {
	const compiled = vm.runInThisContext(
		"(function compiledUnderSlothletName (captureFrames, record) { return record(captureFrames(24)); })",
		{ filename: API_MANAGER }
	);
	return compiled(runtime_captureFrames, (capture) => decision(capture, API_MANAGER));
});

// The same under context-async.mjs's name.
await step("COMPILED-UNDER-OWN-CONTEXT-ASYNC", () => {
	const compiled = vm.runInThisContext(
		"(function compiledUnderSlothletName (captureFrames, record) { return record(captureFrames(24)); })",
		{ filename: CONTEXT_ASYNC }
	);
	return compiled(runtime_captureFrames, (capture) => decision(capture, CONTEXT_ASYNC));
});

// The frames of slothlet's own on the stack of a call, and on the stack while the api manager adds a leaf: still
// passed over.
await step("OWN-FRAMES", async () => {
	const read = await api.ns.probe((at) => decision(runtime_captureFrames(24), at === "add" ? API_MANAGER : CONTEXT_ASYNC));
	return { call: read.call, add: { ran: read.add !== null, ...(read.add ?? {}) } };
});

// The call the compiled code makes goes through with the permission system off, whoever the walk reads it as.
await step("WHO-ANSWER", async () => {
	const call = vm.runInThisContext("(function compiledUnderSlothletName (api) { return api.ns.who(); })", { filename: API_MANAGER });
	return await call(api);
});

await api.shutdown();
