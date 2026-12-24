/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/live-echo-sibling-export.test.vitest.mjs
 *	@Date: 2026-12-16T04:11:17-08:00 (1797423077)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T16:17:55-08:00 (1797725875)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A default export's echo answers its own node, never a sibling export's (#1579).
 *
 * @description
 * One module exports the same class instance as a default export and a named one (`export default box; export const
 * twin = box;`). The named export is composed onto the default's node as a layer, so reading the default node's
 * `me` getter — which returns `this` — takes the layer's delegated read, which handed the instance back raw: the
 * same object the sibling export's read hands, so `d.me === t` where the echo should answer `d`. The delegated read
 * now gives the same answer the cycle check gives a read at a node without a layer: the node the read was made on, in
 * every setting, as `box.me === box` answers in plain JavaScript.
 *
 * Under a layer everything answers as the same instance does as the default alone in its file, so each row reads a
 * no-layer twin beside it. A method of the instance that returns `this` is a call, not a read: with the permission
 * system on its result is attributed and answers the node, as it does for a node with no layer (#1448); with the
 * system off the host gets the call's own result, not the node (#597, #625), and gets the same kind of result from
 * the twin, which the contrast rows pin. The same holds beside a sibling that is no instance (a number, a function) or
 * another instance, and inside a context run, where the method answers as the twin's does in its run. A plain object
 * default answers its node either way, as plain JavaScript does. Read by a module's code, the node answers from a
 * method returning `this` as the module reads it, also for a method inherited from a class a package ships and a
 * function the instance holds of its own, under a layer as without one. A rule denying a member refuses it directly
 * and through the echo, and the echo is still the node. A method steered onto another receiver (`.call()`, `.bind()`,
 * a bare call of a method taken off the node, a method handed to another module) runs on that receiver under a layer
 * as without one. The methods an emitter default inherits from Node's own class (`on`, `listenerCount`, `listeners`,
 * `emit`) are members of the node under a layer as without one: a rule naming one refuses it, and `on` hands back the
 * node. Eager and lazy mode, async and live runtime.
 * @module tests/vitests/suites/context/live-echo-sibling-export
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { Box } from "../../../../api_tests/api_test_live_echo_sibling/lib/instance.mjs";
import { TwinBox } from "../../../../api_tests/api_test_live_echo_sibling/lib/twin.mjs";

const FIXTURE = resolve("api_tests/api_test_live_echo_sibling/mod");
const VARIANTS = resolve("api_tests/api_test_live_echo_sibling/variants");
const GUEST = resolve("api_tests/api_test_live_echo_sibling/guest");
const TWINS = resolve("api_tests/api_test_live_echo_sibling/twins");
const DENIED = "PERMISSION_DENIED";
const DENY_STORE = [
	{ caller: "guest.**", target: "box.store", effect: "deny" },
	{ caller: "guest.**", target: "alone.store", effect: "deny" }
];
const MATRIX = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["live", "async"])
		for (const permissions of [null, { policy: "allow" }]) MATRIX.push({ mode, runtime, permissions });

/**
 * Boot a fixture folder under the row's settings, with every module named loaded.
 * @param {object} settings - Mode, runtime and permissions.
 * @param {string} [base] - The folder: the one-file box module by default.
 * @param {string[]} [names] - The modules to load.
 * @returns {Promise<object>} The api.
 */
async function boot({ mode, runtime, permissions }, base = FIXTURE, names = ["box"]) {
	const api = await slothlet({
		base,
		mode,
		runtime,
		silent: true,
		...(permissions ? { permissions } : {})
	});
	for (const name of names) await api[name];
	return api;
}

/**
 * Boot the folder of a class instance default beside each other kind of named export, a plain object default, and
 * the class instance default alone in its file.
 */
const bootVariants = (settings) => boot(settings, VARIANTS, ["count", "other", "helper", "plain", "alone"]);

/** Boot the no-layer twin of the one-file box module on its own: the class instance default alone in its file. */
const bootAlone = (settings) => boot(settings, VARIANTS, ["alone"]);

