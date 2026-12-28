/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-write-same-value.test.vitest.mjs
 *	@Date: 2026-12-27T21:33:57-08:00 (1798436037)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T21:57:49-08:00 (1798437469)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Writing a member the value it already holds changes nothing: after the file changes, a reload reads the
 * file's new value (#2536). A write that did change the value stays written, also when a later one puts the old value back.
 * @module tests/vitests/suites/lifecycle/reload-write-same-value
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const PLACES = [
	{ place: "a root member", file: "b.mjs", source: (v) => `export default ${v};\n`, at: "b", module: "b" },
	{ place: "a nested member", file: "ns/b.mjs", source: (v) => `export default ${v};\n`, at: "ns.b", module: "ns.b" },
	{
		place: "a member of exported data",
		file: "data/data.mjs",
		source: (v) => `export const cfg = { n: ${v} };\n`,
		at: "data.cfg.n",
		module: "data"
	}
];
/** A value as source before and after the edit, and as plain JavaScript reads it. */
const VALUES = [
	["1", 1, "7", 7],
	["null", null, "7", 7],
	["undefined", undefined, "7", 7],
	["NaN", NaN, "7", 7],
	["{ x: 1 }", { x: 1 }, "{ x: 7 }", { x: 7 }]
];
const RELOADS = [
	["a full reload", (api) => api.slothlet.reload()],
	["a reload of its module", (api, entry) => api.slothlet.api.reload(entry.module)]
];

/**
 * The object holding a member, and the member's name.
 * @param {object} root - `api` or `self`.
 * @param {string} at - The member's path.
 * @returns {[object, string]} The holder and the key.
 */
function holderOf(root, at) {
	const keys = at.split(".");
	const last = keys.pop();
	return [keys.reduce((node, key) => node[key], root), last];
}

const WRITERS = [
	[
		"the host",
		async (api, at) => {
			const [holder, key] = holderOf(api, at);
			const own = holder[key];
			holder[key] = own;
		}
	],
	["a module", (api, at) => api.other.back(at)]
];
// A reload by path finds no member holding `undefined` where nothing kept its node: for a nested file whatever was
// written, and for a root file once another value took its place. Those are left out.
const RELOAD_BY_PATH = RELOADS[1][0];
const WRITTEN_BACK = PLACES.flatMap((entry) =>
	VALUES.flatMap((value) =>
		WRITERS.flatMap(([writer, write]) =>
			RELOADS.map(([kind, reload]) => [entry.place, value[0], writer, kind, entry, value, write, reload])
		)
	)
).filter(([, , , kind, entry, value]) => !(value[1] === undefined && kind === RELOAD_BY_PATH && entry.at === "ns.b"));
// Each change writes the member and returns what it then holds.
const CHANGES = [
	[
		"another value and then the first again",
		(holder, key, first) => {
			holder[key] = 2;
			holder[key] = first;
			return first;
		}
	],
	[
		"a delete and then the first again",
		(holder, key, first) => {
			delete holder[key];
			holder[key] = first;
			return first;
		}
	],
	[
		"another value twice",
		(holder, key) => {
			holder[key] = 2;
			holder[key] = 2;
			return 2;
		}
	]
];
// An object a delete or a replacement took off the tree cannot be put back, so these take the primitives.
const CHANGED = PLACES.flatMap((entry) =>
	VALUES.slice(0, 4).flatMap((value) =>
		CHANGES.flatMap(([change, write]) =>
			RELOADS.map(([kind, reload]) => [entry.place, value[0], change, kind, entry, value, write, reload])
		)
	)
).filter(([, , , kind, entry, value]) => !(value[1] === undefined && kind === RELOAD_BY_PATH && entry.at !== "data.cfg.n"));

describe.each(CONFIGS)("a member written the value it holds ($mode, $runtime)", (config) => {
	let api = null;
	let root = null;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
		if (root) rmSync(root, { recursive: true, force: true });
		root = null;
	});

	/**
	 * Load a member and a module that can write it back.
	 * @param {object} entry - The place.
	 * @param {string} value - The member's value as source.
	 * @returns {Promise<string>} The member's file.
	 */
	async function boot(entry, value) {
		root = makeTestTmpDirSync("reload-write-same-value");
		const file = path.join(root, entry.file);
		mkdirSync(path.dirname(file), { recursive: true });
		writeFileSync(file, entry.source(value));
		writeFileSync(path.join(path.dirname(file), "keep.mjs"), "export const k = 1;\n");
		writeFileSync(
			path.join(root, "other.mjs"),
			[
				'import { self } from "@cldmv/slothlet/runtime";',
				"export async function back(at) {",
				'	const keys = at.split(".");',
				"	const last = keys.pop();",
				"	const holder = keys.reduce((node, key) => node[key], self);",
				"	const own = holder[last];",
				"	holder[last] = own;",
				"}",
				""
			].join("\n")
		);
		api = await slothlet({ base: root, ...config, silent: true });
		await load(entry);
		return file;
	}

	/**
	 * Load what a member's path goes through, and read the member.
	 * @param {object} entry - The place.
	 * @returns {Promise<*>} The member's value.
	 */
	async function load(entry) {
		if (entry.module === "data") await api.data.keep?.k;
		if (entry.module === "data") await api.data.cfg?.n;
		else {
			await api.ns?.keep?.k;
			await holderOf(api, entry.at)[0][holderOf(api, entry.at)[1]];
		}
		const [holder, key] = holderOf(api, entry.at);
		return holder[key];
	}

	it.each(WRITTEN_BACK)(
		"%s holding %s, written back by %s, follows the file on %s",
		async (_p, _v, _w, _k, entry, value, write, reload) => {
			const [first, , next, expected] = value;
			const file = await boot(entry, first);
			await write(api, entry.at);
			writeFileSync(file, entry.source(next));
			await reload(api, entry);
			expect(await load(entry)).toEqual(expected);
		}
	);

	it.each(WRITTEN_BACK)("%s holding %s, written back by %s, is unchanged by %s of the same file", async (...row) => {
		const [, , , , entry, value, write, reload] = row;
		await boot(entry, value[0]);
		await write(api, entry.at);
		await reload(api, entry);
		expect(await load(entry)).toEqual(value[1]);
	});

	it.each(CHANGED)("%s holding %s, written %s, stays written on %s", async (_p, _v, _c, _k, entry, value, write, reload) => {
		const [first, start, next] = value;
		const file = await boot(entry, first);
		const held = write(...holderOf(api, entry.at), start);
		writeFileSync(file, entry.source(next));
		await reload(api, entry);
		expect(await load(entry)).toBe(held);
	});

	it.each(PLACES.flatMap((entry) => RELOADS.map(([kind, reload]) => [entry.place, kind, entry, reload])))(
		"%s holding 0, written -0, stays written on %s",
		async (_p, _k, entry, reload) => {
			const file = await boot(entry, "0");
			const [holder, key] = holderOf(api, entry.at);
			holder[key] = -0;
			writeFileSync(file, entry.source("7"));
			await reload(api, entry);
			expect(await load(entry)).toBe(-0);
		}
	);
});
