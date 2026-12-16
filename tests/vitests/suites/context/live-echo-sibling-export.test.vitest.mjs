/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/live-echo-sibling-export.test.vitest.mjs
 *	@Date: 2026-12-16T04:11:17-08:00 (1797423077)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-16T04:23:52-08:00 (1797423832)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A default export's getter echo answers its own node, never a sibling export's (#1579).
 *
 * @description
 * One module exports the same class instance as a default export and a named one (`export default box; export const
 * twin = box;`). The named export is composed onto the default's node as a layer, so reading the default node's
 * `me` getter — which returns `this` — takes the layer's delegated read, which handed the instance back raw: the
 * same object the sibling export's read hands, so `d.me === t` where the echo should answer `d`. The delegated read
 * now gives the same answer the cycle check gives a read at a node without a layer: the node the read was made on.
 *
 * With the permission system on, a read's result is handed out attributed before the runtime's wrap decision, so
 * `d.me` is the attribution stand-in rather than the node; that a node's own instance comes back unwrapped is the
 * handed-out rework (#1448), and the echo must answer no sibling's object in any case. On the async runtime the
 * getter's echo is the #1448 rework's own, covered by the instance-echo-identity suite; the rows here hold the
 * sibling's object out of the answer, which holds on both runtimes. Eager and lazy mode.
 * @module tests/vitests/suites/context/live-echo-sibling-export
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_live_echo_sibling/mod");
const MATRIX = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["live", "async"])
		for (const permissions of [null, { policy: "allow" }]) MATRIX.push({ mode, runtime, permissions });

/**
 * Boot the fixture with the default and the named export of one instance, under the row's settings.
 * @param {object} settings - Mode, runtime and permissions.
 * @returns {Promise<object>} The api.
 */
async function boot({ mode, runtime, permissions }) {
	const api = await slothlet({
		base: FIXTURE,
		mode,
		runtime,
		silent: true,
		...(permissions ? { permissions } : {})
	});
	await api.box;
	return api;
}

describe.each(MATRIX)(
	"a default export's getter echo answers its own node, not a sibling export's > $mode / $runtime / permissions $permissions",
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
			if (settings.runtime === "live" && !settings.permissions) {
				// The bug (#1579): the echo handed the raw instance the sibling export's read hands, `d.me === t`.
				expect(d.me).toBe(d);
				// The getter runs again on every read, and each read answers the node.
				expect(d.me).toBe(d);
			}
			// Whichever form the echo takes, it is never the sibling export's object: the named export hands the instance
			// as the instance, and the echo is the node's, not that export's.
			expect(d.me).not.toBe(t);
			// The sibling export's own read answers itself, before and after the default's echo was read.
			expect(t.me).toBe(t);
		});

		it("an echo read after the sibling export's still answers the default export's node", async () => {
			api = await boot(settings);
			const d = await api.box;
			const t = await api.box.twin;
			// The sibling's read happened first: a later read on the default export still answers the default's node.
			expect(t.me).toBe(t);
			if (settings.runtime === "live" && !settings.permissions) expect(d.me).toBe(d);
			expect(d.me).not.toBe(t);
		});
	}
);
