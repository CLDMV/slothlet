/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-nested-frozen-json.test.vitest.mjs
 *	@Date: 2026-12-28T00:09:43-08:00 (1798445383)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T00:09:43-08:00 (1798445383)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `JSON.stringify` of an object a run closed reads its accessors, in a run and in a run opened in one, as
 * on a plain object taken through the same steps. A module denied the read of an accessor is refused it.
 *
 * Fixture (written at run time): `api/data/obj.mjs` exports an object with a data member and an accessor, and `api/mod.mjs`
 * reads them as module code.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-nested-frozen-json");
const BASE = path.join(ROOT, "api");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "data"), { recursive: true });
	writeFileSync(
		path.join(BASE, "data", "obj.mjs"),
		"let stored = 1;\nexport default { dat: 1, get acc() { return stored; }, set acc(value) { stored = value; } };\n"
	);
	writeFileSync(
		path.join(BASE, "mod.mjs"),
		`import { self } from "@cldmv/slothlet/runtime";
export const read = () => self.data.obj.acc;
export const json = () => JSON.stringify(self.data.obj);
export const values = () => Object.values(self.data.obj);
export const spread = () => ({ ...self.data.obj });
export const hosted = () => self.data.obj.hd;
export const assign = () => (self.data.obj.acc = 2);
`
	);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * The plain object the fixture's export is.
 * @returns {object} The object.
 */
function plain() {
	let stored = 1;
	return {
		dat: 1,
		get acc() {
			return stored;
		},
		set acc(value) {
			stored = value;
		}
	};
}

const STEPS = [
	["a new setter, then a freeze", (o) => (Object.defineProperty(o, "acc", { set: () => {} }), Object.freeze(o))],
	["a freeze", (o) => Object.freeze(o)],
	["a new setter, then a seal", (o) => (Object.defineProperty(o, "acc", { set: () => {} }), Object.seal(o))],
	["a seal", (o) => Object.seal(o)]
];

const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"]) for (const guarded of [false, true]) CONFIGS.push({ mode, runtime, guarded });

describe.each(CONFIGS)("$mode/$runtime / permissions $guarded: JSON of an object a run closed", ({ mode, runtime, guarded }) => {
	const WAYS = [
		["a run", (api, body) => api.slothlet.context.run.self({}, body)],
		["a nested run", (api, body) => api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, body))]
	];
	describe.each(WAYS)("in %s", (_way, open) => {
		it.each(STEPS)("reads every member after %s", async (_name, steps) => {
			const twin = plain();
			steps(twin);
			const api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(guarded ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {})
			});
			await api.data.obj;
			const read = await open(api, (view) => {
				steps(view.data.obj);
				return JSON.stringify(view.data.obj);
			});
			expect(read).toBe(JSON.stringify(twin));
			expect(Object.isExtensible(api.data.obj)).toBe(true);
			await api.slothlet.shutdown();
		});
	});
});

describe.each(CONFIGS.filter((config) => config.guarded))(
	"$mode/$runtime: a module denied an accessor of an object a run closed",
	(config) => {
		const WAYS = [
			["the run that closed it", (api, close, body) => api.slothlet.context.run.self({}, (view) => (close(view), body()))],
			[
				"a run opened in the one that closed it",
				(api, close, body) => api.slothlet.context.run.self({}, (view) => (close(view), api.slothlet.context.run.self({}, body)))
			]
		];
		describe.each(WAYS)("in %s", (_way, open) => {
			it.each(STEPS)("is refused the read after %s", async (_name, steps) => {
				const api = await slothlet({
					base: BASE,
					mode: config.mode,
					runtime: config.runtime,
					silent: true,
					permissions: { mode: "on", policy: "allow", rules: [{ caller: "mod.**", target: "data.obj.acc:read", effect: "deny" }] }
				});
				await api.data.obj;
				await api.mod;
				const answered = (read) => {
					try {
						return read();
					} catch (error) {
						return error.code ?? error.constructor.name;
					}
				};
				const seen = await open(
					api,
					(view) => steps(view.data.obj),
					() => [answered(() => api.mod.read()), answered(() => api.mod.json())]
				);
				// The closed view serializes by reading each member, so a denied one refuses the whole JSON.
				expect(seen).toEqual(["PERMISSION_DENIED", "PERMISSION_DENIED"]);
				await api.slothlet.shutdown();
			});
		});
	}
);

/** What a module is answered, or the code of the refusal. */
const attempt = (read) => {
	try {
		return read();
	} catch (error) {
		return error.code ?? error.constructor.name;
	}
};

const UNCALLABLE = [
	[
		"policy deny with only the accessor allowed",
		{ mode: "on", policy: "deny", rules: [{ caller: "mod.**", target: "data.obj.acc", effect: "allow" }] }
	],
	["a deny on calling the object", { mode: "on", policy: "allow", rules: [{ caller: "mod.**", target: "data.obj:call", effect: "deny" }] }]
];

const DEPTHS = [1, 2, 3];

describe.each(CONFIGS.filter((config) => config.guarded))(
	"$mode/$runtime: a module that may not call an object a run closed",
	({ mode, runtime }) => {
		describe.each(UNCALLABLE)("under %s", (_rules, permissions) => {
			it.each(DEPTHS)("is refused each read, %i runs deep", async (depth) => {
				const api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions });
				await api.data.obj;
				await api.mod;
				const inner = (left) => () =>
					left === 0
						? {
								read: attempt(() => api.mod.read()),
								hosted: attempt(() => api.mod.hosted()),
								values: attempt(() => api.mod.values()),
								spread: attempt(() => api.mod.spread()),
								json: attempt(() => api.mod.json()),
								assign: attempt(() => api.mod.assign())
							}
						: api.slothlet.context.run.self({}, inner(left - 1));
				const seen = await api.slothlet.context.run.self({}, (view) => {
					Object.defineProperty(view.data.obj, "hd", { get: () => "H", enumerable: true, configurable: true });
					Object.freeze(view.data.obj);
					return inner(depth - 1)();
				});
				expect(seen.read).toBe("PERMISSION_DENIED");
				expect(seen.hosted).toBe("PERMISSION_DENIED");
				expect(seen.values).toBe("PERMISSION_DENIED");
				expect(seen.spread).toBe("PERMISSION_DENIED");
				expect(seen.json).not.toContain('"acc"');
				// In a run opened in the one that closed the object the setter is refused too.
				if (depth > 1) expect([seen.assign, api.data.obj.acc]).toEqual(["PERMISSION_DENIED", 1]);
				await api.slothlet.shutdown();
			});
		});
		it.each(DEPTHS)("reads the accessor when it may call the object, %i runs deep", async (depth) => {
			const api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				permissions: {
					mode: "on",
					policy: "deny",
					rules: [
						{ caller: "mod.**", target: "data.obj.acc", effect: "allow" },
						{ caller: "mod.**", target: "data.obj", effect: "allow" }
					]
				}
			});
			await api.data.obj;
			await api.mod;
			const inner = (left) => () => (left === 0 ? api.mod.read() : api.slothlet.context.run.self({}, inner(left - 1)));
			const seen = await api.slothlet.context.run.self({}, (view) => (Object.freeze(view.data.obj), inner(depth - 1)()));
			expect(seen).toBe(1);
			await api.slothlet.shutdown();
		});
	}
);
