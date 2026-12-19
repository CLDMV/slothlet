/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/write-deny-members-1471.test.vitest.mjs
 *	@Date: 2026-12-17T21:44:12-08:00 (1797572652)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T13:45:58-08:00 (1797630358)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A deny on an object's `:write` refuses the writes into the object, its members included.
 *
 * @description
 * Fixture `api_test_1471_write_deny_members`: `owner.data.config` is a data object a module owns (`a`, a nested
 * `deep`, an array `list`, a Map `map`), and the writer module `other` owns none of it. A `:write` deny on the
 * object used to refuse only replacing the object itself: an assignment, a `Reflect.set`, a `Object.defineProperty`,
 * a delete, a nested write, an array `push` and a `Map#set` beneath it all went through, where the same deny as
 * `.**:write` refuses every one of them. The rows hold the `:write` deny to that coverage, the replace it already
 * refused, the same refusals under `.**:write`, and the host's own write outside the denied caller. Eager and lazy;
 * async and live (#1471).
 *
 * The deny stays at the object's path: a `:write` deny on the file node itself (`owner.data`) or on a file's default
 * export (`owner.settings`) does not cover what is beneath it — a write to a member of the export, or of a member of
 * the default export, goes through, while a deny on a member of the default export itself still covers the writes
 * into it and none beside it. Under the deny on the object, a write through a reference a module holds and one
 * through a run's view (full and partial isolation) stay refused, and a more specific allow on `config.a` decides its
 * own path: the member write goes through, a deeper write stays refused.
 * @module tests/vitests/suites/permissions/write-deny-members-1471
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_1471_write_deny_members");
const DENIED = "PERMISSION_DENIED";

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(matrix)("a :write deny on an object covers its members > $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	/**
	 * Boot the fixture with one deny rule for the writer module, and load the nodes the rows write through.
	 * @param {string} target - The denied target path.
	 * @returns {Promise<object>} The api.
	 */
	const boot = async (target) => {
		api = await slothlet({
			base: FIXTURE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "other.**", target, effect: "deny" }] }
		});
		await api.owner.data.config;
		await api.other;
		return api;
	};

	/** The object's members, as the api holds them after the writes. */
	const readBack = () => {
		const config = api.owner.data.config;
		return {
			a: config.a,
			deepB: config.deep?.b,
			list: [...(config.list ?? [])],
			map: config.map instanceof Map ? [...config.map.entries()] : null
		};
	};

	it("refuses an assignment to a member", async () => {
		await boot("owner.data.config:write");
		expect(await api.other.assign()).toBe(DENIED);
		expect(readBack()).toEqual({ a: 1, deepB: 1, list: [1], map: [["k", 1]] });
	});

	it("refuses a Reflect.set of a member", async () => {
		await boot("owner.data.config:write");
		expect(await api.other.reflect()).toBe(DENIED);
		expect(readBack()).toEqual({ a: 1, deepB: 1, list: [1], map: [["k", 1]] });
	});

	it("refuses a write to a member of a member", async () => {
		await boot("owner.data.config:write");
		expect(await api.other.nested()).toBe(DENIED);
		expect(readBack()).toEqual({ a: 1, deepB: 1, list: [1], map: [["k", 1]] });
	});

	it("refuses a defineProperty on a member", async () => {
		await boot("owner.data.config:write");
		expect(await api.other.define()).toBe(DENIED);
		expect(readBack()).toEqual({ a: 1, deepB: 1, list: [1], map: [["k", 1]] });
	});

	it("refuses a delete of a member", async () => {
		await boot("owner.data.config:write");
		expect(await api.other.del()).toBe(DENIED);
		expect(readBack()).toEqual({ a: 1, deepB: 1, list: [1], map: [["k", 1]] });
	});

	it("refuses a push onto its array member", async () => {
		await boot("owner.data.config:write");
		expect(await api.other.push()).toBe(DENIED);
		expect(readBack()).toEqual({ a: 1, deepB: 1, list: [1], map: [["k", 1]] });
	});

	it("refuses a Map#set on its map member", async () => {
		await boot("owner.data.config:write");
		expect(await api.other.mapSet()).toBe(DENIED);
		expect(readBack()).toEqual({ a: 1, deepB: 1, list: [1], map: [["k", 1]] });
	});

	it("a control: it still refuses replacing the object", async () => {
		await boot("owner.data.config:write");
		expect(await api.other.replace()).toBe(DENIED);
		expect(readBack()).toEqual({ a: 1, deepB: 1, list: [1], map: [["k", 1]] });
	});

	it("a control: the same deny as .**:write refuses the writes too", async () => {
		await boot("owner.data.config.**:write");
		expect(await api.other.assign()).toBe(DENIED);
		expect(await api.other.push()).toBe(DENIED);
		expect(await api.other.mapSet()).toBe(DENIED);
		expect(readBack()).toEqual({ a: 1, deepB: 1, list: [1], map: [["k", 1]] });
	});

	it("a control: a write outside the denied caller still goes through", async () => {
		await boot("owner.data.config:write");
		api.owner.data.config.a = 2;
		expect(readBack().a).toBe(2);
	});
});

