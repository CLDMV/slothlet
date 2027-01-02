/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-run-keeps-net-state.test.vitest.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:45:12-08:00 (1798825512)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A reload in a run keeps the tree's net state (#1136).
 *
 * @description
 * A reload inside a run keeps the net state of every member the tree's runtime changed, as the tree read it just before
 * the reload: its value, its absence, or, for an array, its contents. That covers what was carried in when the tree was
 * made, the run's own changes, and the writes that were waiting on unloaded lazy nodes — and a later change of the run
 * wins over a carried one, because the state is read off the tree, not replayed from a log. A member the instance
 * changed before the run stays as the run read it, and the instance reads the carried state after the run.
 *
 * Each case is compared against a literal expected value (the plain-JS answer for members and arrays; the answer a
 * reload outside a run gives, which is next's, for prototypes).
 *
 * Fixture: `api_tests/api_test_run_host_writes_before_tree`, with `other` as another folder of the same root module.
 * @module tests/vitests/suites/lifecycle/reload-run-keeps-net-state
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURES = path.resolve(TEST_DIRS.API_TEST_SELF_WRITE_REACH, "..");
const BASE = path.join(FIXTURES, "api_test_run_host_writes_before_tree", "api");
const EXTRA = path.join(FIXTURES, "api_test_run_write_copies_extra", "api");

const configs = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		["full", "partial"].map((isolation) => ({ mode, runtime, isolation, name: `${mode} / ${runtime} / ${isolation}` }))
	)
);

/**
 * A definition with the attributes an assignment gives, through `Object.defineProperty`.
 * @param {object} target - The object to define on.
 * @param {string} key - The member.
 * @param {*} value - The value.
 * @returns {void}
 */
const define = (target, key, value) => Object.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true });