/**
 * What a method of the instance that returns `this` answers when called on `node`, beside what the same method
 * answers called on the no-layer twin: the two answer alike — the node, or a result that is not the node, of the same
 * kind, reaching the instance's private field. Outside a context run that is the node with the permission system on,
 * and with it off the call's own result, not the node (#597, #625).
 * @param {object} settings - The row's settings.
 * @param {object} node - The node the method is called on.
 * @param {*} result - What the call returned.
 * @param {object} twin - The no-layer twin node.
 * @param {*} twinResult - What the same method returned called on the twin.
 * @param {{run?: boolean}} [options] - `run`: the calls were made inside a context run.
 * @returns {void}
 */
function expectMethodEcho(settings, node, result, twin, twinResult, { run = false } = {}) {
	expect(result === node).toBe(twinResult === twin);
	expect(result instanceof Box).toBe(twinResult instanceof Box);
	expect(result.secret()).toBe(42);
	expect(twinResult.secret()).toBe(42);
	if (!run) expect(result === node).toBe(Boolean(settings.permissions));
}

describe.each(MATRIX)(
	"a default export's echo answers its own node, not a sibling export's > $mode / $runtime / permissions $permissions",
	(settings) => {
		let api;
		let twinApi;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			await twinApi?.slothlet.shutdown();
			api = undefined;
			twinApi = undefined;
		});

		it("a getter read on the default export answers the default export's node", async () => {
			api = await boot(settings);
			const d = await api.box;
			const t = await api.box.twin;
			// The bug (#1579): the echo handed the instance the sibling export's read hands, `d.me === t`.
			expect(d.me).toBe(d);
			expect(d.me).not.toBe(t);
			// The sibling export's own read answers itself.
			expect(t.me).toBe(t);
		});

		it("an echo read after the sibling export's still answers the default export's node", async () => {
			api = await boot(settings);
			const d = await api.box;
			const t = await api.box.twin;
			expect(t.me).toBe(t);
			expect(d.me).toBe(d);
		});

		it("a method that returns this answers the default export's node with the permission system on", async () => {
			api = await boot(settings);
			twinApi = await bootAlone(settings);
			const d = await api.box;
			const twin = await twinApi.alone;
			expectMethodEcho(settings, d, d.self(), twin, twin.self());
			// The method still runs on the instance itself: its private field is reachable.
			expect(d.secret()).toBe(42);
		});

		it("a sibling export that is no instance leaves the echo the default export's node", async () => {
			api = await bootVariants(settings);
			const d = await api.count;
			expect(d.n).toBe(5);
			expect(d.me).toBe(d);
			const twin = await api.alone;
			expectMethodEcho(settings, d, d.self(), twin, twin.self());
		});

		it("a sibling export that is another instance answers its own node, and the default export its own", async () => {
			api = await bootVariants(settings);
			const d = await api.other;
			const alt = await api.other.alt;
			expect(d.me).toBe(d);
			expect(alt.me).toBe(alt);
			expect(d.me).not.toBe(alt);
			const twin = await api.alone;
			expectMethodEcho(settings, d, d.self(), twin, twin.self());
		});

		it("a function sibling export leaves the echo the default export's node", async () => {
			api = await bootVariants(settings);
			const d = await api.helper;
			expect(d.seven()).toBe(7);
			expect(d.me).toBe(d);
			const twin = await api.alone;
			expectMethodEcho(settings, d, d.self(), twin, twin.self());
		});

		it("a plain object default answers its node from a getter and a method alike", async () => {
			api = await bootVariants(settings);
			const d = await api.plain;
			expect(d.n).toBe(5);
			expect(d.me).toBe(d);
			expect(d.self()).toBe(d);
		});

		it("reads inside a context run answer the default export's node", async () => {
			api = await boot(settings);
			twinApi = await bootAlone(settings);
			const seen = await api.slothlet.context.run({ user: "a" }, async () => {
				const d = await api.box;
				return { d, me: d.me, self: d.self() };
			});
			const twinSeen = await twinApi.slothlet.context.run({ user: "a" }, async () => {
				const twin = await twinApi.alone;
				return { twin, self: twin.self() };
			});
			expect(seen.me).toBe(seen.d);
			expectMethodEcho(settings, seen.d, seen.self, twinSeen.twin, twinSeen.self, { run: true });
		});

		it("reads inside a context run answer the default export's node beside a sibling that is no instance", async () => {
			api = await bootVariants(settings);
			const seen = await api.slothlet.context.run({ user: "a" }, async () => {
				const d = await api.count;
				const twin = await api.alone;
				return { d, me: d.me, self: d.self(), twin, twinSelf: twin.self() };
			});
			expect(seen.me).toBe(seen.d);
			expectMethodEcho(settings, seen.d, seen.self, seen.twin, seen.twinSelf, { run: true });
		});
	}
);

