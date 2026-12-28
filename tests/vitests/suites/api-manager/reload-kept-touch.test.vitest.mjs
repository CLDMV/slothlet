/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/reload-kept-touch.test.vitest.mjs
 *	@Date: 2026-12-22T21:07:23-08:00 (1798002443)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T21:07:23-08:00 (1798002443)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reload keeps the writes the host made on a lazy node, and the node stays unloaded: the kept write
 * replays on the node's first touch, and the touch loads the node (#1937). The rows cover each first-touch kind — a
 * read, an `in`, a listing, a write of another member, a call, an await — across eager and lazy mode, both runtimes
 * and every permission mode, and pin what the host writes after the reload and the second reload do. An eager reload
 * is unchanged: it materializes its nodes and puts the kept writes on them there.
 * @module tests/vitests/suites/api-manager/reload-kept-touch
 */

import { describe, it, expect, afterEach } from "vitest";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const BASE = fileURLToPath(new URL("../../../../api_tests/api_test_2018_kept_touch/", import.meta.url));

const PERMISSIONS = {
	none: null,
	off: false,
	on: { mode: "on", policy: "allow", rules: [] },
	disabled: { mode: "disabled" }
};

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		Object.keys(PERMISSIONS).map((permissions) => ({
			mode,
			runtime,
			permissions,
			name: `${mode} / ${runtime} / permissions ${permissions}`
		}))
	)
);

/** The materialized state a reloaded node answers right after the reload: a lazy node the reload reset is unloaded, an eager one is built. */
const unloadedWhenLazy = (mode) => (mode === "lazy" ? false : true);

for (const { mode, runtime, permissions, name } of CONFIGS) {
	describe(`a kept write replays on the node's first touch > ${name}`, () => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		it("the reload loads nothing, and the kept member reads back on the first touch", async () => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(PERMISSIONS[permissions] === null ? {} : { permissions: PERMISSIONS[permissions] })
			});
			await api.math;
			api.math.customFlag = "preserved";
			await api.slothlet.api.reload(".");
			expect(api.slothlet.node(api.math).materialized, "the node right after the reload").toBe(unloadedWhenLazy(mode));
			// The read is the node's first touch: it answers the kept value, and a lazy node loads for what follows.
			expect(api.math.customFlag, "the kept member read back").toBe("preserved");
			expect(await api.math.add(1, 1), "the module's function answers").toBe(2);
		});

		it.each([
			["an `in` of the kept member", (api) => "customFlag" in api.math, true],
			["a listing of the node", (api) => Object.keys(api.math).includes("customFlag"), true],
			[
				"a write of another member",
				(api) => {
					api.math.other = 5;
					return api.math.other;
				},
				5
			],
			["a call of the module's function", (api) => api.math.add(1, 1), 2],
			["an await of the node", async (api) => (await api.math).label, "math"]
		])("%s replays the kept write first", async (_kind, touch, answer) => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(PERMISSIONS[permissions] === null ? {} : { permissions: PERMISSIONS[permissions] })
			});
			await api.math;
			api.math.customFlag = "preserved";
			await api.slothlet.api.reload(".");
			// The touch is the node's first: it answers as the loaded node does, with the kept write back before it.
			expect(await touch(api), "the touch answers").toBe(answer);
			expect(api.math.customFlag, "the kept member after the touch").toBe("preserved");
		});

		it("a kept write is replayed once, and a write made after it stands", async () => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(PERMISSIONS[permissions] === null ? {} : { permissions: PERMISSIONS[permissions] })
			});
			await api.math;
			api.math.customFlag = "preserved";
			await api.slothlet.api.reload(".");
			// The first touch replays the kept write; the host's later write goes over it, and the load puts nothing
			// back over what the host wrote.
			expect(api.math.customFlag, "the kept member on the first touch").toBe("preserved");
			api.math.customFlag = "later";
			await api.math;
			expect(api.math.customFlag, "the host's write after the replay").toBe("later");
		});

		it("a host write after the reload, before the first touch, wins over the kept value", async () => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(PERMISSIONS[permissions] === null ? {} : { permissions: PERMISSIONS[permissions] })
			});
			await api.math;
			api.math.customFlag = "preserved";
			await api.slothlet.api.reload(".");
			// Plain-JS order: the host's write is the later one, and the kept write replays under it.
			api.math.customFlag = "host";
			expect(api.math.customFlag, "the host's write").toBe("host");
			await api.math;
			expect(api.math.customFlag, "the host's write after the node loaded").toBe("host");
		});

		it("two reloads before the first touch keep the write held once", async () => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(PERMISSIONS[permissions] === null ? {} : { permissions: PERMISSIONS[permissions] })
			});
			await api.math;
			api.math.customFlag = "preserved";
			await api.slothlet.api.reload(".");
			await api.slothlet.api.reload(".");
			expect(api.slothlet.node(api.math).materialized, "the node after the second reload").toBe(unloadedWhenLazy(mode));
			expect(api.math.customFlag, "the kept member on the first touch").toBe("preserved");
			expect(await api.math.add(1, 1), "the module's function answers").toBe(2);
		});

		it("a push onto a kept array member survives the reload and the load", async () => {
			// The push mutates the kept array itself — no set records it — so the load replaying the kept write
			// has to replay the array as it stands, push included, in both modes and runtimes.
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(PERMISSIONS[permissions] === null ? {} : { permissions: PERMISSIONS[permissions] })
			});
			await api.math;
			api.math.list = ["a"];
			await api.slothlet.api.reload(".");
			api.math.list.push("b");
			expect(api.math.list, "the push before the load").toEqual(["a", "b"]);
			await api.math;
			expect(api.math.list, "the push after the node loaded").toEqual(["a", "b"]);
		});

		it("a kept write of an object value comes back whole", async () => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(PERMISSIONS[permissions] === null ? {} : { permissions: PERMISSIONS[permissions] })
			});
			await api.math;
			const kept = { tag: "kept" };
			api.math.held = kept;
			await api.slothlet.api.reload(".");
			await api.math;
			// The api hands the member back as its wrapped view, so the answer is the value, not the reference.
			expect(api.math.held, "the value the writer stored").toStrictEqual(kept);
		});

		it("a write made before the node has ever loaded is kept across a reload", async () => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(PERMISSIONS[permissions] === null ? {} : { permissions: PERMISSIONS[permissions] })
			});
			// The node has not loaded: the host's write is held by the record the reload then keeps, and the
			// first load answers it.
			api.math.customFlag = "early";
			await api.slothlet.api.reload(".");
			await api.math;
			expect(api.math.customFlag, "the early write after the load").toBe("early");
		});

		it("a write of a new member onto a file nobody has loaded is kept across a full reload", async () => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(PERMISSIONS[permissions] === null ? {} : { permissions: PERMISSIONS[permissions] })
			});
			// The math file has never loaded: the full reload keeps the write, and the node is told by itself, not
			// by its proxy, so the record survives the swap (#2400).
			api.math.n1 = "h";
			await api.slothlet.reload();
			await api.math;
			expect(api.math.n1, "the early new member after the full reload").toBe("h");
		});
	});
}