describe.each(matrix)(
	"a :write deny on a file node or its default export covers only its own path > $mode / $runtime",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			await api?.shutdown?.();
			api = null;
		});

		/**
		 * Boot the fixture with one deny rule for the writer module, and load the nodes the rows write through.
		 * @param {string} target - The denied target path.
		 * @returns {Promise<object>} The api.
		 */
		const boot = async (target) => {
			api = await slothlet({
				base: FIXTURE,
				mode,
				runtime,
				silent: true,
				permissions: { mode: "on", policy: "allow", rules: [{ caller: "other.**", target, effect: "deny" }] }
			});
			await api.owner.data.config;
			await api.owner.settings;
			await api.other;
			return api;
		};

		it("a deny on the file node leaves a write to a member of its export open", async () => {
			await boot("owner.data:write");
			expect(await api.other.assign()).toBe("ok");
			expect(api.owner.data.config.a).toBe(2);
			expect(api.owner.data.config.deep.b).toBe(1);
		});

		it("a deny on the file node leaves replacing its export open", async () => {
			await boot("owner.data:write");
			expect(await api.other.replaceConfigFive()).toBe("ok");
			expect(api.owner.data.config.a).toBe(5);
		});

		it("a deny on a file's default export leaves a write to its member open", async () => {
			await boot("owner.settings:write");
			expect(await api.other.assignSettings()).toBe("ok");
			expect(api.owner.settings.a).toBe(2);
		});

		it("a deny on a file's default export leaves a write beneath its member open", async () => {
			await boot("owner.settings:write");
			expect(await api.other.assignSettingsDeep()).toBe("ok");
			expect(api.owner.settings.deep.b).toBe(2);
		});

		it("a deny on a member of the default export covers the writes into it, and none beside it", async () => {
			await boot("owner.settings.deep:write");
			expect(await api.other.assignSettings()).toBe("ok");
			expect(api.owner.settings.a).toBe(2);
			expect(await api.other.assignSettingsDeep()).toBe(DENIED);
			expect(api.owner.settings.deep.b).toBe(1);
		});
	}
);

describe.each(matrix)(
	"under a deny on the data object a held reference and a run view stay refused > $mode / $runtime",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			await api?.shutdown?.();
			api = null;
		});

		/**
		 * Boot the fixture with the deny rule on the data object, and load the nodes the rows write through.
		 * @returns {Promise<object>} The api.
		 */
		const boot = async () => {
			api = await slothlet({
				base: FIXTURE,
				mode,
				runtime,
				silent: true,
				permissions: { mode: "on", policy: "allow", rules: [{ caller: "other.**", target: "owner.data.config:write", effect: "deny" }] }
			});
			await api.owner.data.config;
			await api.other;
			return api;
		};

		it("a write through a held reference is refused", async () => {
			await boot();
			expect(await api.other.holdAssign()).toBe(DENIED);
			expect(api.owner.data.config.a).toBe(1);
			expect(api.owner.data.config.deep.b).toBe(1);
		});

		it("a write through a run's view under full isolation is refused", async () => {
			await boot();
			const report = await api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => api.other.assign() });
			expect(report).toBe(DENIED);
			expect(api.owner.data.config.a).toBe(1);
			expect(api.owner.data.config.deep.b).toBe(1);
		});

		it("a write through a run's view under partial isolation is refused", async () => {
			await boot();
			const report = await api.slothlet.context.scope({ context: {}, isolation: "partial", fn: () => api.other.assign() });
			expect(report).toBe(DENIED);
			expect(api.owner.data.config.a).toBe(1);
			expect(api.owner.data.config.deep.b).toBe(1);
		});
	}
);

describe.each(matrix)(
	"a more specific allow beneath a deny on the data object decides its own path > $mode / $runtime",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			await api?.shutdown?.();
			api = null;
		});

		/**
		 * Boot the fixture with the deny on the data object and the allow on its member `a`, and load the nodes the rows
		 * write through.
		 * @returns {Promise<object>} The api.
		 */
		const boot = async () => {
			api = await slothlet({
				base: FIXTURE,
				mode,
				runtime,
				silent: true,
				permissions: {
					mode: "on",
					policy: "allow",
					rules: [
						{ caller: "other.**", target: "owner.data.config:write", effect: "deny" },
						{ caller: "other.**", target: "owner.data.config.a:write", effect: "allow" }
					]
				}
			});
			await api.owner.data.config;
			await api.other;
			return api;
		};

		it("the allowed member write goes through and a deeper write stays refused", async () => {
			await boot();
			expect(await api.other.assign()).toBe("ok");
			expect(api.owner.data.config.a).toBe(2);
			expect(await api.other.nested()).toBe(DENIED);
			expect(api.owner.data.config.deep.b).toBe(1);
		});
	}
);
