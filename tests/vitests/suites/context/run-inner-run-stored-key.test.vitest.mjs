/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-inner-run-stored-key.test.vitest.mjs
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
 * @fileoverview A run opened in another run keeps its changes to a value the outer run stored under a key in itself: the
 * outer run reads the value as it left it, at the root, below a node and below an object the run made, with and without a
 * tree of the run's own (#2027).
 *
 * Fixture: `api_tests/api_test_run_stored_node_reference`.
 */
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_stored_node_reference");
const BASE = path.join(FIXTURE, "api");
const EXT = path.join(FIXTURE, "mods", "ext");

// The permissions settings: none (no `permissions` config), off (`false`), on (the default-allow policy) and disabled.
const PERMISSIONS = {
	none: null,
	off: false,
	on: { mode: "on", policy: "allow", rules: [] },
	disabled: { mode: "disabled" }
};

const CONFIGS = [];
for (const tree of [false, true]) {
	for (const [mode, runtime] of [
		["eager", "async"],
		["lazy", "async"],
		["eager", "live"],
		["lazy", "live"]
	]) {
		for (const permissions of Object.keys(PERMISSIONS)) CONFIGS.push({ mode, runtime, tree, permissions });
	}
}

describe.each(CONFIGS)(
	"an inner run keeps its changes to a value the outer run stored — $mode / $runtime / tree $tree / permissions $permissions",
	({ mode, runtime, tree, permissions }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Run a callback in a run, with a tree of the run's own when the config asks for one, and give it the place the value is
		 * stored in, as `at`.
		 * @param {string} where - "root", "node" or "made".
		 * @param {Function} body - The callback, given the place the value is stored in.
		 * @returns {Promise<*>} The callback's answer.
		 */
		async function inOuter(where, body) {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(PERMISSIONS[permissions] === null ? {} : { permissions: PERMISSIONS[permissions] })
			});
			await api.data.raw();
			return api.slothlet.context.run.self({}, async (outer) => {
				if (tree) await api.slothlet.api.add("ext1", EXT);
				let at = outer;
				if (where === "node") at = outer.data;
				if (where === "made") {
					outer.made = {};
					at = outer.made;
				}
				at.cfg = { a: 1 };
				at.cfg.a = 2;
				return body(at);
			});
		}

		describe.each(["root", "node", "made"])("stored at the %s", (where) => {
			it("a write made by the inner run stays in the inner run", async () => {
				const seen = await inOuter(where, async (at) => {
					const during = await api.slothlet.context.run.self({}, async (inner) => {
						const place = where === "root" ? inner : where === "node" ? inner.data : inner.made;
						place.cfg.a = 3;
						return [place.cfg.a, at.cfg.a];
					});
					return [during, at.cfg.a];
				});
				expect(seen).toEqual([[3, 2], 2]);
			});

			it("a member the inner run defines stays in the inner run", async () => {
				const seen = await inOuter(where, async (at) => {
					const during = await api.slothlet.context.run.self({}, async (inner) => {
						const place = where === "root" ? inner : where === "node" ? inner.data : inner.made;
						Object.defineProperty(place.cfg, "z", { value: 7, configurable: true, writable: true, enumerable: true });
						return [place.cfg.z, "z" in at.cfg];
					});
					return [during, "z" in at.cfg];
				});
				expect(seen).toEqual([[7, false], false]);
			});

			it("a member the inner run deletes stays in the inner run", async () => {
				const seen = await inOuter(where, async (at) => {
					const during = await api.slothlet.context.run.self({}, async (inner) => {
						const place = where === "root" ? inner : where === "node" ? inner.data : inner.made;
						delete place.cfg.a;
						return ["a" in place.cfg, at.cfg.a];
					});
					return [during, at.cfg.a];
				});
				expect(seen).toEqual([[false, 2], 2]);
			});
		});

		it("the issue's shape: the inner write is not seen by the outer run while the inner run is open", async () => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(PERMISSIONS[permissions] === null ? {} : { permissions: PERMISSIONS[permissions] })
			});
			await api.data.raw();
			const seen = await api.slothlet.context.run.self({}, async (outer) => {
				if (tree) await api.slothlet.api.add("ext1", EXT);
				outer.cfg = { n: 1 };
				let whileOpen;
				const innerSaw = await api.slothlet.context.run.self({}, async (inner) => {
					inner.cfg.n = 5;
					whileOpen = outer.cfg.n;
					return inner.cfg.n;
				});
				return [innerSaw, whileOpen, outer.cfg.n];
			});
			expect(seen).toEqual([5, 1, 1]);
		});

		it("three nested runs each keep their own change to the stored value", async () => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(PERMISSIONS[permissions] === null ? {} : { permissions: PERMISSIONS[permissions] })
			});
			await api.data.raw();
			const seen = await api.slothlet.context.run.self({}, async (outer) => {
				if (tree) await api.slothlet.api.add("ext1", EXT);
				outer.cfg = { n: 1 };
				const middle = await api.slothlet.context.run.self({}, async (mid) => {
					mid.cfg.n = 2;
					const inner = await api.slothlet.context.run.self({}, async (last) => {
						last.cfg.n = 3;
						return [last.cfg.n, mid.cfg.n, outer.cfg.n];
					});
					return [inner, mid.cfg.n, outer.cfg.n];
				});
				return [middle, outer.cfg.n];
			});
			expect(seen).toEqual([[[3, 2, 1], 2, 1], 1]);
		});

		it("a middle run that writes the value and then opens an inner run keeps its write from the outer run", async () => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(PERMISSIONS[permissions] === null ? {} : { permissions: PERMISSIONS[permissions] })
			});
			await api.data.raw();
			const seen = await api.slothlet.context.run.self({}, async (outer) => {
				if (tree) await api.slothlet.api.add("ext1", EXT);
				outer.cfg = { n: 1 };
				const middle = await api.slothlet.context.run.self({}, async (mid) => {
					mid.cfg.n = 2;
					const inner = await api.slothlet.context.run.self({}, async (last) => {
						const first = last.cfg.n;
						last.cfg.n = 3;
						return [first, last.cfg.n, mid.cfg.n];
					});
					return [inner, mid.cfg.n];
				});
				return [middle, outer.cfg.n];
			});
			expect(seen).toEqual([[[2, 3, 2], 2], 1]);
		});

		it("an array index the inner run writes stays in the inner run", async () => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(PERMISSIONS[permissions] === null ? {} : { permissions: PERMISSIONS[permissions] })
			});
			await api.data.raw();
			const seen = await api.slothlet.context.run.self({}, async (outer) => {
				if (tree) await api.slothlet.api.add("ext1", EXT);
				outer.list = [1, 2, 3];
				const during = await api.slothlet.context.run.self({}, async (inner) => {
					inner.list[1] = 9;
					inner.list.push(4);
					return [[...inner.list], [...outer.list]];
				});
				return [during, [...outer.list]];
			});
			expect(seen).toEqual([
				[
					[1, 9, 3, 4],
					[1, 2, 3]
				],
				[1, 2, 3]
			]);
		});

		it.skipIf(tree)(
			"a node stored, its path replaced, written through the key and put back reads one object (#2099, no tree)",
			async () => {
				api = await slothlet({
					base: BASE,
					mode,
					runtime,
					silent: true,
					...(PERMISSIONS[permissions] === null ? {} : { permissions: PERMISSIONS[permissions] })
				});
				await api.data.raw();
				const seen = await api.slothlet.context.run.self({}, async (outer) => {
					const b = outer.data.box;
					outer.data.box = { inner: { n: 9 } };
					outer.cfg = b;
					outer.cfg.inner.n = 5;
					outer.data.box = b;
					return [outer.cfg.inner.n, outer.data.box.inner.n];
				});
				expect(seen).toEqual([5, 5]);
			}
		);

		it("a setter the inner run calls through the stored value changes the value in the inner run only", async () => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(PERMISSIONS[permissions] === null ? {} : { permissions: PERMISSIONS[permissions] })
			});
			await api.data.raw();
			const seen = await api.slothlet.context.run.self({}, async (outer) => {
				if (tree) await api.slothlet.api.add("ext1", EXT);
				outer.cfg = {
					held: 1,
					get v() {
						return this.held;
					},
					set v(next) {
						this.held = next;
					}
				};
				const during = await api.slothlet.context.run.self({}, async (inner) => {
					inner.cfg.v = 5;
					return [inner.cfg.v, outer.cfg.v];
				});
				return [during, outer.cfg.v];
			});
			expect(seen).toEqual([[5, 1], 1]);
		});

		// Held to it.fails (#2318): a node stored under a symbol key is handed out as the raw node, not the run's view
		// of it, so the inner run's write through the key reads through the outer run's view too — the outer run loses
		// the write's isolation while the instance keeps its own value. Wrong on the base and on next alike, so it is a
		// gap of its own, not this PR's.
		it.fails("a node the inner run stores under a symbol key keeps its writes in the inner run", async () => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(PERMISSIONS[permissions] === null ? {} : { permissions: PERMISSIONS[permissions] })
			});
			await api.data.raw();
			const seen = await api.slothlet.context.run.self({}, async (outer) => {
				if (tree) await api.slothlet.api.add("ext1", EXT);
				const key = Symbol("held");
				outer[key] = outer.data.box;
				const during = await api.slothlet.context.run.self({}, async (inner) => {
					inner[key].inner.n = 5;
					return [inner[key].inner.n, outer[key].inner.n];
				});
				return [during, outer[key].inner.n];
			});
			expect(seen).toEqual([[5, 1], 1]);
		});

		// Held to it.fails (#2318): the same gap through a symbol key on an object the run made — the write crosses to
		// the instance itself, not only the runs' views. Wrong on the base and on next alike, so it is a gap of its
		// own, not this PR's.
		it.fails("a node the inner run stores under a symbol key on an object the run made keeps the instance's value", async () => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(PERMISSIONS[permissions] === null ? {} : { permissions: PERMISSIONS[permissions] })
			});
			await api.data.raw();
			const seen = await api.slothlet.context.run.self({}, async (outer) => {
				if (tree) await api.slothlet.api.add("ext1", EXT);
				const key = Symbol("held");
				outer.made = {};
				outer.made[key] = outer.data.box;
				const during = await api.slothlet.context.run.self({}, async (inner) => {
					inner.made[key].inner.n = 5;
					return [inner.made[key].inner.n, outer.made[key].inner.n];
				});
				return [during, outer.made[key].inner.n, api.data.box.inner.n];
			});
			expect(seen).toEqual([[5, 1], 1, 1]);
		});

		// A function node stored under a key: a write through the key stays in the run on this fix (and on the base);
		// on next it reaches the instance. The row holds the fix's answer.
		it("a function node the inner run stores under a key keeps its writes in the inner run", async () => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(PERMISSIONS[permissions] === null ? {} : { permissions: PERMISSIONS[permissions] })
			});
			await api.data.raw();
			const seen = await api.slothlet.context.run.self({}, async (outer) => {
				if (tree) await api.slothlet.api.add("ext1", EXT);
				outer.f = outer.data.raw;
				const during = await api.slothlet.context.run.self({}, async (inner) => {
					inner.f.marked = true;
					return [inner.f.marked, outer.f.marked];
				});
				return [during, outer.f.marked];
			});
			expect(seen).toEqual([[true, undefined], undefined]);
		});
	}
);
