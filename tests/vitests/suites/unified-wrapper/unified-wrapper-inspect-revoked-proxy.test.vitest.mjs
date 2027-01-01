/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/unified-wrapper-inspect-revoked-proxy.test.vitest.mjs
 *	@Date: 2026-12-21T00:00:00-08:00 (1797840000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T13:24:35-08:00 (1797974675)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `util.inspect` of a value holding a revoked Proxy prints what plain JavaScript prints; every other ask of it throws the engine's revocation TypeError.
 *
 * @description
 * A Proxy held as a member of the api and revoked after it was held answers nothing: every ask of it throws, and
 * `util.inspect` of the value holding it threw with it (#2001). The print is decided at display time by the one ask
 * of the value a live Proxy's traps can neither answer nor refuse, so `util.inspect` of a value holding it prints
 * the member `<Revoked Proxy>`, as the plain twin's does — by the host, by a module, inside `context.run`, through
 * the `run.self` view and through a partial scope, at depth 0, 1 and 3, at null depth, with showHidden, and for the
 * member asked for directly. Every other ask of the revoked member throws the engine's revocation TypeError: for
 * `in`, the keys, the own keys, a spread, the descriptor, the prototype and `instanceof` it is the very error the
 * plain twin's same ask throws, and for a read, the string tag and `JSON.stringify` the api's own walk makes a
 * different ask of the value first, so the row expects the engine's form. `Array.isArray` and `Object.isExtensible`
 * of a member are answered by the node's own shell where plain JavaScript throws (#2177), and the rows that stay
 * red under permissions on are `it.fails` until the print half of #2001 is fixed; the asks of a node's own value
 * throw the twin's error throughout. Every mode, the async and live runtime,
 * permissions on and off, and inside `context.run` and not. A live Proxy's row counts the trap calls its inspect
 * makes, so a display that answers stays the one ask of the value plain JavaScript's `util.inspect` never makes
 * and the api's adds none of its own beyond the hook ask it made before.
 * @module tests/vitests/suites/unified-wrapper/unified-wrapper-inspect-revoked-proxy
 */

import util from "node:util";
import { resolve } from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const MODULE_FIXTURE = resolve("api_tests/api_test_revoked_proxy_module");

const DEPTHS = [
	["depth 0", { depth: 0 }],
	["depth 1", { depth: 1 }],
	["depth 3", { depth: 3 }],
	["null depth", { depth: null }],
	["showHidden", { depth: null, showHidden: true }]
];

// The depths the print answers from the stand-in's own settled member state (#1523): the walk's marker ask is
// answered locally, so the top-level print runs no ask of the value. The deeper prints still walk the value
// through the read gate's probes, which the print half of #2001 has not answered yet.
const DEPTHS_ANSWERED = [DEPTHS[0]];
const DEPTHS_PINNED = DEPTHS.slice(1);

// The permission settings the rows run under: off, on with the definer read precisely, on with it read the
// fast way, and disabled outright. With the system off or disabled no read is gated; with it on the read
// gate's walk classifies the members it lists.
const PERMISSION_SETTINGS = [
	["off", {}],
	["on", { permissions: { policy: "allow", caller: { attribution: "precise" } } }],
	["fast", { permissions: { policy: "allow", caller: { attribution: "fast" } } }],
	["disabled", { permissions: { mode: "disabled" } }]
];

const configs = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => PERMISSION_SETTINGS.map(([permissions, extra]) => ({ mode, runtime, permissions, extra })))
);

/**
 * The asks of a revoked member that are no print whose error the api's ask answers exactly as the twin's: the
 * ask the engine makes of the api's value first is the one plain JavaScript makes, so the row expects the
 * twin's error.
 * @type {Array<[string, function(object): *]>}
 */
const ASKS_TWIN = [
	["`in`", (t) => "v" in t],
	["Object.keys", (t) => Object.keys(t)],
	["Reflect.ownKeys", (t) => Reflect.ownKeys(t)],
	["a spread", (t) => ({ ...t })],
	["the descriptor", (t) => Object.getOwnPropertyDescriptor(t, "v")],
	["Object.getPrototypeOf", (t) => Object.getPrototypeOf(t) === Object.prototype],
	["instanceof", (t) => t instanceof Object]
];

