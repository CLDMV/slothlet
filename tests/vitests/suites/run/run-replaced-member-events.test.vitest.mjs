/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-replaced-member-events.test.vitest.mjs
 *	@Date: 2026-12-14T00:00:00-08:00 (1797235200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-08:00 (1797235200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run's read of a replaced member makes no events or ownership, keeps what a reload of the module did not change, and an exact-path deny holds after a replace.
 * @description
 * Reading a member the host replaced is a read: it emits no lifecycle event and registers nothing with ownership. A deny on
 * an exact path (`deep.deeper`, `deep.inst`) holds for the content that stood there before and after the host replaces a
 * parent, the grandparent or the root, in a run and with no run.
 *
 * Fixture (written at run time): `data/data.mjs` (`obj` with `deep.deeper`, `deep.open`, `deep.inst`, and `fresh()`) and
 * `user/user.mjs` (reads of the members).
 * @module tests/vitests/suites/run/run-replaced-member-events
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-replaced-member-events");

let loads = 0;

/**
 * Write the fixture into a folder of its own.
 * @returns {string} The folder.
 */
function writeFixture() {
	const base = path.join(ROOT, `api-${loads++}`);
	mkdirSync(path.join(base, "data"), { recursive: true });
	mkdirSync(path.join(base, "user"), { recursive: true });
	writeFileSync(
		path.join(base, "data", "data.mjs"),
		[
			"class C {",
			"\tconstructor(v) {",
			"\t\tthis.v = v;",
			"\t}",
			"\tm() {",
			'\t\treturn "m" + this.v;',
			"\t}",
			"}",
			"const mk = (n) => ({ deep: { deeper: { q: n, r: { s: n + 1 } }, open: { a: n }, inst: new C(n) }, other: { z: n } });",
			"export const obj = mk(1);",
			"export function fresh() {",
			"\treturn mk(9);",
			"}"
		].join("\n") + "\n"
	);
	writeFileSync(
		path.join(base, "user", "user.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"const t = (fn) => {",
			"\ttry {",
			"\t\tconst v = fn();",
			'\t\treturn v === undefined ? "<undef>" : v;',
			"\t} catch (e) {",
			'\t\treturn "refused:" + (e.code ?? e.name);',
			"\t}",
			"};",
			"const D = () => self.data.obj.deep;",
			"export function read() {",
			"\treturn {",
			"\t\tq: t(() => D().deeper.q),",
			"\t\tinstV: t(() => D().inst.v),",
			"\t\tinstM: t(() => D().inst.m()),",
			"\t\ta: t(() => D().open.a),",
			"\t\tkeys: t(() => Object.keys(D())),",
			"\t\tjson: t(() => JSON.stringify(D()))",
			"\t};",
			"}"
		].join("\n") + "\n"
	);
	return base;
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const REPLACES = {
	parent: (api) => {
		api.data.obj.deep = api.data.fresh().deep;
	},
	grand: (api) => {
		api.data.obj = api.data.fresh();
	},
	root: (api) => {
		api.data = { obj: api.data.fresh(), fresh: api.data.fresh };
	}
};

const EXACT_DENY = {
	policy: "allow",
	rules: [
		{ caller: "user.**", target: "data.obj.deep.deeper", effect: "deny" },
		{ caller: "user.**", target: "data.obj.deep.inst", effect: "deny" }
	]
};

const DENY_ALLOW_DATA = {
	policy: "deny",
	rules: [
		{ caller: "user.**", target: "data.**", effect: "allow" },
		{ caller: "data.**", target: "capability:code", effect: "allow" },
		{ caller: "**", target: "user.**", effect: "allow" }
	]
};

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/**
 * Load the fixture.
 * @param {string} mode - Load mode.
 * @param {string} runtime - Runtime.
 * @param {object|undefined} permissions - Permissions.
 * @returns {Promise<object>} The api.
 */
async function load(mode, runtime, permissions) {
	const api = await slothlet({
		base: writeFixture(),
		silent: true,
		diagnostics: true,
		mode,
		runtime,
		...(permissions === undefined ? {} : { permissions })
	});
	await api.user;
	await api.data;
	return api;
}

/**
 * Open a run that holds until released: `pre` runs in it, then the host's `change`, then `post` in the same run.
 * @param {object} api - The api.
 * @param {object} options - The run's options.
 * @param {function(): void|Promise<void>} change - The host's change.
 * @param {function(): Promise<*>} pre - The run's work before the change.
 * @param {function(): Promise<*>} post - The run's work after the change.
 * @returns {Promise<{before: *, after: *}>} What each returned.
 */
async function across(api, options, change, pre, post) {
	let release;
	const gate = new Promise((resolve) => {
		release = resolve;
	});
	let started;
	const open = new Promise((resolve) => {
		started = resolve;
	});
	const run = api.slothlet.context.run(options, async () => {
		const before = await pre();
		started();
		await gate;
		return { before, after: await post() };
	});
	await open;
	try {
		await change();
	} catch (error) {
		release();
		await run.catch(() => {});
		throw error;
	}
	release();
	return run;
}

/**
 * The owners of the paths a read of the members touches.
 * @param {object} api - The api.
 * @returns {object} The owners by path.
 */
function owners(api) {
	const out = {};
	for (const at of ["data", "data.obj", "data.obj.deep", "data.obj.deep.open", "data.obj.deep.inst", "data.obj.deep.deeper"]) {
		out[at] = [...api.slothlet.diag.owner.get(at)];
	}
	return out;
}

describe.each(CONFIGS)("a run's read of a replaced member ($mode, $runtime)", ({ mode, runtime }) => {
	describe.each(Object.keys(REPLACES))("the host replacing the %s", (where) => {
		it.each([
			["a deny on an exact path", EXACT_DENY],
			["a deny policy and an allow on data", DENY_ALLOW_DATA]
		])("emits no lifecycle event and registers no owner, with %s", async (_label, permissions) => {
			const api = await load(mode, runtime, permissions);
			try {
				const events = [];
				api.slothlet.lifecycle.on("impl:created", (data) => events.push(data.apiPath));
				let atChange;
				const { before, after } = await across(
					api,
					{},
					() => {
						REPLACES[where](api);
						events.length = 0;
						atChange = owners(api);
					},
					() => api.user.read(),
					() => api.user.read()
				);
				expect(after).toEqual(before);
				expect(events).toEqual([]);
				expect(owners(api)).toEqual(atChange);
			} finally {
				await api.shutdown();
			}
		});

		it.each([
			["no options", {}],
			["full isolation", { isolation: "full" }]
		])("a method of a class instance stays callable after the module reloads, under a deny policy (%s)", async (_label, options) => {
			const api = await load(mode, runtime, DENY_ALLOW_DATA);
			try {
				const { before, after } = await across(
					api,
					options,
					async () => {
						REPLACES[where](api);
						await api.slothlet.api.reload("data");
					},
					() => api.user.read(),
					() => api.user.read()
				);
				expect(before.instM).toBe("m1");
				expect(after.instM).toBe("m1");
			} finally {
				await api.shutdown();
			}
		});

		it("an exact-path deny holds with no run", async () => {
			const api = await load(mode, runtime, EXACT_DENY);
			try {
				const before = await api.user.read();
				expect(before.q).toMatch(/^refused:/);
				expect(before.instV).toMatch(/^refused:/);
				REPLACES[where](api);
				const after = await api.user.read();
				expect(after.q).toMatch(/^refused:/);
				expect(after.instV).toMatch(/^refused:/);
				expect(after.keys).toEqual(before.keys);
				expect(after.json).not.toContain('"deeper"');
				expect(after.json).not.toContain('"inst"');
			} finally {
				await api.shutdown();
			}
		});

		it("an exact-path deny holds in a run", async () => {
			const api = await load(mode, runtime, EXACT_DENY);
			try {
				const { before, after } = await across(
					api,
					{},
					() => REPLACES[where](api),
					() => api.user.read(),
					() => api.user.read()
				);
				expect(after).toEqual(before);
				expect(after.q).toMatch(/^refused:/);
				expect(after.instV).toMatch(/^refused:/);
				expect(after.json).not.toContain('"deeper"');
				expect(after.json).not.toContain('"inst"');
			} finally {
				await api.shutdown();
			}
		});
	});
});
