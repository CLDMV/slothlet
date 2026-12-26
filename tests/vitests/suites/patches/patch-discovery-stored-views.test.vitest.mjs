/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/patches/patch-discovery-stored-views.test.vitest.mjs
 *	@Date: 2026-12-09T04:16:45-08:00 (1796818605)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T12:40:27-08:00 (1796848827)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The `on*` handler discovery scan skips slothlet's own views, from any instance: a view a module
 * stored on `globalThis` stays there after the instance shuts down, and the scan the next instance runs must not
 * read through it (#1250).
 *
 * @description
 * A module leaf stores a view of the api on `globalThis`; the instance shuts down; the next `slothlet()` re-runs
 * the discovery scan, which reads `.prototype` of every function that is an own data property of the global.
 * Reading it through the ended instance's view is refused, and the load threw. The scan now skips slothlet's own
 * views of any instance, ended or live — a view of a node, of a member of the `slothlet` namespace, of `shutdown`,
 * or of an event member, from a leaf called outside or inside a `run()` — so a new instance loads as it would with
 * nothing stored. A module's own Proxy is not skipped: the scan reads it as it would on base, and an interface an
 * app keeps behind a Proxy on the global stays patched. An object view (`self.math`) and a plain function were
 * never at risk: `typeof` and the scan's own filters pass them through.
 * @module tests/vitests/suites/patches/patch-discovery-stored-views
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import util from "node:util";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_patch_stored_view");
const OWN_PROXY_FIXTURE = resolve("api_tests/api_test_patch_own_proxy/api");

const cells = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => [true, false].map((permissions) => ({ mode, runtime, permissions })))
);

/** @type {object[]} */
let open = [];

afterEach(async () => {
	for (const api of open) await api.shutdown().catch(() => {});
	open = [];
	delete globalThis.keep;
	delete globalThis.keep2;
	delete globalThis.keep3;
	delete globalThis.keepIn;
	delete globalThis.keep2In;
	delete globalThis.keep3In;
});

/**
 * Load an instance over a fixture, with the cell's config. A load that throws is still tracked, so the
 * teardown shuts down (or ignores) whatever it left.
 * @param {{mode: string, runtime: string, permissions: boolean}} cell - The cell.
 * @param {string} [base] - The fixture directory; the stored-view one by default.
 * @returns {Promise<object>} Its api.
 */
function load(cell, base = FIXTURE) {
	const config = {
		base,
		mode: cell.mode,
		runtime: cell.runtime,
		silent: true,
		...(cell.permissions ? { permissions: { policy: "allow" } } : {})
	};
	const promise = slothlet(config);
	promise.then(
		(api) => open.push(api),
		() => {}
	);
	return promise;
}

describe.each(cells)("Patch discovery > a stored view is not read > $mode / $runtime / permissions %s", (cell) => {
	it("a new instance loads with a shut-down instance's function view still on globalThis", async () => {
		const first = await load(cell);
		await first.store.functionView();
		expect(typeof globalThis.keep).toBe("function");
		await first.shutdown();

		// The next load re-runs the discovery scan: it must not read `.prototype` through the view the
		// shut-down instance handed out.
		const second = await load(cell);
		expect(await second.math.add(1, 2)).toBe(3);
		await second.shutdown();
	});

	it("loads with an object view, a plain function, or nothing stored", async () => {
		// An object view (`self.math`) is no function: the scan filtered it before anything read
		// through, and still does.
		const first = await load(cell);
		await first.store.objectView();
		await first.shutdown();
		const afterObject = await load(cell);
		await afterObject.shutdown();

		// A plain function of the host's has no view to refuse, and its `prototype` reads as it does.
		globalThis.keep = function plain() {};
		const afterPlain = await load(cell);
		await afterPlain.shutdown();

		// Nothing stored: the baseline the first row must come back to.
		const afterNothing = await load(cell);
		await afterNothing.shutdown();
	});
});