/**
 * The asks of a revoked member that are no print whose ask the api's own walk makes a different one of first
 * (a prototype probe before a read, the extensibility ask before the keys): the error is still the engine's
 * own revocation TypeError, and the row expects that form.
 * @type {Array<[string, function(object): *]>}
 */
const ASKS_REVOKED = [
	["a read", (t) => t.v],
	["the string tag", (t) => Object.prototype.toString.call(t)],
	["JSON.stringify", (t) => JSON.stringify(t)]
];

/**
 * The asks of a revoked member that are asks of the node holding the value: plain JavaScript's ask of the
 * revoked Proxy throws the engine's revocation TypeError, and the node's own shell answers them instead.
 * @type {Array<[string, function(object): *]>}
 */
const ASKS_NODE = [
	["Array.isArray", (t) => Array.isArray(t)],
	["Object.isExtensible", (t) => Object.isExtensible(t)]
];

/**
 * The asks of a twin-error row that stay open on the permission settings that gate the read (#2001).
 * @type {Set<string>}
 */
const OPEN_TWIN_ASKS = new Set(["Object.keys", "Reflect.ownKeys", "a spread"]);

/** Every ask of a revoked member that is no print, the twin's rows and the engine's rows together. */
const ASKS = [...ASKS_TWIN, ...ASKS_REVOKED];

/**
 * A revoked Proxy and the plain object holding it, as the twin of an api value holds one.
 * @returns {{plain: object, revoked: object}} The holding object and the revoked Proxy.
 */
function plainTwin() {
	const { proxy, revoke } = Proxy.revocable({ v: 1 }, {});
	const plain = { b: { p: proxy, q: 1 } };
	revoke();
	return { plain, revoked: proxy };
}

/**
 * What an ask of a value answers when it throws, as `Name: message`, or null when it answers. Two asks whose
 * answers are equal threw the same error: the engine's own TypeError on a revoked Proxy, whoever asked.
 * @param {function(object): *} ask - The ask.
 * @param {*} value - The value asked.
 * @returns {string|null} The thrown error's `Name: message`, or null.
 */
function askOf(ask, value) {
	try {
		ask(value);
	} catch (error) {
		return `${error.name}: ${error.message}`;
	}
	return null;
}

/**
 * The error the engine throws for every ask of a Proxy revoked after it was held, as `Name: message`: a
 * `TypeError` naming the ask it refused. Every ask of a revoked member throws one, whoever asked and whatever
 * ask the api's own walk made first.
 * @type {RegExp}
 */
const REVOKED_ERROR = /^TypeError: Cannot perform '[^']+' on a proxy that has been revoked$/;

/**
 * A counting handler for a live Proxy: every trap invocation is recorded.
 * @param {Array<string>} hits - The list the invocations are recorded to.
 * @returns {object} The handler.
 */
function countingHandler(hits) {
	return {
		get(target, key, receiver) {
			hits.push(`get:${String(key)}`);
			return Reflect.get(target, key, receiver);
		},
		has(target, key) {
			hits.push(`has:${String(key)}`);
			return Reflect.has(target, key);
		},
		ownKeys(target) {
			hits.push("ownKeys");
			return Reflect.ownKeys(target);
		},
		getOwnPropertyDescriptor(target, key) {
			hits.push(`gopd:${String(key)}`);
			return Reflect.getOwnPropertyDescriptor(target, key);
		},
		getPrototypeOf(target) {
			hits.push("getPrototypeOf");
			return Reflect.getPrototypeOf(target);
		},
		set(target, key, value, receiver) {
			hits.push(`set:${String(key)}`);
			return Reflect.set(target, key, value, receiver);
		},
		isExtensible(target) {
			hits.push("isExtensible");
			return Reflect.isExtensible(target);
		},
		defineProperty(target, key, descriptor) {
			hits.push(`defineProperty:${String(key)}`);
			return Reflect.defineProperty(target, key, descriptor);
		},
		deleteProperty(target, key) {
			hits.push(`delete:${String(key)}`);
			return Reflect.deleteProperty(target, key);
		}
	};
}

