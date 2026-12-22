/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/module-proxy-allowed-reader-values.test.vitest.mjs
 *	@Date: 2026-12-19T20:22:11-08:00 (1797740531)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T21:52:14-08:00 (1797832334)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module a node's rules allow reads the members of a module's own Proxy as its `get` trap answers them,
 * in the order its `ownKeys` lists them, and describes them as its `getOwnPropertyDescriptor` does.
 *
 * @description
 * The nodes are self-named defaults that are each a module's own Proxy (`lib/shapes.mjs`): `pa` over a target holding
 * `v`, `o` and `f` whose `get` trap answers other values for them; `pb` over an empty target whose `ownKeys` lists `v`,
 * `o` and `f` and whose `getOwnPropertyDescriptor` answers other values than its `get` does; `pc` whose `get` answers a
 * fresh object and function on every read and counts its reads of `v`; `pk` over a class instance whose `get` answers
 * other values for its members; `pf` and `pg`, callable Proxies over a function holding `v`, `o` and `f` (`pf`) or `v`
 * alone (`pg`, whose `o` and `f` only its `get` answers); `ph`, whose `get` answers `o` as a fresh Proxy counting its own
 * `v`; `pi`, whose `v` is a getter of the target its `get` reads through; and `pj`, whose `get` answers each member as a
 * fresh Proxy counting every read. The `user` module reads each node outside a run, in a partial run it opens and in a
 * full run it opens: a member, a member of an object member, a call, a call of a spread copy's member, `JSON.stringify`,
 * a spread copy, `Object.entries`, `Object.keys`, the description of `v`, whether two reads of a member are the same
 * value, `structuredClone`, and how many reads of `v` `JSON.stringify`, a spread copy, `Object.entries`,
 * `Object.assign`, `Object.keys` with a read of each key, `for…in` with a read of each key, and `structuredClone` make.
 *
 * Each read answers what the same read of a plain-JS twin answers: the same Proxy built again and read directly. Values
 * come from the `get` trap on every read, keys in the order `ownKeys` lists them, and a description from
 * `getOwnPropertyDescriptor`. Under rules that deny something else, and under rules that deny the module only a path below
 * the node. Eager and lazy; async and live; hooks on and off.
 *
 * Under rules that deny the module the read of `o` and the call of `f`, the read beneath `o` and every call of `f` are
 * refused wherever it reads them, before and after a module no rule refuses read them first, `v` is read, and `o` is left
 * out of the listing and of `JSON.stringify`. `util.inspect` of it is the members, at the floor of `ownKeys` and one
 * read per member shown (docs/PERMISSIONS.md).
 *
 * `ps` answers `m` as a primitive and, once its serialization row arms it, as an object holding `secret` on alternate
 * reads: under a rule denying `ps.m.secret`, each `JSON.stringify` of it reads `m` once and writes what that read
 * answered, never `secret`. Unarmed — as the api-structures sweep and every other reader see it — it answers the
 * primitive, so the member's shape is its own on every load.
 *
 * A module that reads `pc.o.deep.x` thousands of times in one go keeps none of the nodes the reads made: the heap grows by
 * nothing over the loop's second half, nor once the call has returned and garbage is collected.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { resolve } from "node:path";
import v8 from "node:v8";
import vm from "node:vm";
import slothlet from "@cldmv/slothlet";
import { armSwitching, disarmSwitching, makers } from "../../../../api_tests/api_test_module_proxy_allowed_values/lib/shapes.mjs";
import { READS } from "../../../../api_tests/api_test_module_proxy_allowed_values/lib/probe.mjs";

const BASE = resolve("api_tests/api_test_module_proxy_allowed_values/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => [true, false].map((hooks) => ({ mode, runtime, hooks })))
);

const deny = (target) => ({ caller: "user.**", target, effect: "deny" });

/** The nodes, by name, with the shape of lib/shapes.mjs each is. @type {Object<string, string>} */
const NODES = { pa: "a", pb: "b", pc: "c", pk: "d", pf: "e", pg: "g", ph: "h", pi: "i", pj: "j" };