describe.each(MATRIX.filter(({ permissions }) => permissions !== null))(
	"a rule denying a member refuses it through the echo, which is still the node > $mode / $runtime",
	(settings) => {
		let api;
		let twinApi;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			await twinApi?.slothlet.shutdown();
			api = undefined;
			twinApi = undefined;
		});

		it("a module the rule names is refused the member directly and through the echo", async () => {
			api = await boot({ ...settings, permissions: { policy: "allow", rules: DENY_STORE } });
			await api.slothlet.api.add("guest", GUEST);
			twinApi = await bootAlone({ ...settings, permissions: { policy: "allow", rules: DENY_STORE } });
			await twinApi.slothlet.api.add("guest", GUEST);
			const d = await api.box;
			expect(d.me).toBe(d);
			// The host's own reads are not gated.
			expect(d.store).toBe(1);
			expect(d.me.store).toBe(1);
			// The module the rule names is refused `store` both ways, and the echo it reads through, from a getter
			// and from a method returning `this`, is still the node — under a layer as without one.
			expect(await twinApi.guest.probe("alone")).toEqual({ me: true, self: true, store: DENIED, throughThis: DENIED });
			expect(await api.guest.probe()).toEqual({ me: true, self: true, store: DENIED, throughThis: DENIED });
		});
	}
);

/**
 * What each member of a twin box that returns `this` answers to the host: whether it is the node, and what the result
 * reads. `lay` is the instance default beside a named export, `nolay` the same alone in its file.
 * @param {object} api - The api.
 * @param {string} which - `lay` or `nolay`.
 * @returns {object} The answers.
 */
function hostTwin(api, which) {
	const b = api[which].box;
	const self = b.self();
	return {
		me: b.me === b,
		self: self === b,
		selfIsBox: self instanceof TwinBox,
		selfSecret: self.secret(),
		inherited: b.inherited() === b,
		ownFn: b.ownFn() === b
	};
}

/**
 * Boot the twins folder under the row's settings, with the guest added.
 * @param {object} settings - Mode, runtime and permissions.
 * @param {object[]} [rules] - Permission rules, with the permission system on.
 * @returns {Promise<object>} The api.
 */
async function bootTwins({ mode, runtime, permissions }, rules) {
	const api = await slothlet({
		base: TWINS,
		mode,
		runtime,
		silent: true,
		...(permissions ? { permissions: { ...permissions, ...(rules ? { rules } : {}) } } : {})
	});
	for (const which of ["lay", "nolay"]) {
		await api[which];
		await api[which].box;
	}
	await api.slothlet.api.add("guest", GUEST);
	return api;
}

describe.each(MATRIX)(
	"a class instance default beside a named export answers as the same default alone in its file > $mode / $runtime / permissions $permissions",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		it("the host reads every member that returns this as it reads the no-layer twin", async () => {
			api = await bootTwins(settings);
			const lay = hostTwin(api, "lay");
			expect(lay).toEqual(hostTwin(api, "nolay"));
			expect(lay.me).toBe(true);
			// With the permission system on, a method returning the instance answers the node, without a layer too.
			if (settings.permissions) expect(lay).toMatchObject({ self: true, inherited: true, ownFn: true });
			expect(lay.selfSecret).toBe(42);
		});

		it("a module reads every member that returns this as it reads the no-layer twin", async () => {
			api = await bootTwins(settings);
			const lay = await api.guest.twin("lay");
			const nolay = await api.guest.twin("nolay");
			// A second instance a method hands is read on its own, against plain JavaScript's answer (#1751).
			expect({ ...lay, sib: null }).toEqual({ ...nolay, sib: null });
			// Inside a module the node answers from a getter, a method, a method a package's class gives and a
			// function the instance holds.
			expect(lay).toEqual({ me: true, self: true, inherited: true, ownFn: true, secret: 42, sib: 42 });
		});

		it("a second instance a method of the layered default hands reads its private field", async () => {
			api = await bootTwins(settings);
			expect(api.lay.box.sib().secret()).toBe(42);
		});
	}
);

