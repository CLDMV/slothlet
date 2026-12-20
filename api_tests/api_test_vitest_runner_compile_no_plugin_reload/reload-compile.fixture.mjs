/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_vitest_runner_compile_no_plugin_reload/reload-compile.fixture.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T17:36:48-08:00 (1797730608)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Run by `permissions-vitest-runner-compile-no-plugin-reload` in a vitest of its own, with no slothlet
 * plugin: loads and reloads `d1.d2` with the permission system on and, from the `loader.import` option, has
 * `d1.m.compile` (the one leaf `capability:code` is opened for) compile under a name of the file being loaded. `Date` is
 * frozen before slothlet loads, so no two reloads' stamps differ by the clock. Prints what each config gave as one JSON line.
 *
 * - `repeat`: after vitest's runner compiled the loading file, a compile under the very name it compiled under.
 * - `renamed`: two reloads at once, each compiled under a name of its own; while the second load runs, a compile under the file's
 *   name with the stamp dropped and a parameter added.
 * - `exact`: two reloads at once; while both loads run, a compile under the exact name the second load imports.
 * - `stamped`: two reloads at once; while both loads run, a compile under the second load's name with a parameter added.
 * - `after`: one reload, then another with the clock unmoved; while the second runs, a compile under its exact name.
 * - `first` (lazy, live): with `d1.m` loaded, the first load of the file; before it imports, a compile under its name with a
 *   parameter added.
 * @module api_test_vitest_runner_compile_no_plugin_reload.reload-compile
 */
import { it, vi } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";

// `Date.now` stays where it was when slothlet loaded, so any two stamps differ only because slothlet makes them differ.
vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T00:00:00.000Z") });
const { default: slothlet } = await import("@cldmv/slothlet");

const BASE = path.join(path.dirname(fileURLToPath(import.meta.url)), "api");
const PERMISSIONS = {
	mode: "on",
	policy: "deny",
	rules: [
		{ caller: "d1.m.compile", target: "capability:code", effect: "allow" },
		{ caller: "d1.d2.**", target: "d1.m.**", effect: "allow" }
	]
};

const code = (error) => `ERR:${error?.cause?.code ?? error?.code ?? error?.name}`;
const call = (fn) => Promise.resolve().then(fn).catch(code);
// A reload that settles answers nothing; it is written as "settled" so the JSON line keeps it.
const settled = (answer) => (answer === undefined ? "settled" : answer);
const stampOf = (url) => new URL(url).searchParams.get("_reload");

/**
 * The name vitest's runner compiles a file URL under: the file's path with the URL's query.
 * @param {string} url - The URL.
 * @returns {string} The name.
 */
function runnerName(url) {
	const parsed = new URL(url);
	return `${fileURLToPath(`${parsed.protocol}//${parsed.host}${parsed.pathname}`)}${parsed.search}`;
}

/**
 * A URL with a parameter added, and optionally its stamp dropped.
 * @param {string} url - The URL.
 * @param {boolean} dropStamp - Whether to drop `_reload`.
 * @returns {string} The URL.
 */
function renamedURL(url, dropStamp) {
	const name = new URL(url);
	if (dropStamp) name.searchParams.delete("_reload");
	name.searchParams.set("renamed", "1");
	return name.href;
}

/**
 * Whether a URL the loader imports is the reloaded file's (a reload of `d1.d2` rebuilds the root module, so the other
 * file is imported again too).
 * @param {string} url - The URL.
 * @returns {boolean} True for `d1/d2/leaf.mjs`.
 */
const isLeaf = (url) => new URL(url).pathname.endsWith("/d1/d2/leaf.mjs");

/**
 * A promise and the function that settles it.
 * @returns {{promise: Promise<void>, open: function(): void}} The gate.
 */
function gate() {
	let open;
	const promise = new Promise((resolve) => {
		open = resolve;
	});
	return { promise, open };
}

/**
 * One reload of `d1.d2` whose import, once vitest's runner compiled the file, compiles under the same name.
 * @param {string} mode - The mode.
 * @param {string} runtime - The runtime.
 * @returns {Promise<object>} What the reload answered and the compile gave.
 */
async function repeat(mode, runtime) {
	let api = null;
	let armed = false;
	let result = null;
	const importer = async (url) => {
		if (!armed || !isLeaf(url)) return import(url);
		const module = await import(url);
		result = await api.d1.m.compile(runnerName(url));
		return module;
	};
	api = await slothlet({ base: BASE, mode, runtime, silent: true, loader: { import: importer }, permissions: PERMISSIONS });
	try {
		armed = true;
		const reload = settled(await call(() => api.slothlet.api.reload("d1.d2")));
		return { reload, result };
	} finally {
		await api.slothlet.shutdown();
	}
}