/** The nodes that hold an `o` and an `f`, which the rules that refuse members name. @type {string[]} */
const REFUSED_NODES = ["pa", "pb", "pc", "pk", "pf", "pg", "pi"];

/**
 * How many reads of `v` `util.inspect` of each node makes where a rule refuses a path beneath it (docs/PERMISSIONS.md):
 * the print is then the members, at the floor of `ownKeys` and one read per member shown, through the `get` trap that
 * answers it — a member a rule refuses is left out by the read that would show it, and one shown that is itself a
 * Proxy (`ph`'s `o`, `pj`'s members) prints as Node prints the Proxy, which runs no trap. Where no rule refuses
 * anything of the node or beneath it, the print is the raw Proxy's own and reads nothing.
 * @type {Object<string, number>}
 */
const INSPECT_READS = { pa: 1, pb: 1, pc: 1, pk: 1, pf: 1, pg: 1, ph: 1, pi: 1, pj: 3 };

/** The reads every node answers as its plain-JS twin does: all but the print (see {@link INSPECT_READS}). @type {string[]} */
const TWIN_READS = Object.keys(READS).filter((read) => read !== "v reads by inspect");

/**
 * The rules the rows run under, each allowing `user` every read the rows make.
 * @type {Object<string, object[]>}
 */
const RULES = {
	"another path denied": [deny("nothing.here")],
	"a path below the nodes denied": Object.keys(NODES).flatMap((name) => [deny(`${name}.none`), deny(`${name}.none.**`)])
};

/**
 * Where the module reads the node.
 * @type {Object<string, function(object, string, string): Promise<*>>}
 */
const PLACES = {
	"outside a run": (api, name, read) => api.user.read(name, read),
	"in a partial run": (api, name, read) => api.user.inRun("partial", name, read),
	"in a full run": (api, name, read) => api.user.inRun("full", name, read)
};

/**
 * What the read of a plain-JS twin of the node answers: the same Proxy built again.
 * @param {string} name - The node.
 * @param {string} read - A key of READS.
 * @returns {*} The answer, or the error's name where the read throws (a class instance's method is not its own, so a
 * spread copy lacks it).
 */
function twin(name, read) {
	const { proxy, count } = makers[NODES[name]]();
	try {
		return READS[read](proxy, count);
	} catch (error) {
		return `error:${error.code ?? error.constructor.name}`;
	}
}

describe("the plain-JS twins answer what the rows hold them to", () => {
	it("from the get trap, in the ownKeys order, described by getOwnPropertyDescriptor", () => {
		expect(twin("pa", "deep")).toBe("get");
		expect(twin("pa", "call")).toBe("fcall");
		expect(twin("pa", "spread call")).toBe("fcall");
		expect(twin("pa", "descriptor")).toBe(1);
		expect(twin("pa", "o identity")).toBe(true);
		expect(twin("pb", "json")).toBe('{"v":42,"o":{"deep":{"x":"get"}}}');
		expect(twin("pb", "keys")).toEqual(["v", "o", "f"]);
		expect(twin("pb", "descriptor")).toBe(-1);
		expect(twin("pc", "o identity")).toBe(false);
		expect(twin("pc", "descriptor")).toBe(0);
		expect(twin("pc", "v reads by spread")).toBe(1);
		expect(twin("pc", "v reads by JSON")).toBe(1);
		expect(twin("pk", "descriptor")).toBe(1);
		expect(twin("pk", "keys")).toEqual(["v", "o"]);
		expect(twin("pf", "call")).toBe("fcall");
		expect(twin("pg", "deep")).toBe("get");
		expect(twin("pg", "keys")).toEqual(["v"]);
		expect(twin("pa", "v reads by JSON")).toBe(1);
		expect(twin("ph", "v reads by JSON")).toBe(2);
		expect(twin("pi", "v reads by JSON")).toBe(1);
		expect(twin("pj", "v reads by JSON")).toBe(9);
		expect(twin("pj", "v reads by keys and reads")).toBe(3);
		expect(twin("pa", "v reads by structuredClone")).toEqual([0, "error:DataCloneError"]);
		expect(twin("pk", "structuredClone")).toBe("error:DataCloneError");
		expect(twin("pa", "v reads by inspect")).toBe(0);
	});
});