describe.each(MATRIX.filter(({ permissions }) => permissions !== null))(
	"a rule naming the node refuses under a layer what it refuses without one > $mode / $runtime",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		for (const target of ["box", "box.store"])
			it(`a deny on ${target} answers the module under a layer as without one`, async () => {
				const rules = ["lay", "nolay"].map((which) => ({ caller: "guest.**", target: `${which}.${target}`, effect: "deny" }));
				api = await bootTwins(settings, rules);
				const lay = await api.guest.twin("lay");
				const nolay = await api.guest.twin("nolay");
				// A second instance a method hands is read on its own, against plain JavaScript's answer (#1751).
				expect({ ...lay, sib: null }).toEqual({ ...nolay, sib: null });
				// A function the instance holds of its own is a node of its own, which a rule on the holder alone does
				// not name.
				expect(lay.ownFn).toBe(true);
				expect(lay.sib).toBe(42);
			});
	}
);

const EMITTERS = resolve("api_tests/api_test_live_echo_sibling/emitters");

/**
 * Boot the emitters folder under the row's settings, with the guest added: `lay.em` is an emitter default beside a
 * named export, `nolay.em` the same alone in its file.
 * @param {object} settings - Mode, runtime and permissions.
 * @param {object[]} [rules] - Permission rules, with the permission system on.
 * @returns {Promise<object>} The api.
 */
async function bootEmitters({ mode, runtime, permissions }, rules) {
	const api = await slothlet({
		base: EMITTERS,
		mode,
		runtime,
		silent: true,
		...(permissions ? { permissions: { ...permissions, ...(rules ? { rules } : {}) } } : {})
	});
	for (const which of ["lay", "nolay"]) {
		await api[which];
		await api[which].em;
	}
	await api.slothlet.api.add("guest", GUEST);
	return api;
}

/**
 * What the methods an emitter inherits from Node's class answer to the host on an emitter node: whether `on` hands
 * back the node, `listenerCount`, whether `listeners` holds the listener, what `emit` returns and whether it ran.
 * @param {object} api - The api.
 * @param {string} which - `lay` or `nolay`.
 * @param {string} [event] - The event: `ping`, or another one the guest does not use.
 * @returns {object} The answers.
 */
function hostEmitter(api, which, event = "ping") {
	const em = api[which].em;
	let heard = 0;
	const listener = () => {
		heard += 1;
	};
	const on = em.on(event, listener) === em;
	return {
		on,
		listenerCount: em.listenerCount(event),
		listeners: em.listeners(event).includes(listener),
		emit: em.emit(event),
		heard
	};
}

describe.each(MATRIX)(
	"an emitter default beside a named export answers Node's methods as the same default alone in its file > $mode / $runtime / permissions $permissions",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		it("the host's on, listenerCount, listeners and emit answer as the no-layer twin's", async () => {
			api = await bootEmitters(settings);
			const lay = hostEmitter(api, "lay");
			expect(lay).toEqual(hostEmitter(api, "nolay"));
			// With the permission system on, `on` returning the emitter answers the node, without a layer too.
			expect(lay).toEqual({ on: Boolean(settings.permissions), listenerCount: 1, listeners: true, emit: true, heard: 1 });
		});

		it("a module's on, listenerCount, listeners and emit answer as the no-layer twin's", async () => {
			api = await bootEmitters(settings);
			const lay = await api.guest.emitter("lay");
			expect(lay).toEqual(await api.guest.emitter("nolay"));
			expect(lay).toEqual({ on: true, listenerCount: 1, listeners: true, emit: true, heard: 1 });
		});
	}
);

