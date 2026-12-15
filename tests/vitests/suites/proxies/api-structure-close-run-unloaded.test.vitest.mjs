/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close-run-unloaded.test.vitest.mjs
 *	@Date: 2026-12-13T22:05:00-08:00 (1797228300)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T22:59:20-08:00 (1797317960)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Closing an unloaded lazy node through a run is refused as outside one: a folder that has not loaded is api
 * structure to a run's view as to the instance, so with the option off the host's closing of it through the run's view, a
 * module's closing through its own `self` inside the run, and a closing through a reference kept from before the run are
 * all refused, in a full isolation as in a partial one, and a definition that would fix a member on it is refused too.
 * What the node turns out to be does not decide the answer. A file node below an unloaded folder is structure to the run
 * the same way, whatever it exports, and a file an `api.add()` mounts below an unloaded folder of its own is refused too
 * — a node nothing has loaded counts as structure until its first load records what it is (the await-first rule). A close
 * BELOW an unloaded folder is the instance's to judge, not the run's: through a partial view or a reference kept from
 * before the run the stand-in queues it (what is below is not known yet) and the load refuses it, reports it, and leaves
 * the node open, as the lazy-queued suite pins for a close made outside a run. A node that has loaded answers as what its
 * load found, after a reload too: a self-named function leaf and a member of a file's exports close on the run's copy, as
 * they do in eager, where the load is done at boot. Data below an unloaded file is not structure to a run at all, whatever
 * the file turns out to hold: in a full isolation the run's own copy of it takes the close or the fixed definition, and
 * the instance is untouched.
 * @module tests/vitests/suites/proxies/api-structure-close-run-unloaded
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_structure_close_run_unloaded/api");
const PLUG = resolve("api_tests/api_test_structure_close_run_unloaded/plug");
const RUNTIMES = ["async", "live"];
const REFUSED = "API_STRUCTURE_CLOSE_REFUSED";
const TARGETS = [
	["the root", (view) => view, ""],
	["a folder", (view) => view.top, "top"],
	["a nested folder", (view) => view.top.mid, "top.mid"]
];

/**
 * What a change answers: `ok`, or the code (or name and message) of what it threw.
 * @param {Function} change - The change.
 * @returns {string} The answer.
 */
const answer = (change) => {
	try {
		change();
		return "ok";
	} catch (error) {
		return error.code ?? `${error.constructor.name}: ${error.message}`;
	}
};

