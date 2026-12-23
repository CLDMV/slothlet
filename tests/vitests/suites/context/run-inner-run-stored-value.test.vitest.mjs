/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-inner-run-stored-value.test.vitest.mjs
 *	@Date: 2026-12-22T17:47:30-08:00 (1797990450)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T08:26:46-08:00 (1798043206)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run opened in another run keeps its changes to a value the outer run stored, and the changes go with
 * the value (#2027).
 *
 * @description
 * Each shape runs at three places — the run's root (`cfg`), a node's key (`data.h`) and below an object the run made
 * (`made.cfg`) — with no tree and with the outer run's tree built first (a module mounted before the store), over eager
 * and lazy, async and live, permissions absent, off, on and disabled. The expected answer is a plain-JS twin's: a
 * plain object world where a run opened in another is an identity-keeping deep copy of the outer world, and a mount
 * does nothing. The instance's own state is checked unchanged after every run. The object a shape stores at is taken
 * after the shape's own mount: what the run made before its tree exists is the carried value's question (#2082), not
 * this one's.
 *
 * Three boundaries the design scopes to their own issues are held to their own answers, with the citation in the
 * row: one outer object stored at two keys (the #1442 family) is held to the run's own answer cell by cell — the
 * twin cannot answer it (its deep copy makes the two keys two objects) and plain JS cannot either, the outer run's
 * read after an inner run builds its own tree inside a run that has one (#2113), and the setter's own write through
 * `this` with the permission system on, which a run with no tree refuses (`PERMISSION_DENIED` — #2112, measured
 * identical on the base and on the fix). Everything else asserts the twin.
 *
 * Fixture: written at `tmp/run-inner-run-stored-value` by the suite, so the data module and the mounted module are the
 * suite's own.
 * @module tests/vitests/suites/context/run-inner-run-stored-value
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-inner-run-stored-value");
const BASE = path.join(ROOT, "api");
const EXT = path.join(ROOT, "ext");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "data"), { recursive: true });
	mkdirSync(EXT, { recursive: true });
	writeFileSync(
		path.join(BASE, "data", "data.mjs"),
		[
			"export const box = { inner: { n: 1 } };",
			"export const list = { items: [1, 2] };",
			"export function raw() {",
			"\treturn JSON.stringify({ box, list });",
			"}",
			"export function ready() {",
			"\treturn true;",
			"}"
		].join("\n") + "\n"
	);
	writeFileSync(path.join(EXT, "ext.mjs"), "export function ready() {\n\treturn true;\n}\n");
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const def = (o, k, v) => Object.defineProperty(o, k, { value: v, enumerable: true, configurable: true, writable: true });
const json = (x) => {
	try {
		return JSON.stringify(x);
	} catch (error) {
		return `!${error.name}`;
	}
};

/**
 * A deep copy of a plain world, keeping the identity of the objects it reaches twice.
 * @param {*} value - What to copy.
 * @param {Map<*, *>} [seen] - The copies made so far.
 * @returns {*} The copy.
 */
function cloneWorld(value, seen = new Map()) {
	if (value === null || typeof value !== "object") return value;
	if (seen.has(value)) return seen.get(value);
	const copy = Array.isArray(value) ? [] : {};
	seen.set(value, copy);
	for (const key of Reflect.ownKeys(value)) {
		const described = Object.getOwnPropertyDescriptor(value, key);
		if ("value" in described) described.value = cloneWorld(described.value, seen);
		Object.defineProperty(copy, key, described);
	}
	return copy;
}

const twinWorld = () => ({ data: { box: { inner: { n: 1 } }, list: { items: [1, 2] } } });

/** The place a shape stores at, on the run's self or on the twin world. */
const at = (v, place) => {
	if (place === "root") return v;
	if (place === "node") return v.data;
	if (v.made === undefined) v.made = {};
	return v.made;
};
const keyAt = (place) => (place === "node" ? "h" : "cfg");

/**
 * The shapes. Each runs on the run's self (`v`) with the run helpers (`h`: `mount` gives the run a tree of its own when
 * the tree shape asks for one, `nested` opens a run in the one running) and the place (`place`), and answers what the
 * run saw.
 * @type {Array<{name: string, steps: function(object, object, string): Promise<*>, hold: string}>}
 */
const SHAPES = [
	{
		name: "the inner write stays in the inner run",
		steps: async (v, h, place) => {
			await h.mount(v);
			const o = at(v, place);
			const k = keyAt(place);
			o[k] = { n: 1 };
			const seen = await h.nested(v, async (inner) => {
				at(inner, place)[k].n = 5;
				return [at(inner, place)[k].n, o[k].n];
			});
			return [seen, o[k].n];
		}
	},
	{
		name: "an inner write, then a new value at the key",
		steps: async (v, h, place) => {
			await h.mount(v);
			const o = at(v, place);
			const k = keyAt(place);
			o[k] = { a: 1 };
			const seen = await h.nested(v, async (inner) => {
				const p = at(inner, place)[k];
				p.a = 2;
				at(inner, place)[k] = { a: 5 };
				const r = at(inner, place)[k].a;
				at(inner, place)[k].a = 6;
				return [r, at(inner, place)[k].a, o[k].a];
			});
			return [seen, o[k].a];
		}
	},
	{
		name: "an inner write and define, then a new value without the member",
		steps: async (v, h, place) => {
			await h.mount(v);
			const o = at(v, place);
			const k = keyAt(place);
			o[k] = { a: 1 };
			const seen = await h.nested(v, async (inner) => {
				const p = at(inner, place)[k];
				p.a = 2;
				def(p, "z", 1);
				at(inner, place)[k] = { b: 5 };
				return [json(at(inner, place)[k]), Object.keys(at(inner, place)[k]).join(",")];
			});
			return [seen, json(o[k])];
		}
	},
	{
		name: "a deep member the inner run writes, then a new object for it",
		steps: async (v, h, place) => {
			await h.mount(v);
			const o = at(v, place);
			const k = keyAt(place);
			o[k] = { x: { y: 1 } };
			const seen = await h.nested(v, async (inner) => {
				at(inner, place)[k].x.y = 2;
				const r = [at(inner, place)[k].x.y, o[k].x.y];
				at(inner, place)[k].x = { y: 7 };
				return [r, at(inner, place)[k].x.y];
			});
			return [seen, o[k].x.y];
		}
	},
	{
		name: "an array the inner run pushes to and writes by index, then a new array",
		steps: async (v, h, place) => {
			await h.mount(v);
			const o = at(v, place);
			const k = keyAt(place);
			o[k] = { list: [1, 2] };
			const seen = await h.nested(v, async (inner) => {
				const list = at(inner, place)[k].list;
				list.push(3);
				list[0] = 9;
				const r = [json(list), json(o[k].list)];
				at(inner, place)[k].list = [4];
				return [r, json(at(inner, place)[k].list)];
			});
			return [seen, json(o[k].list)];
		}
	},
	{
		name: "a setter the inner run writes through, then a new value",
		// With the permission system on, the setter's own write through `this` is refused in a run with no tree: the
		// executing code lands on the object's node and the write gate refuses it (#2112 — next's answer, on the base
		// and the fix alike). Held to that refusal at the root and under an object the run made; a node's key answers.
		hold: "setter-deny",
		steps: async (v, h, place) => {
			await h.mount(v);
			const o = at(v, place);
			const k = keyAt(place);
			o[k] = {
				_v: 1,
				get v() {
					return this._v;
				},
				set v(x) {
					this._v = x;
				}
			};
			const seen = await h.nested(v, async (inner) => {
				at(inner, place)[k].v = 5;
				const r = [at(inner, place)[k].v, o[k].v];
				at(inner, place)[k] = { v: 3 };
				return [r, at(inner, place)[k].v];
			});
			return [seen, o[k].v];
		}
	},
	{
		name: "three runs deep, each keeping its own change",
		steps: async (v, h, place) => {
			await h.mount(v);
			const o = at(v, place);
			const k = keyAt(place);
			o[k] = { a: 1 };
			const seen = await h.nested(v, async (mid) => {
				at(mid, place)[k].a = 2;
				const deep = await h.nested(mid, async (inner) => {
					const r = at(inner, place)[k].a;
					at(inner, place)[k].a = 3;
					const w = [at(inner, place)[k].a, at(mid, place)[k].a];
					at(inner, place)[k] = { a: 9 };
					return [r, w, at(inner, place)[k].a, at(mid, place)[k].a];
				});
				return [deep, at(mid, place)[k].a, o[k].a];
			});
			return [seen, o[k].a];
		}
	},
	{
		name: "one outer object at two keys, an inner write through one",
		// The run's own answer, cell by cell (the #1442 family): the outer run's write holds each key's object as its
		// own node, so plain JS's one-object answer is not what any cell gives. Under a node or a made object with no
		// tree of the run's own, the fix resolves the stored node through the place's holder, so the inner write reads
		// through the second key and stays in the inner run — the outer's read and the shared object keep their own
		// `1` (on the base the write reached them, `[[5,5],5]`). At the root, and under a tree at every place, the
		// keys stay separate nodes all the way: `[[1,1],1]`, measured the same on the base and on the fix.
		hold: "two-keys",
		steps: async (v, h, place) => {
			await h.mount(v);
			const o = at(v, place);
			const k = keyAt(place);
			const shared = { a: 1 };
			o[k] = shared;
			o[k + "2"] = shared;
			const seen = await h.nested(v, async (inner) => {
				at(inner, place)[k].a = 5;
				return [at(inner, place)[k + "2"].a, o[k + "2"].a];
			});
			return [seen, shared.a];
		}
	},
	{
		name: "the inner run mounts after its write and its new value",
		// With the outer run's tree built, an inner run that builds its own tree leaves the outer run's key undefined
		// (#2113). The outer read is held to that answer.
		hold: "inner-tree",
		steps: async (v, h, place) => {
			await h.mount(v);
			const o = at(v, place);
			const k = keyAt(place);
			o[k] = { a: 1 };
			const seen = await h.nested(v, async (inner) => {
				at(inner, place)[k].a = 2;
				at(inner, place)[k] = { a: 5 };
				await h.mount(inner);
				return [at(inner, place)[k].a, o[k].a];
			});
			return [seen, o[k].a];
		}
	}
];

// The permissions settings: none (no `permissions` config), off (`false`), on (the default-allow policy) and disabled.
const PERMISSIONS = {
	none: null,
	off: false,
	on: { mode: "on", policy: "allow", rules: [] },
	disabled: { mode: "disabled" }
};

const CONFIGS = [];
for (const mode of ["eager", "lazy"]) {
	for (const runtime of ["async", "live"]) {
		for (const permissions of Object.keys(PERMISSIONS)) CONFIGS.push({ mode, runtime, permissions });
	}
}
const PLACES = ["root", "node", "made"];
const TREES = ["none", "mount"];

/**
 * Whether a shape's row at this place and tree is one held to its own answer instead of the twin: one outer object
 * at two keys is held to the run's own answer cell by cell (the #1442 family, at every place and tree — neither the
 * twin's deep copy nor plain JS's one object is what a cell answers), the outer run's read after an inner run builds
 * its own tree inside a run that has one (#2113, at the root with the outer run's tree built), and the setter's own
 * write with the permission system on in a run with no tree (the refusal, at the root and under an object the run
 * made — a node's key answers the twin).
 * @param {{hold: string}} shape - The shape.
 * @param {string} place - The place.
 * @param {string} tree - The tree shape.
 * @param {string} permissions - The config's permissions setting.
 * @returns {boolean} True when the row is held.
 */
const isHeld = (shape, place, tree, permissions) =>
	shape.hold === "two-keys" ||
	(shape.hold === "inner-tree" && place === "root" && tree === "mount") ||
	(shape.hold === "setter-deny" && tree === "none" && permissions === "on" && place !== "node");

/**
 * What the held rows hold, keyed by the hold. One outer object at two keys is the run's own answer, cell by cell
 * (the #1442 family): under a node or a made object with no tree of the run's own the inner write reads through the
 * second key and stays in the inner run, and at the root, and under a tree, the keys stay separate nodes. The outer
 * run's key after an inner run's own tree reads
 * what the tree left there; the setter's refusal names the caller the write gate saw — the object's own node, at the
 * place's path.
 * @type {Record<string, string | ((place: string, tree: string) => string)>}
 */
const HOLD = {
	"two-keys": (place, tree) => (tree === "none" && place !== "root" ? "[[5,1],1]" : "[[1,1],1]"),
	"inner-tree": "[[null,1],1]",
	"setter-deny": (place) => {
		const path = place === "root" ? "cfg" : `made.cfg`;
		return `SlothletError: [PERMISSION_DENIED] Access denied: caller '${path}' is not permitted to access '${path}._v'`;
	}
};

/**
 * The twin's answer for a shape at a place: the same steps on a plain world, a nested run a deep copy, a mount nothing.
 * @param {{steps: Function}} shape - The shape.
 * @param {string} place - The place.
 * @returns {Promise<*>} What the twin answered, as JSON.
 */
async function twinAnswer(shape, place) {
	const world = twinWorld();
	const h = {
		mount: async () => {},
		nested: async (outer, fn) => fn(cloneWorld(outer)),
		same: (a, b) => a === b
	};
	const answered = await shape.steps(world, h, place);
	return json(answered);
}

describe.each(CONFIGS.map((config) => [config.mode, config.runtime, config.permissions]))(
	"an inner run keeps its changes to a value the outer run stored (%s, %s, permissions %s)",
	(mode, runtime, permissions) => {
		describe.each(TREES)("tree %s", (tree) => {
			describe.each(PLACES)("stored at the %s", (place) => {
				/** The api under test, booted once for the config and shared by the shapes. @type {object} */
				let api;

				afterEach(async () => {
					if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
					api = null;
				});

				/**
				 * Run a shape on the instance, in a run that has a tree of its own when the tree shape asks for one. A held
				 * row whose hold is a refusal catches the run's error instead of letting it fail the test.
				 * @param {{steps: Function}} shape - The shape.
				 * @param {boolean} [denied=false] - Whether the row's hold is a refusal.
				 * @returns {Promise<{answered: string, leak: boolean, error: string|null}>} What the run answered, as JSON;
				 *   whether the instance's own state changed; and the run's error, when one was caught.
				 */
				async function realAnswer(shape, denied = false) {
					const before = await api.data.raw();
					// A mount gives the run a tree of its own only when the tree shape asks for one; every shape mounts at
					// its own mount points, so a run of the "none" shape mounts nowhere.
					const h = {
						mount:
							tree === "mount"
								? async (view) => view.slothlet.api.add(`ext${Math.random().toString(36).slice(2, 7)}`, EXT)
								: async () => {},
						nested: (_outer, fn) => api.slothlet.context.run.self({}, fn),
						same: (a, b) => a === b
					};
					let answered;
					let error = null;
					try {
						answered = await api.slothlet.context.run.self({}, async (outer) => shape.steps(outer, h, place));
					} catch (caught) {
						if (!denied) throw caught;
						error = `${caught.name}: ${caught.message}`;
					}
					const after = await api.data.raw();
					return { answered: json(answered), leak: before !== after, error };
				}

				it.each(SHAPES)("$name", async (shape) => {
					api = await slothlet({
						base: BASE,
						mode,
						runtime,
						silent: true,
						...(PERMISSIONS[permissions] === null ? {} : { permissions: PERMISSIONS[permissions] })
					});
					const twin = await twinAnswer(shape, place);
					// The instance's own state is unchanged after the run.
					const at = `${mode}/${runtime}, permissions ${permissions}`;
					const held = isHeld(shape, place, tree, permissions);
					const real = await realAnswer(shape, held && shape.hold === "setter-deny");
					if (held) {
						const held = HOLD[shape.hold];
						// The setter-deny hold pins the run's refusal; every other held row pins what the run read.
						const got = shape.hold === "setter-deny" ? real.error : real.answered;
						const expected = typeof held === "function" ? held(place, tree) : held;
						expect(got, `held row ${shape.name} at the ${place} (${at})`).toEqual(expected);
						return;
					}
					expect(real.leak, `the instance's own state changed (${shape.name} at the ${place}, ${at})`).toBe(false);
					expect(real.answered, `${shape.name} at the ${place} (${at})`).toEqual(twin);
				});
			});
		});
	}
);

/**
 * The #2149 shape, held out until that issue fixes it: an inner run's read-only definition on a value the outer run
 * stored is ignored by the inner run's own next write. Plain JavaScript refuses the write and the member reads what the
 * definition gave it. The row asserts that answer and is skipped until #2149 lands.
 */
it.skip("an inner run's read-only define is held by its own next write (#2149)", async () => {
	const api = await slothlet({ base: BASE, mode: "eager", runtime: "async", silent: true });
	try {
		await api.data.raw();
		const seen = await api.slothlet.context.run.self({}, async (outer) => {
			outer.cfg = { a: 1 };
			return api.slothlet.context.run.self({}, async (inner) => {
				Object.defineProperty(inner.cfg, "a", { value: 5, writable: false, configurable: true, enumerable: true });
				let write = "no-throw";
				try {
					inner.cfg.a = 9;
				} catch (error) {
					write = `!${error.name}`;
				}
				return [write, inner.cfg.a];
			});
		});
		expect(seen).toEqual(["!TypeError", 5]);
	} finally {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
	}
});