describe.each(cells)("Patch discovery > a stored framework view is not read > $mode / $runtime / permissions %s", (cell) => {
	it("a new instance loads with an ended instance's framework views still on globalThis", async () => {
		// A module reads views of the framework's own members off `self` — a member of the `slothlet`
		// namespace, `shutdown`, an event member — from outside a run and inside one; each view refuses
		// an ended instance, so the next load's scan must not read through either set (#1250).
		const first = await load(cell);
		await first.store.frameworkViews();
		await first.slothlet.context.run({}, async () => {
			await first.store.frameworkViews("In");
		});
		expect(typeof globalThis.keep).toBe("function");
		await first.shutdown();

		const second = await load(cell);
		expect(await second.math.add(1, 2)).toBe(3);
		await second.shutdown();
	});

	it("a new instance loads while a live instance's framework views are on globalThis", async () => {
		// The same views of an instance that is still running: the scan must not read through them
		// either.
		const first = await load(cell);
		await first.store.frameworkViews();
		await first.slothlet.context.run({}, async () => {
			await first.store.frameworkViews("In");
		});
		const second = await load(cell);
		expect(await second.math.add(1, 2)).toBe(3);
		await second.shutdown();
		await first.shutdown();
	});
});

describe.each(cells)("Patch discovery > an app exporting its own Proxy > $mode / $runtime / permissions %s", (cell) => {
	it("the app's Proxy exports come out as eager's do, and the scan reads a stored one as base does", async () => {
		// The app exports its own Proxy four ways: a leaf member, a member of a folder, a sole file's
		// default export, and a member value of an exported object. The api adopts them as it adopts any
		// export, and lazy hands them out as eager does — the description of each is compared, not the
		// identity, which composition owns (#1250).
		const first = await load(cell, OWN_PROXY_FIXTURE);
		const describeShape = (value) => `${typeof value}:${util.types.isProxy(value)}`;
		const described = [first.leaf.gated, first.inner.host.gated, first.sole, first.holder.node.gated].map(describeShape);
		await first.leaf.storeOwn();
		expect(typeof globalThis.keep).toBe("function");
		await first.shutdown();

		// A module's own Proxy is not slothlet's: the next instance's scan reads it, as a host without
		// slothlet would — the `prototype` read discovery makes of a function is in the module's own
		// record, which one list on the global serves across every evaluation (#1250 review).
		const second = await load(cell, OWN_PROXY_FIXTURE);
		expect(second.leaf.readsOf()).toContain("prototype");

		const eagerApi = await load({ ...cell, mode: "eager" }, OWN_PROXY_FIXTURE);
		const eagerDescribed = [eagerApi.leaf.gated, eagerApi.inner.host.gated, eagerApi.sole, eagerApi.holder.node.gated].map(describeShape);
		await eagerApi.shutdown();
		expect(described).toEqual(eagerDescribed);
	});

	it("an interface an app keeps behind a Proxy on the global stays patched", async () => {
		// `Bus` is a class the app keeps behind its own Proxy, carrying an `on*` accessor;
		// `BroadcastChannel` is the host's own interface behind one. The scan reads neither as
		// slothlet's, so both are discovered and their `on*` accessors are the patch's — a handler set
		// through them is pinned, as base's is (#1250 review). A host whose worker carries no
		// BroadcastChannel tests the app's own class alone.
		class Bus extends EventTarget {}
		const busGet = () => null;
		Object.defineProperty(Bus.prototype, "onping", { get: busGet, set: () => {}, configurable: true });
		globalThis.Bus = new Proxy(Bus, {});
		const hadChannel = typeof globalThis.BroadcastChannel === "function";
		const channel = hadChannel ? globalThis.BroadcastChannel : typeof globalThis.AbortSignal === "function" ? globalThis.AbortSignal : null;
		const messageName = channel === globalThis.AbortSignal ? "onabort" : "onmessage";
		let messageGetBefore = null;
		if (channel !== null) {
			messageGetBefore = Object.getOwnPropertyDescriptor(channel.prototype, messageName).get;
			globalThis.BroadcastChannel = new Proxy(channel, {});
		}
		try {
			const before = Object.getOwnPropertyDescriptor(Bus.prototype, "onping").get;
			const api = await load(cell, OWN_PROXY_FIXTURE);
			// The accessor each prototype carries is the patch's while the instance holds the patch; the
			// shutdown below gives the originals back.
			expect(Object.getOwnPropertyDescriptor(Bus.prototype, "onping").get).not.toBe(before);
			if (channel !== null) {
				expect(Object.getOwnPropertyDescriptor(channel.prototype, messageName).get).not.toBe(messageGetBefore);
			}
			await api.shutdown();
		} finally {
			delete globalThis.Bus;
			// Only the global the row replaced is restored: one that was not there goes away again.
			if (channel !== null) {
				if (hadChannel) globalThis.BroadcastChannel = channel;
				else delete globalThis.BroadcastChannel;
			}
			delete globalThis.keep;
		}
	});
});
