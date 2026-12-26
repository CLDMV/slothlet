/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/heir-write-in-own-tree-edges.test.vitest.mjs
 *	@Date: 2026-12-12T00:50:00-08:00 (1797065400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T00:50:00-08:00 (1797065400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write through an object inheriting from a node decides from what a read through the same reference
 * answers in that run: the node the run's own tree holds at the path.
 *
 * @description
 * Fixture `api_test_heir_edges`: `edge` keeps `self.data.obj` and writes through `Object.create(<node>)`, through the kept
 * node or `self`. In a run that has a tree of its own (`api.slothlet.api.add()`), every scenario compares the write with
 * what `ro` reads as through the same reference at that moment, as a plain object whose `ro` reads so answers it: the
 * member the run defined read-only, the node the run removed or replaced with an object, a function or a class instance,
 * a node only the run added, a run nested in one with its own tree and the other way round, a lazy folder that had not
 * loaded when the run got its tree, a heir made before the tree, and a write refused for the module that made it.
 * Eager and lazy; async and live.
 * @module tests/vitests/suites/context/heir-write-in-own-tree-edges
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { plainWrite } from "../../../../api_tests/api_test_heir_edges/lib/ops.mjs";

const BASE = resolve("api_tests/api_test_heir_edges/api");
const OWN = resolve("api_tests/api_test_heir_edges/api/own");
const WRITER = resolve("api_tests/api_test_heir_edges/api/writer");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const VIA = ["kept", "self"];
const READ_ONLY = [false, 1, "undefined"];

const instances = [];
afterEach(async () => {
	while (instances.length) await instances.pop().shutdown();
});

/**
 * Boot the fixture and let `edge` keep the node.
 * @param {object} config - The mode and the runtime.
 * @param {object} [options] - `loaded: false` leaves the folder unloaded (lazy), `rules` turns permissions on.
 * @returns {Promise<object>} The api.
 */
async function boot({ mode, runtime }, { loaded = true, rules = null } = {}) {
	const api = await slothlet({
		base: BASE,
		mode,
		runtime,
		silent: true,
		...(rules === null ? {} : { permissions: { mode: "on", policy: "allow", rules } })
	});
	instances.push(api);
	if (loaded) await api.data.obj.x;
	await api.edge.keep();
	return api;
}

const full = (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "full", fn });
const ownTree = (api) => api.slothlet.api.add("extra", OWN);

/**
 * The write agrees with the read: what a plain object answers whose `ro` reads as the node's did.
 * @param {{read: *, write: Array<*>}} got - What `edge.probe()` answered.
 * @returns {void}
 */
function agrees(got) {
	expect(got.write).toEqual(plainWrite(got.read));
}

describe.each(CONFIGS)("a write through an object inheriting from a node, in a run with a tree of its own ($mode, $runtime)", (config) => {
	describe.each(VIA)("through %s", (via) => {
		it("a member the run defined read-only is refused, and the heir gets no member", async () => {
			const api = await boot(config);
			const got = await full(api, async () => {
				await ownTree(api);
				await api.edge.define(via);
				return api.edge.probe(via);
			});
			expect(got.read).toEqual(READ_ONLY);
			expect(got.write).toEqual(["TypeError", false]);
			expect(await api.edge.probe(via)).toEqual({ read: null, write: ["taken", true] });
		});

		it("the run deleted the node: the write answers as a read through the reference does", async () => {
			const api = await boot(config);
			const got = await full(api, async () => {
				await ownTree(api);
				await api.edge.define(via);
				delete api.data.obj;
				return api.edge.probe(via);
			});
			agrees(got);
		});

		it.each([
			["an object", () => ({ x: 2 })],
			["a function", () => () => 1],
			[
				"a class instance",
				() =>
					new (class Box {
						x = 3;
					})()
			]
		])("the run replaced the node with %s: the write answers as a read through the reference does", async (_, make) => {
			const api = await boot(config);
			const got = await full(api, async () => {
				await ownTree(api);
				await api.edge.define(via);
				api.data.obj = make();
				return api.edge.probe(via);
			});
			agrees(got);
		});

		it("the heir made before the run had a tree of its own", async () => {
			const api = await boot(config);
			await api.edge.makeHeir(via);
			const got = await full(api, async () => {
				await ownTree(api);
				await api.edge.define(via);
				return api.edge.probe(via, true);
			});
			expect(got.read).toEqual(READ_ONLY);
			expect(got.write).toEqual(["TypeError", false]);
		});

		it("a lazy folder that had not loaded when the run got its tree", async () => {
			const api = await boot(config, { loaded: false });
			const got = await full(api, async () => {
				await ownTree(api);
				await api.edge.define(via);
				return api.edge.probe(via);
			});
			agrees(got);
			expect(got.read).toEqual(READ_ONLY);
		});
	});

	it("a node only the run added: the instance holds no node for it", async () => {
		const api = await boot(config);
		const got = await full(api, async () => {
			await ownTree(api);
			await api.edge.keepFresh("extra");
			await api.edge.define("fresh");
			return api.edge.probe("fresh");
		});
		expect(got.read).toEqual(READ_ONLY);
		expect(got.write).toEqual(["TypeError", false]);
	});

	describe("an object stored under a symbol key, kept before the run, in a run with a tree of its own", () => {
		it.each([
			["a data member", "x", [true, 1, "untouched"]],
			["a setter", "sx", [false, undefined, 1]]
		])("takes %s on the heir, as a plain object does", async (_, key, expected) => {
			const api = await boot(config);
			await api.edge.keepSymbol();
			const got = await full(api, async () => {
				await ownTree(api);
				return api.edge.writeSymbol(key);
			});
			expect(got).toEqual(expected);
		});
	});

	describe("a run nested in one", () => {
		it("with a tree of its own, the run inside has none: the kept node answers as the outer run defined it", async () => {
			const api = await boot(config);
			const got = await full(api, async () => {
				await ownTree(api);
				await api.edge.define("kept");
				return full(api, () => api.edge.probe("kept"));
			});
			agrees(got);
		});

		it("without a tree of its own, the run inside has one: the outer run reads and writes what it did before", async () => {
			const api = await boot(config);
			const outer = await full(api, async () => {
				const inner = await full(api, async () => {
					await ownTree(api);
					await api.edge.define("kept");
					return api.edge.probe("kept");
				});
				return { inner, after: await api.edge.probe("kept") };
			});
			expect(outer.inner.read).toEqual(READ_ONLY);
			expect(outer.inner.write).toEqual(["TypeError", false]);
			expect(outer.after).toEqual({ read: null, write: ["taken", true] });
		});

		it("both have a tree of their own, and the inner one defines it", async () => {
			const api = await boot(config);
			const got = await full(api, async () => {
				await ownTree(api);
				return full(api, async () => {
					await api.slothlet.api.add("deeper", OWN);
					await api.edge.define("kept");
					return api.edge.probe("kept");
				});
			});
			expect(got.read).toEqual(READ_ONLY);
			expect(got.write).toEqual(["TypeError", false]);
		});
	});

	describe("a mount of the run, with a rule denying it writes to the module", () => {
		it("refuses a setter reached through an object inheriting from a node, naming the module that wrote", async () => {
			const api = await boot(config, { rules: [{ caller: "extra.**", target: "data.**:write", effect: "deny" }] });
			const got = await full(api, async () => {
				await api.slothlet.api.add("extra", WRITER);
				try {
					return await (api.extra.go ?? api.extra.writer.go)();
				} catch (error) {
					return { code: error.code, caller: String(error.message).includes("'extra.") };
				}
			});
			expect(got).toEqual({ code: "PERMISSION_DENIED", caller: true });
			expect(await api.edge.state()).toBe("untouched");
		});
	});
});