describe.each(configs)("a reload in a run keeps the tree's net state > $name", ({ mode, runtime, isolation }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	/**
	 * Load the fixture, the `data` module left to lazy loads.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, scope: { isolation } });
		await api.writer.warm();
		return api;
	}

	/**
	 * Load what a lazy run's tree has not loaded yet, so a read after it reads the module's values.
	 * @returns {Promise<void>}
	 */
	async function loaded() {
		await api.data.ready();
	}

	/**
	 * The reload a run makes, with the `data` module's values read before and after it.
	 * @param {function(object): Promise<*>} body - What the run does around the reload.
	 * @param {string} [target="other"] - The path the run reloads.
	 * @returns {Promise<*>} What the body returns.
	 */
	async function runReload(body, target = "other") {
		return api.slothlet.context.run({}, async () => {
			const first = await body(async () => {
				await api.slothlet.api.reload(target);
				await loaded();
			});
			return first;
		});
	}

	it("a change of the run after a carried one wins, and a later reload keeps it (delete, then set)", async () => {
		await load();
		const seen = await runReload(async (reload) => {
			delete api.data.cfg.n;
			await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
			api.data.cfg.n = 4;
			await reload();
			return api.data.cfg.n;
		});
		expect(seen).toBe(4);
		await loaded();
		expect(api.data.cfg.n).toBe(4);
	});

	it("a change of the run after a carried one wins, and a later reload keeps it (set, reload, set, reload)", async () => {
		await load();
		const seen = await runReload(async (reload) => {
			api.data.cfg.n = 2;
			await reload();
			api.data.cfg.n = 7;
			await reload();
			return api.data.cfg.n;
		});
		expect(seen).toBe(7);
		await loaded();
		expect(api.data.cfg.n).toBe(7);
	});

	it("a deletion of the run after a carried definition is kept by a later reload", async () => {
		await load();
		const seen = await runReload(async (reload) => {
			define(api.data.cfg, "d", 3);
			await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
			delete api.data.cfg.d;
			await reload();
			return "d" in api.data.cfg;
		});
		expect(seen).toBe(false);
		await loaded();
		expect("d" in api.data.cfg).toBe(false);
	});

	it("a deletion of the run after a reload is kept by a later reload", async () => {
		await load();
		const seen = await runReload(async (reload) => {
			define(api.data.cfg, "e", 3);
			await reload();
			delete api.data.cfg.e;
			await reload();
			return "e" in api.data.cfg;
		});
		expect(seen).toBe(false);
		await loaded();
		expect("e" in api.data.cfg).toBe(false);
	});

	it("a carried assignment after a carried deletion is kept", async () => {
		await load();
		const seen = await runReload(async (reload) => {
			delete api.data.cfg.m;
			api.data.cfg.m = 4;
			await reload();
			return api.data.cfg.m;
		});
		expect(seen).toBe(4);
		await loaded();
		expect(api.data.cfg.m).toBe(4);
	});

	it("the instance reads the carried state after the run (delete, then set)", async () => {
		await load();
		await api.slothlet.context.run({}, async () => {
			delete api.data.cfg.m;
			api.data.cfg.m = 4;
			await api.slothlet.api.reload("other");
		});
		await loaded();
		expect(api.data.cfg.m).toBe(4);
	});

	it("the instance reads the carried state after the run (delete, set once the tree is there, reload)", async () => {
		await load();
		await api.slothlet.context.run({}, async () => {
			delete api.data.cfg.n;
			await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
			api.data.cfg.n = 4;
			await api.slothlet.api.reload("other");
		});
		await loaded();
		expect(api.data.cfg.n).toBe(4);
	});

	it("a push the run carried is kept", async () => {
		await load();
		const carried = await runReload(async (reload) => {
			api.data.list.push(3);
			await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
			await reload();
			return [...api.data.list];
		});
		expect(carried).toEqual([1, 2, 3]);
		await loaded();
		expect([...api.data.list]).toEqual([1, 2, 3]);
	});

	it("a push the run made once it had a tree is kept", async () => {
		await load();
		const own = await runReload(async (reload) => {
			await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
			api.data.list.push(3);
			await reload();
			return [...api.data.list];
		});
		expect(own).toEqual([1, 2, 3]);
		await loaded();
		expect([...api.data.list]).toEqual([1, 2, 3]);
	});

	it("an index the run set is kept by the reload", async () => {
		await load();
		const set = await runReload(async (reload) => {
			await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
			api.data.list[0] = 9;
			await reload();
			return [...api.data.list];
		});
		expect(set).toEqual([9, 2]);
		await loaded();
		expect([...api.data.list]).toEqual([9, 2]);
	});

	it("an index the run deleted is kept by the reload", async () => {
		await load();
		const gone = await runReload(async (reload) => {
			await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
			delete api.data.list[0];
			await reload();
			return [0 in api.data.list, api.data.list.length];
		});
		expect(gone).toEqual([false, 2]);
		await loaded();
		expect([0 in api.data.list, api.data.list.length]).toEqual([false, 2]);
	});

	it("a length the run gave is kept by the reload", async () => {
		await load();
		const shortened = await runReload(async (reload) => {
			await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
			api.data.list.length = 1;
			await reload();
			return [...api.data.list];
		});
		expect(shortened).toEqual([1]);
		await loaded();
		expect([...api.data.list]).toEqual([1]);
	});

	it("a member the instance deleted before the run stays deleted across the reload", async () => {
		await load();
		delete api.data.cfg.n;
		const seen = await runReload(async (reload) => {
			await reload();
			return ["n" in api.data.cfg, api.data.cfg.n];
		});
		expect(seen).toEqual([false, undefined]);
		await loaded();
		expect("n" in api.data.cfg).toBe(false);
	});

	it("a nested member the instance deleted before the run stays deleted across the reload", async () => {
		await load();
		delete api.data.cfg.nested.a;
		const seen = await runReload(async (reload) => {
			await reload();
			return "a" in api.data.cfg.nested;
		});
		expect(seen).toBe(false);
		await loaded();
		expect("a" in api.data.cfg.nested).toBe(false);
	});

	it("a push the instance made before the run is kept across the reload", async () => {
		await load();
		api.data.list.push(3);
		const seen = await runReload(async (reload) => {
			await reload();
			return [...api.data.list];
		});
		expect(seen).toEqual([1, 2, 3]);
		await loaded();
		expect([...api.data.list]).toEqual([1, 2, 3]);
	});

	it("an inner run's deletion is kept by the reload, and the outer run reads its own state after", async () => {
		await load();
		const seen = await api.slothlet.context.run({}, async () => {
			await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
			api.data.cfg.n = 2;
			return api.slothlet.context.run({}, async () => {
				delete api.data.cfg.m;
				await api.slothlet.api.reload("other");
				await loaded();
				return [api.data.cfg.n, "m" in api.data.cfg];
			});
		});
		expect(seen).toEqual([2, false]);
		await loaded();
		expect([api.data.cfg.n, "m" in api.data.cfg]).toEqual([2, false]);
	});

	it("an inner run reads the outer run's write made before its tree, through an add", async () => {
		await load();
		const seen = await api.slothlet.context.run({}, async () => {
			api.data.cfg.n = 2;
			return api.slothlet.context.run({}, async () => {
				delete api.data.cfg.m;
				await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
				await loaded();
				return [api.data.cfg.n, "m" in api.data.cfg];
			});
		});
		expect(seen).toEqual([2, false]);
	});

	it("an inner run reads the outer run's write made before its tree, through a reload", async () => {
		await load();
		const seen = await api.slothlet.context.run({}, async () => {
			api.data.cfg.n = 2;
			return api.slothlet.context.run({}, async () => {
				delete api.data.cfg.m;
				await api.slothlet.api.reload("other");
				await loaded();
				return [api.data.cfg.n, "m" in api.data.cfg];
			});
		});
		expect(seen).toEqual([2, false]);
	});

	if (mode === "lazy") {
		it("a later change of the run wins over an earlier reload's kept one, with no load between the reloads", async () => {
			await load();
			const seen = await api.slothlet.context.run({}, async () => {
				api.data.cfg.n = 2;
				await api.slothlet.api.reload("other");
				api.data.cfg.n = 7;
				await api.slothlet.api.reload("other");
				await loaded();
				return api.data.cfg.n;
			});
			expect(seen).toBe(7);
			await loaded();
			expect(api.data.cfg.n).toBe(7);
		});

		it("a later deletion of the run wins over an earlier reload's kept one, with no load between the reloads", async () => {
			await load();
			const seen = await api.slothlet.context.run({}, async () => {
				define(api.data.cfg, "e", 3);
				await api.slothlet.api.reload("other");
				delete api.data.cfg.e;
				await api.slothlet.api.reload("other");
				await loaded();
				return "e" in api.data.cfg;
			});
			expect(seen).toBe(false);
			await loaded();
			expect("e" in api.data.cfg).toBe(false);
		});

		it("a later change outside a run wins over an earlier reload's kept one, with no load between the reloads", async () => {
			await load();
			api.data.cfg.n = 2;
			await api.slothlet.api.reload("other");
			api.data.cfg.n = 7;
			await api.slothlet.api.reload("other");
			await loaded();
			expect(api.data.cfg.n).toBe(7);
		});

		it("a later deletion outside a run wins over an earlier reload's kept one, with no load between the reloads", async () => {
			await load();
			define(api.data.cfg, "e", 3);
			await api.slothlet.api.reload("other");
			delete api.data.cfg.e;
			await api.slothlet.api.reload("other");
			await loaded();
			expect("e" in api.data.cfg).toBe(false);
		});

		it("a write waiting on an unloaded node is kept when another path of its module is reloaded", async () => {
			await load();
			api.data.cfg.n = 2;
			await api.slothlet.api.reload("other");
			await loaded();
			expect(api.data.cfg.n).toBe(2);
		});

		it("a deletion waiting on an unloaded node is kept when another path of its module is reloaded", async () => {
			await load();
			delete api.data.cfg.m;
			await api.slothlet.api.reload("other");
			await loaded();
			expect("m" in api.data.cfg).toBe(false);
		});

		it("a new member waiting on an unloaded node is kept when another path of its module is reloaded", async () => {
			await load();
			api.data.cfg.z = 5;
			await api.slothlet.api.reload("other");
			await loaded();
			expect(api.data.cfg.z).toBe(5);
		});

		it("a deletion of a member the module did not load yet takes effect once it loads", async () => {
			await load();
			delete api.data.cfg;
			await loaded();
			expect("cfg" in api.data).toBe(false);
		});
	}

	it("a prototype given to a member in the run is kept by a reload of another path, which leaves the node as it is", async () => {
		await load();
		const seen = await runReload(async (reload) => {
			Object.setPrototypeOf(api.data.cfg, { inherited: 1 });
			await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
			await reload();
			return api.data.cfg.inherited;
		});
		expect(seen).toBe(1);
	});

	if (mode === "eager") {
		it("a prototype given to a member in the run is not kept by the reload, as outside one", async () => {
			await load();
			const seen = await runReload(async (reload) => {
				Object.setPrototypeOf(api.data.cfg, { inherited: 1 });
				await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
				await reload();
				return api.data.cfg.inherited;
			}, ".");
			expect(seen).toBeUndefined();
			// The instance's own tree is untouched by the run's reload: the prototype the host gave it before the run is
			// still there, as it is after a reload outside a run.
			await loaded();
			expect(api.data.cfg.inherited).toBe(1);
		});

		it("a prototype given to an array member in the run is not kept by the reload, as outside one", async () => {
			await load();
			const seen = await runReload(async (reload) => {
				Object.setPrototypeOf(api.data.list, { inherited: 1 });
				await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
				await reload();
				return api.data.list.inherited;
			}, ".");
			expect(seen).toBeUndefined();
			await loaded();
			expect(api.data.list.inherited).toBe(1);
		});
	}
});
