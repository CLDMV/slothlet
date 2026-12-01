/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/call-promise-around-next.test.vitest.mjs
 *	@Date: 2026-11-30T23:03:25-08:00 (1796108605)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T23:28:54-08:00 (1796110134)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What an around hook does with the promise `next()` hands it is reported as plain JavaScript reports it
 * (#745).
 *
 * @description
 * In the plain twin `next` returns what the wrapped function returns: the file's own promise. So a hook that drops
 * `next()`'s promise leaves the file's promise to report when nobody handled it, and nothing to report when the file
 * did; a hook that catches it ends the rejection; a hook that hands it on leaves the call's promise to report as
 * without the hook. Each case runs through slothlet and against the twin (the leaves called as plain functions, each
 * hook's twin given `next`), and the counts of `unhandledRejection` and `rejectionHandled` events have to match, in
 * every mode: eager and lazy, async and live runtime, the permission system off and on with `caller.attribution`
 * "precise" and "fast".
 *
 * The hooks run twice over: registered by the host, and registered by a file through `self`, whose hooks are handed
 * their payload as that file reads the api (their view of what `next()` returns included). Error and always hooks are
 * registered alongside; they run once per call, the error hook only when the call itself rejects.
 * @module tests/vitests/suites/context/call-promise-around-next
 */

import { describe, it, expect, beforeAll } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const FIXTURE = path.resolve(ROOT, "api_tests/api_test_handled_promise_around");
const BASE = path.join(FIXTURE, "api");
const FORMS_URL = pathToFileURL(path.join(FIXTURE, "lib/forms.mjs")).href;

const SYNC = ["forward", "drop", "catch", "derive"];
const ASYNC = ["forward", "await", "drop", "catch"];
const WHICH = ["handled", "unhandled", "late"];

/** Every case: a group (who registered the hooks), the hook's kind and form, and which leaf it wraps. */
const CASES = [];
for (const group of ["host", "module"])
	for (const [kind, forms] of [
		["sync", SYNC],
		["async", ASYNC]
	])
		for (const form of forms)
			for (const which of WHICH) CASES.push({ name: `${group} ${kind} ${form} ${which}`, group, kind, form, which });

/**
 * The script a child process runs: builds the api (slothlet's, or the plain twin), runs each case and prints one line
 * of counts per case.
 * @param {object|null} config - The slothlet config without `base`, or null for the plain twin.
 * @returns {string} The script.
 */
function script(config) {
	const build =
		config === null
			? `
		const { leavesOf, TWIN_FORMS } = await import(${JSON.stringify(FORMS_URL)});
		const api = {};
		for (const group of ["host", "module"]) {
			api[group] = {};
			for (const kind of ["sync", "async"]) {
				const leaves = leavesOf(group + "." + kind);
				api[group][kind] = {};
				for (const which of ["handled", "unhandled", "late"]) {
					api[group][kind][which] = (form) => TWIN_FORMS[kind + "." + form](() => leaves[which]());
				}
			}
		}`
			: `
		const { default: slothlet } = await import("@cldmv/slothlet");
		const { register } = await import(${JSON.stringify(FORMS_URL)});
		const api = await slothlet({ ...${JSON.stringify(config)}, base: ${JSON.stringify(BASE)}, silent: true, hook: { enabled: true } });
		for (const group of ["host", "module"]) {
			api.slothlet.hook.on(group + ".**:error", () => { calls.error++; });
			api.slothlet.hook.on(group + ".**:always", () => { calls.always++; });
		}
		register((pattern, handler) => api.slothlet.hook.on(pattern, handler), "host");
		await api.install.hooks();`;
	return `
		let current = null;
		const counts = {};
		const calls = { error: 0, always: 0 };
		process.on("unhandledRejection", () => { counts[current].unhandled++; });
		process.on("rejectionHandled", () => { counts[current].rejectionHandled++; });
		${build}
		const wait = async () => {
			await new Promise((resolve) => setTimeout(resolve, 60));
			await new Promise((resolve) => setImmediate(resolve));
		};
		const cases = ${JSON.stringify(CASES)};
		for (const { name, group, kind, form, which } of cases) {
			current = name;
			counts[name] = { unhandled: 0, rejectionHandled: 0 };
			calls.error = 0;
			calls.always = 0;
			try {
				api[group][kind][which](form);
			} catch (error) {
				counts[name].threw = String(error?.message ?? error);
			}
			await wait();
			counts[name].error = calls.error;
			counts[name].always = calls.always;
		}
		current = "__end";
		counts.__end = { unhandled: 0, rejectionHandled: 0 };
		process.stdout.write("COUNTS " + JSON.stringify(counts) + "\\n");
		if (api.slothlet) await api.slothlet.shutdown();
	`;
}

/**
 * Run a script in its own Node process and read the counts it prints.
 * @param {string} source - The script.
 * @returns {Record<string, {unhandled: number, rejectionHandled: number, error: number, always: number, threw?: string}>}
 *   The counts per case.
 */
function runCounts(source) {
	const child = spawnSync(process.execPath, ["--conditions=slothlet-dev", "--input-type=module", "-e", source], {
		cwd: ROOT,
		encoding: "utf8",
		timeout: 240000
	});
	const line = String(child.stdout)
		.split("\n")
		.find((text) => text.startsWith("COUNTS "));
	if (!line) throw new Error(`no counts (status ${child.status}): ${String(child.stderr).slice(0, 4000)}`);
	return JSON.parse(line.slice("COUNTS ".length));
}

/** The plain twin's counts of every case. */
let twin;
beforeAll(() => {
	twin = runCounts(script(null));
}, 240000);

const PERMISSIONS = {
	off: null,
	precise: { policy: "allow" },
	fast: { policy: "allow", caller: { attribution: "fast" } }
};

const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"]) for (const permissions of Object.keys(PERMISSIONS)) CONFIGS.push({ mode, runtime, permissions });

describe("the plain twin", () => {
	it("reports what plain JavaScript reports", () => {
		expect(twin["host sync drop unhandled"]).toMatchObject({ unhandled: 1, rejectionHandled: 0 });
		expect(twin["host sync drop handled"]).toMatchObject({ unhandled: 0, rejectionHandled: 0 });
		expect(twin["host async drop late"]).toMatchObject({ unhandled: 1, rejectionHandled: 1 });
		expect(twin["host async catch unhandled"]).toMatchObject({ unhandled: 0, rejectionHandled: 0 });
		expect(twin["host async await unhandled"]).toMatchObject({ unhandled: 1, rejectionHandled: 0 });
		expect(twin["host async await handled"]).toMatchObject({ unhandled: 0, rejectionHandled: 0 });
		expect(twin["host sync derive handled"]).toMatchObject({ unhandled: 1, rejectionHandled: 0 });
	});
});

describe.each(CONFIGS)("an around hook and next()'s promise > $mode $runtime permissions:$permissions", (settings) => {
	let counts;
	beforeAll(() => {
		const permissions = PERMISSIONS[settings.permissions];
		counts = runCounts(script({ mode: settings.mode, runtime: settings.runtime, ...(permissions ? { permissions } : {}) }));
	}, 240000);

	for (const entry of CASES) {
		it(`${entry.name}: reported as plain JavaScript reports it, error and always hooks run once`, () => {
			const got = counts[entry.name];
			expect(got.threw).toBeUndefined();
			expect({ unhandled: got.unhandled, rejectionHandled: got.rejectionHandled }).toEqual({
				unhandled: twin[entry.name].unhandled,
				rejectionHandled: twin[entry.name].rejectionHandled
			});
			expect(got.always).toBe(1);
			expect(got.error).toBe(["forward", "await", "derive"].includes(entry.form) ? 1 : 0);
		});
	}
});