describe.each(configs)(
	"util.inspect of a value holding a revoked Proxy > $mode / $runtime / permissions $permissions",
	({ mode, runtime, permissions, extra }) => {
		let api;

		// With permissions on, the read gate's walk makes asks of the value before the deeper prints and the run
		// and scope views are answered, so those rows stay red there until the print half of #2001 is fixed;
		// `it.fails` flips them to a failure then. The asks #1523 answers from the stand-in's own settled member
		// state — the top-level print's marker ask, and the module's read and descriptor asks — run as plain rows.
		const open = permissions === "on" || permissions === "fast";
		const itOpen = open ? it.fails : it;

		afterEach(async () => {
			await api?.shutdown?.();
			api = null;
		});

		/**
		 * Builds the instance and holds a revoked Proxy at `v.b.p`, revoked after it was held.
		 * @returns {Promise<object>} The api.
		 */
		async function build() {
			api = await slothlet({
				base: MODULE_FIXTURE,
				mode,
				runtime,
				silent: true,
				...extra
			});
			const { proxy, revoke } = Proxy.revocable({ v: 1 }, {});
			api.v = { b: { p: proxy, q: 1 } };
			revoke();
			return api;
		}

		it.each(DEPTHS_ANSWERED)("shows the twin's rendering, %s", async (_label, options) => {
			await build();
			const { plain } = plainTwin();
			expect(util.inspect(api.v, options)).toBe(util.inspect(plain, options));
		});

		itOpen.each(DEPTHS_PINNED)("shows the twin's rendering, %s", async (_label, options) => {
			await build();
			const { plain } = plainTwin();
			expect(util.inspect(api.v, options)).toBe(util.inspect(plain, options));
		});

		itOpen("shows the twin's rendering for the member asked for directly", async () => {
			await build();
			const { revoked } = plainTwin();
			expect(util.inspect(api.v.b.p, { depth: null })).toBe(util.inspect(revoked, { depth: null }));
			expect(util.inspect(api.v.b.p, { depth: 1 })).toBe(util.inspect(revoked, { depth: 1 }));
		});

		itOpen("shows the twin's rendering inside context.run", async () => {
			await build();
			const { plain } = plainTwin();
			await api.slothlet.context.run({ user: "u1" }, async () => {
				expect(util.inspect(api.v, { depth: null })).toBe(util.inspect(plain, { depth: null }));
				expect(util.inspect(api.v, { depth: 0 })).toBe(util.inspect(plain, { depth: 0 }));
			});
		});

		itOpen("shows the twin's rendering through the run.self view", async () => {
			await build();
			const { plain } = plainTwin();
			await api.slothlet.context.run.self({}, (view) => {
				expect(util.inspect(view.v, { depth: null })).toBe(util.inspect(plain, { depth: null }));
				expect(util.inspect(view.v, { depth: 0 })).toBe(util.inspect(plain, { depth: 0 }));
			});
		});

		itOpen("shows the twin's rendering through a partial scope", async () => {
			await build();
			const { plain } = plainTwin();
			await api.slothlet.context.scope({
				context: { user: "u1" },
				isolation: "partial",
				self: true,
				fn: (view) => {
					expect(util.inspect(view.v, { depth: null })).toBe(util.inspect(plain, { depth: null }));
					expect(util.inspect(view.v, { depth: 0 })).toBe(util.inspect(plain, { depth: 0 }));
				}
			});
		});

		it("asks a live Proxy's value no more than the one hook ask", { skip: permissions !== "off" && permissions !== "on" }, async () => {
			await build();
			const hits = [];
			const live = new Proxy({ v: 1 }, countingHandler(hits));
			api.w = { b: { p: live, q: 1 } };
			hits.length = 0;
			util.inspect(api.w, { depth: null });
			// The one ask of the value is the hook ask, under every config: with the permission system on, the
			// listing's classification used to ask the value's descriptor and extensibility first, as the read
			// gate's walk did; the marker ask is answered from the stand-in's own settled member state now (#1523),
			// so the walk asks the value nothing of its own.
			expect(hits).toEqual(["get:Symbol(nodejs.util.inspect.custom)"]);
			// The plain twin's `util.inspect` runs none at all: it reads the Proxy's target, not its traps.
			const plainHits = [];
			const plainLive = new Proxy({ v: 1 }, countingHandler(plainHits));
			util.inspect({ b: { p: plainLive, q: 1 } }, { depth: null });
			expect(plainHits).toEqual([]);
		});

		/**
		 * A member ask expects the twin's error.
		 * @param {string} _label - The ask's name.
		 * @param {function(object): *} ask - The ask.
		 * @returns {Promise<void>} Resolves when the ask has been compared.
		 */
		async function memberAskThrowsTwin(_label, ask) {
			await build();
			const { plain } = plainTwin();
			const revoked = plain.b.p;
			expect(askOf(ask, api.v.b.p)).toBe(askOf(ask, revoked));
		}
		it.each(ASKS_TWIN.filter(([label]) => !OPEN_TWIN_ASKS.has(label)))("a member ask throws the twin's error, %s", memberAskThrowsTwin);
		itOpen.each(ASKS_TWIN.filter(([label]) => OPEN_TWIN_ASKS.has(label)))("a member ask throws the twin's error, %s", memberAskThrowsTwin);

		it.each(ASKS_REVOKED)("a member ask throws the engine's revocation TypeError, %s", async (_label, ask) => {
			await build();
			expect(askOf(ask, api.v.b.p)).toMatch(REVOKED_ERROR);
		});

		// The node's own shell answers these asks instead of throwing the engine's revocation TypeError, as plain
		// JavaScript's ask of the revoked Proxy does (#2177), so the rows stay red until that is fixed.
		it.fails.each(ASKS_NODE)("a member ask of %s throws the twin's error", async (_label, ask) => {
			await build();
			const { revoked } = plainTwin();
			expect(askOf(ask, api.v.b.p)).toBe(askOf(ask, revoked));
		});

		it.each(ASKS)("the node's own value ask throws the twin's error, %s", async (_label, ask) => {
			await build();
			const { revoked } = plainTwin();
			api.own = revoked;
			expect(askOf(ask, api.own)).toBe(askOf(ask, revoked));
		});

		it("JSON.stringify of the holder throws the engine's revocation TypeError", async () => {
			await build();
			expect(askOf((t) => JSON.stringify(t), api.v)).toMatch(REVOKED_ERROR);
		});

		it.each(DEPTHS_ANSWERED)("a module's read shows the twin's rendering, %s", async (_label, options) => {
			await build();
			const { plain } = plainTwin();
			const shown = await api.guest.probe("v", options);
			expect(shown).toBe(util.inspect(plain, options));
		});

		itOpen.each(DEPTHS_PINNED)("a module's read shows the twin's rendering, %s", async (_label, options) => {
			await build();
			const { plain } = plainTwin();
			const shown = await api.guest.probe("v", options);
			expect(shown).toBe(util.inspect(plain, options));
		});

		itOpen("a module's read shows the twin's rendering for the member asked for directly", async () => {
			await build();
			const { revoked } = plainTwin();
			expect(await api.guest.probe("v.b.p", { depth: null })).toBe(util.inspect(revoked, { depth: null }));
			expect(await api.guest.probe("v.b.p", { depth: 1 })).toBe(util.inspect(revoked, { depth: 1 }));
		});

		it("a module's read shows the twin's rendering for an array element", async () => {
			await build();
			const { revoked } = plainTwin();
			api.arr = [revoked];
			expect(await api.guest.probe("arr.0", { depth: null })).toBe(util.inspect(revoked, { depth: null }));
			expect(await api.guest.probe("arr", { depth: null })).toBe(util.inspect([revoked], { depth: null }));
		});

		it("a module's read shows the twin's rendering for a Map value", async () => {
			await build();
			const { revoked } = plainTwin();
			api.m = new Map([
				["p", revoked],
				["q", 1]
			]);
			expect(await api.guest.map("m", "p", { depth: null })).toBe(util.inspect(revoked, { depth: null }));
		});

		it("a module's read shows the twin's rendering for the node's own value", async () => {
			await build();
			const { revoked } = plainTwin();
			api.own = revoked;
			expect(await api.guest.probe("own", { depth: null })).toBe(util.inspect(revoked, { depth: null }));
		});

		itOpen("a module's read shows the twin's rendering for a member nested three deep", async () => {
			await build();
			const { proxy, revoke } = Proxy.revocable({ v: 1 }, {});
			api.n = { b: { c: { p: proxy } } };
			revoke();
			expect(await api.guest.probe("n.b.c.p", { depth: null })).toBe(util.inspect(proxy, { depth: null }));
		});

		it("a module's read ask throws the engine's revocation TypeError", async () => {
			await build();
			expect(await api.guest.throws("v.b.p", "v")).toMatch(REVOKED_ERROR);
		});

		it("a module's own-value read ask throws the engine's revocation TypeError", async () => {
			await build();
			const { revoked } = plainTwin();
			api.own = revoked;
			expect(await api.guest.throws("own", "v")).toMatch(REVOKED_ERROR);
		});

		it("a module's descriptor ask shows the twin's descriptor", async () => {
			await build();
			const { plain } = plainTwin();
			expect(await api.guest.descriptor("v.b", "p")).toBe(Object.keys(Object.getOwnPropertyDescriptor(plain.b, "p")).join(","));
		});

		itOpen("a module's read shows the twin's rendering inside context.run", async () => {
			await build();
			const { plain, revoked } = plainTwin();
			await api.slothlet.context.run({ user: "u1" }, async () => {
				expect(await api.guest.probe("v", { depth: null })).toBe(util.inspect(plain, { depth: null }));
				expect(await api.guest.probe("v", { depth: 0 })).toBe(util.inspect(plain, { depth: 0 }));
			});
			api.own = revoked;
			await api.slothlet.context.run({ user: "u1" }, async () => {
				expect(await api.guest.probe("own", { depth: null })).toBe(util.inspect(revoked, { depth: null }));
			});
		});

		it("a member a live value replaced shows the twin's rendering", async () => {
			await build();
			api.v.b.p = { v: 1 };
			expect(await api.guest.probe("v.b.p", { depth: null })).toBe(util.inspect({ v: 1 }, { depth: null }));
			expect(util.inspect(api.v, { depth: null })).toBe(util.inspect(plainTwinReplaced(), { depth: null }));
		});

		it("a node's own value a live value replaced shows the twin's rendering", async () => {
			await build();
			const { revoked } = plainTwin();
			api.own = revoked;
			api.own = { v: 1 };
			expect(await api.guest.probe("own", { depth: null })).toBe(util.inspect({ v: 1 }, { depth: null }));
		});

		it("a live Proxy whose own traps throw is not shown as revoked", async () => {
			await build();
			// The value is held as the node's own: a holder assignment adopts its members, and an ask of a member
			// value whose own traps throw is no reader's to make there (#2011's family, not this print's).
			api.t = new Proxy({ v: 1 }, throwingTraps());
			// The traps' throws are the value's own, and the print decides revocation by the one ask of the value a
			// live Proxy's traps can neither answer nor refuse (#2001): the value answers, so it is not shown as the
			// revoked one it is not, whatever its traps threw for the asks of the render.
			const shown = util.inspect(api.t, { depth: null });
			expect(shown).not.toContain("<Revoked Proxy>");
		});
	}
);