describe.each(CONFIGS)(
	"a module's own Proxy read by a module its rules allow ($mode, $runtime, hooks $hooks)",
	({ mode, runtime, hooks }) => {
		describe.each(Object.keys(RULES))("rules: %s", (rules) => {
			let api;
			beforeAll(async () => {
				api = await slothlet({
					base: BASE,
					mode,
					runtime,
					silent: true,
					hook: { enabled: hooks },
					permissions: { mode: "on", policy: "allow", rules: RULES[rules] }
				});
			});
			afterAll(async () => {
				await api?.shutdown().catch(() => {});
			});

			const cases = Object.keys(NODES).flatMap((name) =>
				Object.keys(PLACES).flatMap((where) => TWIN_READS.map((read) => [name, where, read]))
			);

			it.each(cases)("%s read %s by %s answers as its twin", async (name, where, read) => {
				expect(await PLACES[where](api, name, read)).toEqual(twin(name, read));
			});

			it.each(Object.keys(NODES).flatMap((name) => Object.keys(PLACES).map((where) => [name, where])))(
				"%s printed %s reads each member it shows once",
				async (name, where) => {
					// Where no rule refuses anything of the node or beneath it, the print is what Node makes of the raw
					// Proxy itself, which runs no trap of it: it reads nothing. Where a rule refuses a path beneath the
					// node, the print is the members, at the floor of `ownKeys` and one read per member shown
					// (docs/PERMISSIONS.md).
					expect(await PLACES[where](api, name, "v reads by inspect")).toBe(rules === "another path denied" ? 0 : INSPECT_READS[name]);
				}
			);
		});
	}
);

describe.each(CONFIGS)(
	"a module's own Proxy read by a module its rules refuse members of ($mode, $runtime, hooks $hooks)",
	({ mode, runtime, hooks }) => {
		let api;
		beforeAll(async () => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				hook: { enabled: hooks },
				permissions: {
					mode: "on",
					policy: "allow",
					rules: REFUSED_NODES.flatMap((name) => [
						deny(`${name}.o`),
						deny(`${name}.o.**`),
						deny(`${name}.f:call`),
						deny(`${name}.f.**:call`)
					])
				}
			});
		});
		afterAll(async () => {
			await api?.shutdown().catch(() => {});
		});

		const cases = REFUSED_NODES.flatMap((name) => Object.keys(PLACES).map((where) => [name, where]));

		it.each(cases)(
			"%s read %s: the read of o and the call of f are refused, v is read, and o is left out of the listing and the JSON",
			async (name, where) => {
				expect(await PLACES[where](api, name, "deep")).toBe("error:PERMISSION_DENIED");
				expect(await PLACES[where](api, name, "call")).toBe("error:PERMISSION_DENIED");
				// A spread copy lacks an `f` the target does not hold as its own (a class instance's method, one only the `get` trap
				// answers), as the twin's does.
				const spreadCall = twin(name, "spread call");
				expect(await PLACES[where](api, name, "spread call")).toBe(
					String(spreadCall).startsWith("error:") ? spreadCall : "error:PERMISSION_DENIED"
				);
				expect(await PLACES[where](api, name, "v")).toBe(twin(name, "v"));
				expect(await PLACES[where](api, name, "keys")).toEqual(twin(name, "keys").filter((key) => key !== "o"));
				const json = twin(name, "json");
				expect(await PLACES[where](api, name, "json")).toBe(
					json === undefined
						? undefined
						: JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(json)).filter(([key]) => key !== "o")))
				);
			}
		);

		it.each(REFUSED_NODES.filter((name) => name !== "pi"))(
			"%s: an allowed module's reads of o and f first leave them refused",
			async (name) => {
				// `ally` reads with no rule refusing it, so the nodes made for o and f are made before `user` reads them.
				for (const read of ["deep", "call"]) expect(await api.ally.read(name, read)).toBe(twin(name, read));
				for (const where of Object.keys(PLACES)) {
					expect(await PLACES[where](api, name, "deep")).toBe("error:PERMISSION_DENIED");
					expect(await PLACES[where](api, name, "call")).toBe("error:PERMISSION_DENIED");
				}
			}
		);
	}
);

