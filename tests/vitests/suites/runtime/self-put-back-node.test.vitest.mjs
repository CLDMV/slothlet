/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/runtime/self-put-back-node.test.vitest.mjs
 *	@Date: 2026-12-18T19:05:45-08:00 (1797649545)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T02:23:17-08:00 (1798021397)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node written back to its own path emits `impl:changed` when it changes what is at the path, and stays
 * silent when it is the node already there; a node of another instance at the same path is stored as a new node.
 * @module tests/vitests/suites/runtime/self-put-back-node
 */
import { describe, it, expect } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolve } from "node:path";

const BASE = resolve("api_tests/api_test_put_back");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

describe.each(CONFIGS)("a node written back to its path > $mode / $runtime", ({ mode, runtime }) => {
	const make = async () => {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true });
		const seen = [];
		api.slothlet.lifecycle.on("impl:changed", (data) => {
			if (data.path.join(".") === "w") seen.push(data);
		});
		return { api, seen };
	};

	it("emits one impl:changed for a swap and one for the put-back", async () => {
		const { api, seen } = await make();
		try {
			await api.r.act.set({ t: 1 });
			await api.r.act.keep();
			const before = seen.length;
			await api.r.act.set({ t: 2 });
			expect(seen.length - before).toBe(1);
			await api.r.act.restore();
			expect(seen.length - before).toBe(2);
			expect(api.w.t).toBe(1);
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("emits impl:created for a put-back after a delete", async () => {
		const { api, seen } = await make();
		try {
			await api.r.act.set({ t: 1 });
			await api.r.act.keep();
			await api.r.act.remove();
			const before = seen.length;
			const created = [];
			api.slothlet.lifecycle.on("impl:created", (data) => {
				if (data.path.join(".") === "w") created.push(data);
			});
			await api.r.act.restore();
			expect(seen.length - before).toBe(0);
			expect(created.length).toBe(1);
			expect(api.w.t).toBe(1);
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("stays silent when the node is written over itself", async () => {
		const { api, seen } = await make();
		try {
			await api.r.act.set({ t: 1 });
			await api.r.act.keep();
			const before = seen.length;
			await api.r.act.restore();
			expect(seen.length - before).toBe(0);
			expect(api.w.t).toBe(1);
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("stores a node of another instance at the same path as a new node", async () => {
		const { api } = await make();
		const other = await slothlet({ base: BASE, mode, runtime, silent: true });
		try {
			await api.r.act.set({ t: 1 });
			await other.r.act.set({ t: 2 });
			const foreign = other.w;
			await api.r.act.set(foreign);
			expect(api.w).not.toBe(foreign);
			expect(api.w.t).toBe(2);
			expect(other.w).toBe(foreign);
			expect(other.w.t).toBe(2);
		} finally {
			await api.slothlet.shutdown();
			await other.slothlet.shutdown();
		}
	});
});