/**
 * A live Proxy whose `get` and `isExtensible` traps both throw: nothing answers through it, as a revoked
 * Proxy answers nothing, but its throws are its own.
 * @returns {object} The handler.
 */
function throwingTraps() {
	return {
		get() {
			throw new TypeError("trap-boom");
		},
		isExtensible() {
			throw new TypeError("ext-boom");
		}
	};
}

/**
 * The twin of `v` once its revoked member was replaced by a live value.
 * @returns {object} The holding object.
 */
function plainTwinReplaced() {
	return { b: { p: { v: 1 }, q: 1 } };
}

describe.each([
	["eager", "off"],
	["eager", "on"],
	["lazy", "off"],
	["lazy", "on"]
])("reload of the module holding the revoked Proxy > $mode / permissions $permissions", ([mode, permissions]) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	it("a member the reload's fresh load holds shows live again", async () => {
		api = await slothlet({
			base: TEST_DIRS.API_TEST,
			mode,
			runtime: "async",
			silent: true,
			...(permissions === "on" ? { permissions: { policy: "allow", caller: { attribution: "precise" } } } : {})
		});
		await api.slothlet.api.add("fx", resolve(MODULE_FIXTURE, "fx"));
		await api.fx.holder.revoke();
		expect(util.inspect(api.fx.holder, { depth: null })).toContain("<Revoked Proxy>");
		await api.slothlet.api.reload("fx");
		expect(api.fx.holder.p.v).toBe(1);
		expect(util.inspect(api.fx.holder, { depth: null })).not.toContain("<Revoked Proxy>");
	});
});