describe.each(CONFIGS)(
	"a module's own Proxy answering a member another value on each read, serialized under a rule refusing part of one ($mode, $runtime, hooks $hooks)",
	({ mode, runtime, hooks }) => {
		it("reads the member once per serialization and never writes what the rule refuses", async () => {
			// The `ps` Proxy answers `m` as a primitive and as an object on alternate reads only once this row arms it;
			// every other reader of the fixture — the api-structures sweep among them — sees the primitive.
			armSwitching();
			let api;
			try {
				api = await slothlet({
					base: BASE,
					mode,
					runtime,
					silent: true,
					hook: { enabled: hooks },
					permissions: { mode: "on", policy: "allow", rules: [deny("ps.m.secret")] }
				});
				// The Proxy answers `m` as 1 and as `{ secret, ok }` on alternate reads: one read per serialization, as plain JS
				// makes, alternates the two, the object always without `secret`.
				const got = [];
				for (const isolation of [null, "partial", "full"])
					for (let turn = 0; turn < 4; turn++) got.push(await api.user.serialize("ps", isolation));
				expect(got).toEqual(Array.from({ length: 12 }, (_, index) => (index % 2 === 0 ? '{"m":1}' : '{"m":{"ok":1}}')));
			} finally {
				// The alternation is the row's alone: disarmed whatever the row did, so no later reader sees it.
				disarmSwitching();
				await api?.shutdown().catch(() => {});
			}
		});
	}
);

/**
 * The heap in use after the work queued now has run and garbage is collected: no timing waits.
 * @returns {Promise<number>} The bytes in use.
 */
async function settledHeap() {
	v8.setFlagsFromString("--expose-gc");
	const gc = globalThis.gc ?? vm.runInNewContext("gc");
	for (let round = 0; round < 4; round++) {
		await new Promise((done) => setImmediate(done));
		gc();
	}
	return process.memoryUsage().heapUsed;
}

/**
 * How many reads each memory row makes: enough that a read keeping anything of its own adds up past the slack below, few
 * enough that the row's length does not depend on how fast the machine runs.
 * @type {number}
 */
const MANY = 800;

/**
 * The heap a memory row may grow by, measured after a forced collection: a read that kept 4 KB would keep 1.6 MB over the
 * second half of the reads and 3.2 MB over all of them, and a read once kept about 9 KB.
 * @type {number}
 */
const HEAP_SLACK = 1.6e6;

describe.each(CONFIGS)(
	"a module reading a member a module's own Proxy answers afresh on every read, many times in one go ($mode, $runtime, hooks $hooks)",
	({ mode, runtime, hooks }) => {
		let api;
		beforeAll(async () => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				hook: { enabled: hooks },
				permissions: { mode: "on", policy: "allow", rules: [deny("nothing.here")] }
			});
		});
		afterAll(async () => {
			await api?.shutdown().catch(() => {});
		});

		it.each(["outside a run", "in a partial run", "in a full run"])(
			"keeps none of the nodes it made, while it reads and after (%s)",
			async (where) => {
				const isolation = { "outside a run": null, "in a partial run": "partial", "in a full run": "full" }[where];
				v8.setFlagsFromString("--expose-gc");
				const gc = globalThis.gc ?? vm.runInNewContext("gc");
				const probe = () => {
					gc();
					return process.memoryUsage().heapUsed;
				};
				await api.user.readMany("pc", 100, isolation, probe);
				const before = await settledHeap();
				const { read, heap } = await api.user.readMany("pc", MANY, isolation, probe);
				expect(read).toBe("get");
				// The second half of the loop keeps nothing the first half did not.
				expect(heap[1] - heap[0]).toBeLessThan(HEAP_SLACK);
				expect((await settledHeap()) - before).toBeLessThan(HEAP_SLACK);
			}
		);
	}
);
