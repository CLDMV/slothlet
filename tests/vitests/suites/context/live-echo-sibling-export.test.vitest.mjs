/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/live-echo-sibling-export.test.vitest.mjs
 *	@Date: 2026-12-16T04:11:17-08:00 (1797423077)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T14:35:18-08:00 (1797719718)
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
 * A method of the instance that returns `this` is a call, not a read: with the permission system on its result is
 * attributed and answers the node, as it does for a node with no layer (#1448); with the system off the result is
 * handed back as the call's, not the node (#597, #625), which the contrast rows pin. The same holds beside a sibling
 * that is no instance (a number, a function) or another instance, inside a context run, and for a plain object
 * default, which answers its node either way, as plain JavaScript does. A rule denying a member refuses it directly
 * and through the echo, and the echo is still the node. Eager and lazy mode, async and live runtime.
 * @module tests/vitests/suites/context/live-echo-sibling-export
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_live_echo_sibling/mod");
const VARIANTS = resolve("api_tests/api_test_live_echo_sibling/variants");
const GUEST = resolve("api_tests/api_test_live_echo_sibling/guest");
const DENIED = "PERMISSION_DENIED";
const DENY_STORE = [{ caller: "guest.**", target: "box.store", effect: "deny" }];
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

/** Boot the folder of a class instance default beside each other kind of named export, and a plain object default. */
const bootVariants = (settings) => boot(settings, VARIANTS, ["count", "other", "helper", "plain"]);

/**
 * What a method of the instance that returns `this` answers when called on `node`: the node with the permission
 * system on; the call's own result, not the node, with it off (#597, #625).
 * @param {object} settings - The row's settings.
 * @param {object} node - The node the method is called on.
 * @param {*} result - What the call returned.
 * @returns {void}
 */
function expectMethodEcho(settings, node, result) {
	if (settings.permissions) expect(result).toBe(node);
	else expect(result).not.toBe(node);
}

describe.each(MATRIX)(
	"a default export's echo answers its own node, not a sibling export's > $mode / $runtime / permissions $permissions",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		it("a getter read on the default export answers the default export's node", async () => {
			api = await boot(settings);
			const d = await api.box;
			const t = await api.box.twin;
			// The bug (#1579): the echo handed the raw instance the sibling export's read hands, `d.me === t`.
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
			const d = await api.box;
			expectMethodEcho(settings, d, d.self());
			// The method still runs on the instance itself: its private field is reachable.
			expect(d.secret()).toBe(42);
		});

		it("a sibling export that is no instance leaves the echo the default export's node", async () => {
			api = await bootVariants(settings);
			const d = await api.count;
			expect(d.n).toBe(5);
			expect(d.me).toBe(d);
			expectMethodEcho(settings, d, d.self());
		});

		it("a sibling export that is another instance answers its own node, and the default export its own", async () => {
			api = await bootVariants(settings);
			const d = await api.other;
			const alt = await api.other.alt;
			expect(d.me).toBe(d);
			expect(alt.me).toBe(alt);
			expect(d.me).not.toBe(alt);
			expectMethodEcho(settings, d, d.self());
		});

		it("a function sibling export leaves the echo the default export's node", async () => {
			api = await bootVariants(settings);
			const d = await api.helper;
			expect(d.seven()).toBe(7);
			expect(d.me).toBe(d);
			expectMethodEcho(settings, d, d.self());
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
			const seen = await api.slothlet.context.run({ user: "a" }, async () => {
				const d = await api.box;
				return { d, me: d.me, self: d.self() };
			});
			expect(seen.me).toBe(seen.d);
			expectMethodEcho(settings, seen.d, seen.self);
		});

		it("reads inside a context run answer the default export's node beside a sibling that is no instance", async () => {
			api = await bootVariants(settings);
			const seen = await api.slothlet.context.run({ user: "a" }, async () => {
				const d = await api.count;
				return { d, me: d.me, self: d.self() };
			});
			expect(seen.me).toBe(seen.d);
			expectMethodEcho(settings, seen.d, seen.self);
		});
	}
);

describe.each(MATRIX.filter(({ permissions }) => permissions !== null))(
	"a rule denying a member refuses it through the echo, which is still the node > $mode / $runtime",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		it("a module the rule names is refused the member directly and through the echo", async () => {
			api = await boot({ ...settings, permissions: { policy: "allow", rules: DENY_STORE } });
			await api.slothlet.api.add("guest", GUEST);
			const d = await api.box;
			expect(d.me).toBe(d);
			// The host's own reads are not gated.
			expect(d.store).toBe(1);
			expect(d.me.store).toBe(1);
			// The module the rule names is refused `store` both ways, and the echo it reads through is still the node.
			expect(await api.guest.probe()).toEqual({ me: true, store: DENIED, throughThis: DENIED });
		});
	}
);
