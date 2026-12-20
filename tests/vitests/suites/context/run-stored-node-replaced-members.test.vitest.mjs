/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-stored-node-replaced-members.test.vitest.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T00:00:00-08:00 (1797667200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A value a run puts at a node's path holds only its own members, as a new object does in plain JS: the
 * names the run wrote below the old value are gone from it (listed keys, `in`, a nested read, a descriptor), whether the
 * writes were made through the path or through a key that stored the node, and a key the node moves away from keeps
 * none of the names either (#1577). A definition that changes only the attributes of a member above the node replaces
 * nothing, so a later replace keeps what was written through a key that stored the node. A key that stored the node
 * keeps a member written through it once the run removes or replaces the node at its path (#1747). Each row runs in a
 * run and in a run opened inside a run, with permissions off and on, against a plain-JS twin.
 *
 * Fixture: `api_tests/api_test_run_stored_node_reference`.
 */
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeValues, stateOf } from "../../../../api_tests/api_test_run_stored_node_reference/lib/values.mjs";

const FIXTURE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_stored_node_reference");
const BASE = path.join(FIXTURE, "api");
const START = stateOf(makeValues());

const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"]) for (const permissions of ["off", "on"]) CONFIGS.push({ mode, runtime, permissions });

/**
 * A plain-JS twin of the fixture's values, laid out as the api holds them: the answer a run's view has to give.
 * @returns {object} The twin.
 */
function plain() {
	const made = makeValues();
	return { data: { box: made.box }, twin: { a: made.a }, writer: {} };
}

/**
 * What a member reads as plain data: an object's own keys and values, so a view and a plain object compare alike.
 * @param {*} value - The value.
 * @returns {*} The plain form.
 */
function shape(value) {
	if (value === null || typeof value !== "object") return value;
	const out = {};
	for (const key of Object.keys(value)) out[key] = shape(value[key]);
	return out;
}

describe.each(CONFIGS)(
	"a value that replaces a stored node holds only its own members — $mode / $runtime / permissions $permissions",
	({ mode, runtime, permissions }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Load the fixture, with every folder loaded, so a lazy instance answers as an eager one does.
		 * @returns {Promise<object>} The api.
		 */
		async function load() {
			const extra = permissions === "on" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {};
			api = await slothlet({ base: BASE, mode, runtime, silent: true, ...extra });
			await api.data.raw();
			await api.twin.raw();
			await api.writer.ready();
			return api;
		}

		/**
		 * Run the steps in a run, in a run opened inside a run, and on the plain-JS twin, then check the instance is as it
		 * started.
		 * @param {function(object): *} steps - The steps.
		 * @returns {Promise<{full: *, nested: *, twin: *}>} Each answer.
		 */
		async function all(steps) {
			await load();
			const full = await api.slothlet.context.run.self({}, steps);
			const nested = await api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, steps));
			const twin = steps(plain());
			expect(await api.data.raw()).toBe(START.box);
			expect(await api.twin.raw()).toBe(START.a);
			return { full, nested, twin };
		}

		/**
		 * Check that the run and the nested run answer as the twin, and that the twin answers as expected.
		 * @param {{full: *, nested: *, twin: *}} seen - The answers.
		 * @param {*} expected - The twin's answer.
		 * @returns {void}
		 */
		function same(seen, expected) {
			expect(seen.twin).toEqual(expected);
			expect(seen.full).toEqual(seen.twin);
			expect(seen.nested).toEqual(seen.twin);
		}

		/**
		 * What a member holds, read every way: its listed keys, `in` for a name, a read of the name, its descriptor.
		 * @param {object} node - The member.
		 * @param {string} name - The name.
		 * @returns {Array<*>} The reads.
		 */
		function reads(node, name) {
			const described = Object.getOwnPropertyDescriptor(node, name);
			return [Object.keys(node), name in node, shape(node[name]), described === undefined ? undefined : shape(described.value)];
		}

		describe("the names written below the old value", () => {
			it("are gone from the new value after a write made through the path", async () => {
				const seen = await all((v) => {
					v.data.box.inner.n = 5;
					v.data.box = { a: 1 };
					return [...reads(v.data.box, "inner"), v.data.box.inner?.n];
				});
				same(seen, [["a"], false, undefined, undefined, undefined]);
			});

			it("are gone from the new value after a member added through the path", async () => {
				const seen = await all((v) => {
					v.data.box.inner.extra = 2;
					v.data.box = { a: 1 };
					return reads(v.data.box, "inner");
				});
				same(seen, [["a"], false, undefined, undefined]);
			});

			it("are gone from the new value after a new value above it", async () => {
				const seen = await all((v) => {
					v.data.box.inner.n = 5;
					v.data = { box: { a: 1 } };
					return [...reads(v.data.box, "inner"), Object.keys(v.data)];
				});
				same(seen, [["a"], false, undefined, undefined, ["box"]]);
			});

			it("are gone from the new value when a key stored the node", async () => {
				const seen = await all((v) => {
					v.x = v.data.box;
					v.data.box = { a: 1 };
					return [...reads(v.data.box, "inner"), Object.keys(v.x)];
				});
				same(seen, [["a"], false, undefined, undefined, ["inner"]]);
			});

			it("are gone from the new value after a write made through a key that stored the node", async () => {
				const seen = await all((v) => {
					v.x = v.data.box;
					v.x.inner.n = 5;
					v.data.box = { a: 1 };
					return [...reads(v.data.box, "inner"), reads(v.x, "inner")];
				});
				same(seen, [["a"], false, undefined, undefined, [["inner"], true, { n: 5 }, { n: 5 }]]);
			});

			it("are gone from a key the node moves away from", async () => {
				const seen = await all((v) => {
					v.x = v.data.box;
					v.y = v.data.box;
					v.x.inner.n = 5;
					v.data.box = { a: 1 };
					v.x = { b: 1 };
					return [...reads(v.x, "inner"), v.y.inner.n];
				});
				same(seen, [["b"], false, undefined, undefined, 5]);
			});

			it("are gone from a key of a node the node moves away from", async () => {
				const seen = await all((v) => {
					v.data.x = v.data.box;
					v.y = v.data.box;
					v.data.x.inner.n = 5;
					v.data.box = { a: 1 };
					v.data.x = { b: 1 };
					return [...reads(v.data.x, "inner"), v.y.inner.n, ...reads(v.data.box, "inner")];
				});
				same(seen, [["b"], false, undefined, undefined, 5, ["a"], false, undefined, undefined]);
			});
		});

		describe("a definition that changes only a member's attributes", () => {
			// The member whose attributes the run changed is neither read nor assigned after the definition: a run reads it as
			// undefined then and refuses an assignment to it (#1753). A new value above it is what replaces it here.
			it("replaces nothing, so a new value above it keeps the writes made through a key that stored the node", async () => {
				const seen = await all((v) => {
					v.x = v.data.box;
					v.x.inner.n = 5;
					Object.defineProperty(v.data, "box", { enumerable: false });
					v.data = { box: { a: 1 } };
					return [v.x.inner.n, Object.keys(v.data.box), Object.keys(v.x)];
				});
				same(seen, [5, ["a"], ["inner"]]);
			});

			it("replaces nothing, so a new value above it keeps a member added through a key that stored the node", async () => {
				const seen = await all((v) => {
					v.x = v.data.box;
					v.x.top = 1;
					Object.defineProperty(v.data, "box", { enumerable: false });
					v.data = { box: { a: 1 } };
					return [v.x.top, "top" in v.data.box, Object.keys(v.x)];
				});
				same(seen, [1, false, ["inner", "top"]]);
			});
		});

		describe("a member written through a key that stored the node (#1747)", () => {
			it("stays on the key once the run removes the node at its path", async () => {
				const seen = await all((v) => {
					v.x = v.data.box;
					v.x.top = 1;
					delete v.data.box;
					return [v.x.top, "box" in v.data];
				});
				same(seen, [1, false]);
			});

			it("stays on the key once the run replaces the node at its path, and the new value holds none of it", async () => {
				const seen = await all((v) => {
					v.x = v.data.box;
					v.x.top = 1;
					v.data.box = { a: 1 };
					return [v.x.top, v.data.box.top, "top" in v.data.box, Object.keys(v.data.box)];
				});
				same(seen, [1, undefined, false, ["a"]]);
			});
		});
	}
);