/**
 * Two reloads of `d1.d2` at once: the first load imports the file and stays running until the second load, after its
 * own import, compiles under the name `nameFor` gives for its URL.
 * @param {string} mode - The mode.
 * @param {string} runtime - The runtime.
 * @param {function(string): string} nameFor - The name to compile under, from the second load's URL.
 * @returns {Promise<object>} The stamps the loads imported under, what the reloads answered and what the compile gave.
 */
async function pair(mode, runtime, nameFor) {
	let api = null;
	let round = null;
	const importer = async (url) => {
		if (round === null || !isLeaf(url)) return import(url);
		const index = round.count++;
		round.urls.push(url);
		if (index === 0) {
			const module = await import(url);
			round.firstImported.open();
			await round.compiled.promise;
			return module;
		}
		await round.firstImported.promise;
		const module = await import(url);
		try {
			round.result = await api.d1.m.compile(nameFor(url));
		} finally {
			round.compiled.open();
		}
		return module;
	};
	api = await slothlet({ base: BASE, mode, runtime, silent: true, loader: { import: importer }, permissions: PERMISSIONS });
	try {
		round = { count: 0, urls: [], firstImported: gate(), compiled: gate(), result: null };
		const answers = await Promise.all([call(() => api.slothlet.api.reload("d1.d2")), call(() => api.slothlet.api.reload("d1.d2"))]);
		return { stamps: round.urls.map(stampOf), reloads: answers.map(settled), result: round.result };
	} finally {
		round = null;
		await api.slothlet.shutdown();
	}
}

/**
 * One reload of `d1.d2`, then a second with the clock unmoved whose import compiles under its exact name.
 * @param {string} mode - The mode.
 * @param {string} runtime - The runtime.
 * @returns {Promise<object>} The stamps, what the reloads answered and what the compile gave.
 */
async function after(mode, runtime) {
	let api = null;
	let armed = false;
	let result = null;
	const urls = [];
	const importer = async (url) => {
		if (!isLeaf(url)) return import(url);
		if (armed !== null) urls.push(url);
		const module = await import(url);
		if (armed === true) result = await api.d1.m.compile(runnerName(url));
		return module;
	};
	armed = null;
	api = await slothlet({ base: BASE, mode, runtime, silent: true, loader: { import: importer }, permissions: PERMISSIONS });
	try {
		armed = false;
		const earlier = settled(await call(() => api.slothlet.api.reload("d1.d2")));
		armed = true;
		const second = settled(await call(() => api.slothlet.api.reload("d1.d2")));
		return { stamps: urls.map(stampOf), reloads: [earlier, second], result };
	} finally {
		await api.slothlet.shutdown();
	}
}

/**
 * With `d1.m` loaded, the first load of `d1.d2.leaf` in lazy mode; before it imports, a compile under its name with a
 * parameter added.
 * @param {string} runtime - The runtime.
 * @returns {Promise<object>} What the compile gave and what the leaf answered.
 */
async function first(runtime) {
	let api = null;
	let result = null;
	const importer = async (url) => {
		if (result === null && isLeaf(url)) result = await api.d1.m.compile(runnerName(renamedURL(url, false)));
		return import(url);
	};
	api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true, loader: { import: importer }, permissions: PERMISSIONS });
	try {
		// `d1.m` loads first, so the compile from the leaf's import needs no load of its own.
		await api.d1.m.compile("warm-up");
		const leaf = await call(() => api.d1.d2.leaf.f());
		return { result, leaf };
	} finally {
		await api.slothlet.shutdown();
	}
}

it("reports every config", async () => {
	const out = {};
	for (const runtime of ["async", "live"]) {
		const config = `eager/${runtime}`;
		try {
			out[config] = {
				repeat: await repeat("eager", runtime),
				renamed: await pair("eager", runtime, (url) => runnerName(renamedURL(url, true))),
				exact: await pair("eager", runtime, (url) => runnerName(url)),
				stamped: await pair("eager", runtime, (url) => runnerName(renamedURL(url, false))),
				after: await after("eager", runtime)
			};
		} catch (error) {
			out[config] = { error: error?.code ?? String(error?.message ?? error) };
		}
	}
	try {
		out["lazy/live"] = { first: await first("live") };
	} catch (error) {
		out["lazy/live"] = { error: error?.code ?? String(error?.message ?? error) };
	}
	vi.useRealTimers();
	process.stdout.write(`RELOAD-COMPILE ${JSON.stringify(out)}\n`);
});