describe.each(RUNTIMES)("closing an unloaded lazy node through a run ($runtime)", (runtime) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	/** Load the instance lazily and touch one loaded member, so the folder rows below are about nodes that have not loaded. */
	const load = async () => {
		api = await slothlet({ base: FIXTURE, mode: "lazy", runtime, silent: true });
		await api.leaf;
	};

	it.each(TARGETS)("Object.freeze on the view of %s is refused in a full isolation", async (_name, at) => {
		await load();
		const seen = await api.slothlet.context.scope({
			context: {},
			isolation: "full",
			self: true,
			fn: (view) => answer(() => Object.freeze(at(view)))
		});
		expect(seen).toBe(REFUSED);
		expect(Object.isExtensible(api.top)).toBe(true);
	});

	it.each([TARGETS[0], TARGETS[1]])("Object.freeze on %s is refused in a partial isolation", async (_name, at) => {
		await load();
		const seen = await api.slothlet.context.scope({
			context: {},
			isolation: "partial",
			self: true,
			fn: (view) => answer(() => Object.freeze(at(view)))
		});
		expect(seen).toBe(REFUSED);
		expect(Object.isExtensible(api.top)).toBe(true);
	});

	// The nested folder's close is not the run's to decide: it reaches the instance, whose stand-in queues it (what is
	// below is not known yet), and the load judges it where it lands — refused, reported, the node left open — as the
	// lazy-queued suite pins for a close made outside a run.
	it("a close below an unloaded folder in a partial isolation is queued: the load refuses it, reports it, and the node stays open", async () => {
		await load();
		const seen = await api.slothlet.context.scope({
			context: {},
			isolation: "partial",
			self: true,
			fn: (view) => answer(() => Object.freeze(view.top.mid))
		});
		expect(seen).toBe("ok");
		// The load is the event the queued close is judged on: loading the chain through the callable leaf applies it, and
		// whoever awaits through the load gets the refusal, as the lazy-queued suite pins.
		await expect(api.top.mid.deep).rejects.toMatchObject({
			code: "LAZY_WRITE_REFUSED",
			cause: expect.objectContaining({ code: REFUSED })
		});
		expect(api.slothlet.warnings.get().some((warning) => warning.code === "WARNING_LAZY_WRITE_REFUSED")).toBe(true);
		const node = api.top.mid;
		expect([Object.isExtensible(node), Object.isSealed(node), Object.isFrozen(node)]).toEqual([true, false, false]);
		node.mine = 1;
		expect(delete node.mine).toBe(true);
	});

	it.each(TARGETS)("a module's closing of %s through self inside a run is refused", async (_name, _at, path) => {
		await load();
		await api.closer;
		const seen = await api.slothlet.context.run({}, () => api.closer.close(path, "freeze"));
		expect(seen).toBe(REFUSED);
		expect(Object.isExtensible(api.top)).toBe(true);
	});

	it.each([TARGETS[0], TARGETS[1]])("a closing through a reference kept from before the run is refused inside one", async (_name, at) => {
		await load();
		const kept = at(api);
		const seen = await api.slothlet.context.run({}, () => answer(() => Object.freeze(kept)));
		expect(seen).toBe(REFUSED);
		expect(Object.isExtensible(api.top)).toBe(true);
	});

	// A reference to the unloaded folder itself held from before the run: the nested close through it reaches the
	// instance's stand-in below the folder, which queues it; the load refuses it and reports it, and the node stays open.
	it("a closing of a nested folder through a reference kept from before the run is queued, and the load refuses it", async () => {
		await load();
		const held = api.top;
		const seen = await api.slothlet.context.run({}, () => answer(() => Object.freeze(held.mid)));
		expect(seen).toBe("ok");
		// The load is the event the queued close is judged on: loading the chain through the callable leaf applies it, and
		// whoever awaits through the load gets the refusal, as the lazy-queued suite pins.
		await expect(api.top.mid.deep).rejects.toMatchObject({
			code: "LAZY_WRITE_REFUSED",
			cause: expect.objectContaining({ code: REFUSED })
		});
		expect(api.slothlet.warnings.get().some((warning) => warning.code === "WARNING_LAZY_WRITE_REFUSED")).toBe(true);
		const node = api.top.mid;
		expect([Object.isExtensible(node), Object.isSealed(node), Object.isFrozen(node)]).toEqual([true, false, false]);
		node.mine = 1;
		expect(delete node.mine).toBe(true);
	});

	it.each([
		["a folder", (view) => view.top],
		["a nested folder", (view) => view.top.mid]
	])("a non-configurable definition on the unloaded view of %s is refused, and the member is not fixed", async (_name, at) => {
		await load();
		const seen = await api.slothlet.context.scope({
			context: {},
			isolation: "full",
			self: true,
			fn: (view) => [answer(() => Object.defineProperty(at(view), "q", { value: 1, configurable: false })), "q" in at(view)]
		});
		expect(seen).toEqual([REFUSED, false]);
		expect("q" in api.top).toBe(false);
	});

	// Data below an unloaded file is not structure to a run either way: the close is not the run's to refuse, whatever
	// the file turns out to hold. What the full view reads below the unloaded file is the run's own copy of it, so the
	// close closes the run's copy — as closing any run's copy of the api does — and the instance is untouched: its
	// obj2 stays as the file defines it, and the load has nothing of the run's to take.
	it.each([
		["freeze", (node) => Object.isFrozen(node)],
		["seal", (node) => Object.isSealed(node)],
		["preventExtensions", (node) => !Object.isExtensible(node)]
	])("Object.%s on data below an unloaded file in a full run closes the run's copy, and the instance is untouched", async (way, closed) => {
		await load();
		const seen = await api.slothlet.context.scope({
			context: {},
			isolation: "full",
			self: true,
			fn: (view) => {
				const answered = answer(() => Object[way](view.data.obj2));
				return [answered, closed(view.data.obj2)];
			}
		});
		expect(seen).toEqual(["ok", true]);
		await api.data;
		expect(closed(api.data.obj2)).toBe(false);
	});

	it("a non-configurable definition on data below an unloaded file in a full run is held by the run's copy, and the instance is untouched", async () => {
		await load();
		const seen = await api.slothlet.context.scope({
			context: {},
			isolation: "full",
			self: true,
			fn: (view) => [answer(() => Object.defineProperty(view.data.obj2, "q", { value: 1, configurable: false })), view.data.obj2.q]
		});
		expect(seen).toEqual(["ok", 1]);
		await api.data;
		expect("q" in api.data.obj2).toBe(false);
	});

	// A file node below an unloaded folder is api structure to the run as a folder is, whatever it exports: the run's
	// view of it has not loaded, so what it turns out to be is not known, and a close or a fixed definition on it is
	// refused as one on the folder is. This is the await-first rule the lazy answers follow: an answer about an unloaded
	// node may differ until the node is awaited, and the documented way is to await first — so a never-loaded file node
	// counts as structure until its first load records what it is.
	it.each([
		["a close", (view) => answer(() => Object.preventExtensions(view.top.mid.conf))],
		["a fixed definition", (view) => answer(() => Object.defineProperty(view.top.mid.conf, "q", { value: 1, configurable: false }))]
	])("%s on a named-export file below an unloaded folder in a full run is refused", async (_name, at) => {
		await load();
		const seen = await api.slothlet.context.scope({
			context: {},
			isolation: "full",
			self: true,
			fn: (view) => at(view)
		});
		expect(seen).toBe(REFUSED);
	});

	it("a fixed definition on a named-export file below an unloaded folder fixes nothing on the instance", async () => {
		await load();
		await api.slothlet.context.scope({
			context: {},
			isolation: "full",
			self: true,
			fn: (view) => answer(() => Object.defineProperty(view.top.mid.conf, "q", { value: 1, configurable: false }))
		});
		await api.top.mid.conf;
		expect("q" in api.top.mid.conf).toBe(false);
	});

	it("a module's closing of a named-export file below an unloaded folder through self inside a run is refused", async () => {
		await load();
		await api.closer;
		const seen = await api.slothlet.context.run({}, () => api.closer.close("top.mid.conf", "preventExtensions"));
		expect(seen).toBe(REFUSED);
	});

	// A file an `api.add()` mounts below its own folder is the same: the scan the add gives the tree names it, so the
	// run refuses the close before its first load records what the file is.
	it("a file an api.add() mounts below an unloaded folder of its own is refused in a full run", async () => {
		await load();
		await api.slothlet.api.add(["plug"], PLUG);
		const seen = await api.slothlet.context.scope({
			context: {},
			isolation: "full",
			self: true,
			fn: (view) => answer(() => Object.preventExtensions(view.plug.sub.inner))
		});
		expect(seen).toBe(REFUSED);
	});

	// A node that has loaded answers as what its load found: the run's copy of it closes as that, and a reload putting
	// it back to unloaded does not take that away — the load recorded what the node turned out to be (a self-named
	// function leaf, which closes as a function does), and a member of a file's exports is data, never the tree's own
	// to refuse. The loads come first: the await-first rule.
	it("a function leaf and a data object below a reloaded folder close on the run's copy", async () => {
		await load();
		await api.top.mid.deep;
		await api.top.mid.conf.settings;
		await api.slothlet.api.reload("top");
		const seen = await api.slothlet.context.scope({
			context: {},
			isolation: "full",
			self: true,
			fn: (view) => [
				answer(() => Object.preventExtensions(view.top.mid.deep)),
				answer(() => Object.preventExtensions(view.top.mid.conf.settings))
			]
		});
		expect(seen).toEqual(["ok", "ok"]);
	});

	// The await-first rule, refused side: a file node nothing has loaded is treated as structure until its first load
	// records what it is, so the run refuses the close as it refuses a folder's.
	it("a never-loaded function-leaf file below an unloaded folder is treated as structure in a full run", async () => {
		await load();
		const seen = await api.slothlet.context.scope({
			context: {},
			isolation: "full",
			self: true,
			fn: (view) => answer(() => Object.preventExtensions(view.top.mid.deep))
		});
		expect(seen).toBe(REFUSED);
	});
});

describe.each(RUNTIMES)("closing a loaded node through a run ($runtime, eager)", (runtime) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	// The await-first rule has nothing to wait for in eager: the load is done at boot, so every node answers as what it
	// is. The function leaf the lazy run refuses while it has not loaded closes on the run's copy here, as does the
	// data object under its file.
	it("a function leaf and a data object under a file close on the run's copy", async () => {
		api = await slothlet({ base: FIXTURE, mode: "eager", runtime, silent: true });
		const seen = await api.slothlet.context.scope({
			context: {},
			isolation: "full",
			self: true,
			fn: (view) => [answer(() => Object.preventExtensions(view.top.mid.deep)), answer(() => Object.preventExtensions(view.data.obj2))]
		});
		expect(seen).toEqual(["ok", "ok"]);
	});
});