describe.each(MATRIX.filter(({ permissions }) => permissions !== null))(
	"a rule naming one of Node's emitter methods refuses it under a layer as without one > $mode / $runtime",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		const ROWS = [
			["em", { on: true, listenerCount: 1, listeners: true, emit: true, heard: 1 }],
			["em.**", { on: DENIED, listenerCount: DENIED, listeners: DENIED, emit: DENIED, heard: 0 }],
			["em.on", { on: DENIED, listenerCount: 0, listeners: false, emit: false, heard: 0 }],
			["em.listenerCount", { on: true, listenerCount: DENIED, listeners: true, emit: true, heard: 1 }],
			["em.listeners", { on: true, listenerCount: 1, listeners: DENIED, emit: true, heard: 1 }],
			["em.emit", { on: true, listenerCount: 1, listeners: true, emit: DENIED, heard: 0 }]
		];
		for (const [target, expected] of ROWS)
			it(`a deny on ${target} answers the module under a layer as without one`, async () => {
				const rules = ["lay", "nolay"].map((which) => ({ caller: "guest.**", target: `${which}.${target}`, effect: "deny" }));
				api = await bootEmitters(settings, rules);
				const lay = await api.guest.emitter("lay");
				expect(lay).toEqual(await api.guest.emitter("nolay"));
				expect(lay).toEqual(expected);
				// The host is not held to the rule.
				expect(hostEmitter(api, "lay", "pong")).toEqual({ on: true, listenerCount: 1, listeners: true, emit: true, heard: 1 });
			});
	}
);

/**
 * What the methods of a twin box answer to the host when they are steered onto another receiver: `.call()` and
 * `.bind()` onto a plain object, onto the other twin's node, and a bare call of a method taken off the node.
 * @param {object} api - The api.
 * @param {string} which - `lay` or `nolay`.
 * @param {string} other - The other twin.
 * @returns {object} The answers.
 */
function hostSteer(api, which, other) {
	const b = api[which].box;
	const o = {};
	// A call on the node first, so the instance stands for the node when a later call hands it back.
	b.self();
	const onOther = b.self.call(api[other].box);
	const taken = b.self;
	return {
		selfCall: b.self.call(o) === o,
		selfBind: b.self.bind(o)() === o,
		ownFnCall: b.ownFn.call(o) === o,
		ownFnBind: b.ownFn.bind(o)() === o,
		otherIsMethodNode: onOther === b,
		otherSecret: onOther.secret(),
		bare: taken() === undefined
	};
}

describe.each(MATRIX)(
	"a method steered onto another receiver runs on it under a layer as without one > $mode / $runtime / permissions $permissions",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		it("the host's .call(), .bind() and bare calls run on the receiver they are given, as the no-layer twin's do", async () => {
			api = await bootTwins(settings);
			const lay = hostSteer(api, "lay", "nolay");
			expect(lay).toEqual(hostSteer(api, "nolay", "lay"));
			expect(lay).toEqual({
				selfCall: true,
				selfBind: true,
				ownFnCall: true,
				ownFnBind: true,
				otherIsMethodNode: false,
				otherSecret: 42,
				bare: true
			});
		});

		it("a module's .call(), .bind() and bare calls run on the receiver they are given, as on the no-layer twin", async () => {
			api = await bootTwins(settings);
			const lay = await api.guest.steer("lay");
			expect(lay).toEqual(await api.guest.steer("nolay"));
			expect(lay).toEqual({ selfCall: true, selfBind: true, ownFnCall: true, ownFnBind: true, selfBare: true, ownFnBare: true });
		});

		it("a method handed to a module runs on the node the module gives it, and bare on no receiver, as the twin's does", async () => {
			api = await bootTwins(settings);
			const lay = await api.guest.handed(api.lay.box.self, "lay");
			expect(lay).toEqual(await api.guest.handed(api.nolay.box.self, "nolay"));
			// With the permission system off the host gets the call's own result, not the node (#597, #625), without a
			// layer too.
			expect(lay).toEqual({ call: Boolean(settings.permissions), bare: true });
		});
	}
);

describe.each(MATRIX.filter(({ permissions }) => permissions !== null))(
	"a method steered onto another receiver under a deny on the node runs on that receiver > $mode / $runtime",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		it("a deny on the exact path of box leaves a method taken off it running on the receiver it is given", async () => {
			const rules = ["lay", "nolay"].map((which) => ({ caller: "guest.**", target: `${which}.box`, effect: "deny" }));
			api = await bootTwins(settings, rules);
			const lay = await api.guest.steer("lay");
			expect(lay).toEqual(await api.guest.steer("nolay"));
			expect(lay).toEqual({ selfCall: true, selfBind: true, ownFnCall: true, ownFnBind: true, selfBare: true, ownFnBare: true });
			expect(await api.guest.handed(api.lay.box.self, "lay")).toEqual(await api.guest.handed(api.nolay.box.self, "nolay"));
		});
	}
);
