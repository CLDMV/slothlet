/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/frozen-builtin-private-open.test.vitest.mjs
 *	@Date: 2027-01-01T00:00:00-08:00 (1798790400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T06:54:19-08:00 (1798815259)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An api whose module default-exports a closed (frozen) Map or plain object holding a private member
 * (`_key`) of its own opens, and the member stays held to its module (#2688). The registration walk lists the
 * members a module's own value holds without running the node's gated listing, so a closed node's fixed member —
 * which the invariants let the node only describe with its value or refuse with a throw — is never asked of the walk.
 *
 * @description
 * The bug (#2688, seen on c3ac3c1bb): at the eager open the walk's `Object.keys` of the node ran the node's
 * descriptor trap, and for a node whose target is non-extensible the fixed private member routes to the read gate,
 * which refuses a read with no attributed caller outright (#508) — `PERMISSION_DENIED` escaped uncaught and the api
 * never opened. The same walk runs at an `api.add`, so a module added after the open crashed the composition the
 * same way. The rows pin: the open resolves on every mode and runtime, the owner reads what it held, a guest's read
 * of the member is refused, a member whose value is an object opens with none of the module's code run (the walk
 * reads the value without running its accessor), and the same shape composes through `api.add`.
 *
 * @module tests/vitests/suites/permissions/frozen-builtin-private-open
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

/** The module's files: the frozen Map and the frozen plain object exported as default, the owner module, and the guest module of its own. */
const FILES = {
	"api/map.mjs": `const value = new Map([["a", 1]]);
value._key = "K";
Object.freeze(value);
export default value;
`,
	"api/plain.mjs": `const value = { held: "H" };
value._key = "K";
Object.freeze(value);
export default value;
`,
	"api/nested.mjs": `const value = { held: "H", _priv: { inner: "V", get boom() { throw new Error("walked"); } } };
export default value;
`,
	"extra/frozen-add.mjs": `const value = new Map([["b", 2]]);
value._stamp = "S";
Object.freeze(value);
export default value;
`,
	"extra/look.mjs": `import { self } from "@cldmv/slothlet/runtime";
export const stamp = () => self.later.frozenAdd._stamp;
`,
	"api/own.mjs": `import { self } from "@cldmv/slothlet/runtime";
export const key = () => self.map._key;
export const held = () => self.plain._key;
export const laterStamp = () => self.later.frozenAdd._stamp;
export const privInner = () => self.nested._priv.inner;
`,
	"guest/look.mjs": `import { self } from "@cldmv/slothlet/runtime";
export const readKey = () => self.map._key;
export const readHeld = () => self.plain._key;
`
};

describe.each([
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
])("an api whose module default-exports a closed value holding a private member opens (#2688) > $mode-$runtime", ({ mode, runtime }) => {
	let opened = [];
	let roots = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
		for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
	});

	/**
	 * Write the issue's files under a fresh root and open the api over them.
	 * @param {{rules?: Array<object>}} [options] - The rules, when the rows grant the guest anything.
	 * @returns {Promise<object>} The api.
	 */
	async function openApi({ rules = [] } = {}) {
		const root = makeTestTmpDirSync("frozen-builtin-private-open");
		roots.push(root);
		for (const [file, source] of Object.entries(FILES)) {
			mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
			writeFileSync(path.join(root, file), source);
		}
		const api = await slothlet({
			base: path.join(root, "api"),
			mode,
			runtime,
			permissions: { mode: "on", rules },
			silent: true
		});
		opened.push(api);
		await api.slothlet.api.add("guest", path.join(root, "guest"));
		return api;
	}

	/**
	 * A read, or the code that names what it threw.
	 * @param {Function} step - The operation.
	 * @returns {Promise<string|*>} The answer, or `ERR:`-prefixed code.
	 */
	async function answer(step) {
		try {
			return await step();
		} catch (error) {
			return `ERR:${error?.code ?? error?.constructor?.name}`;
		}
	}

	it("the open resolves, the owner reads what it held, and a guest's read is refused", async () => {
		const api = await openApi();
		expect(await api.own.key(), "the owner reads the Map's member").toBe("K");
		expect(await api.own.held(), "the owner reads the plain object's member").toBe("K");
		expect(await answer(() => api.guest.look.readKey()), "the guest's read of the Map's member").toBe("ERR:PERMISSION_DENIED");
		expect(await answer(() => api.guest.look.readHeld()), "the guest's read of the plain object's member").toBe("ERR:PERMISSION_DENIED");
	});

	it("a private member holding an object opens, and the walk runs none of the module's code", async () => {
		const api = await openApi();
		// A guard, not a red-on-base row: this shape opened before #2688 too (the crash was the closed
		// shapes'). The getter throws if anything runs it, so the open resolving is the pin that the walk
		// read the member's value from the node without running its accessor, and stopped there — beneath a
		// member whose read it refused it neither enumerates nor reads. The owner's own read of the object's
		// data member answers through the module; the api hands the test no value to inspect (a host-side
		// look at the read value runs the wrapper's gated answering with no caller, which is not this
		// issue's shape).
		expect(await api.own.privInner(), "the owner reads the data member the object holds").toBe("V");
	});

	it("a module of the same shape added after the open composes, and its member stays held", async () => {
		const api = await openApi();
		const root = roots.at(-1);
		await api.slothlet.api.add("later", path.join(root, "extra"));
		expect(await api.later.look.stamp(), "the added module reads its own member").toBe("S");
		expect(await answer(() => api.own.laterStamp()), "the opened module is refused the added module's member").toBe(
			"ERR:PERMISSION_DENIED"
		);
		expect(await api.own.key(), "the opened module's member is still the owner's").toBe("K");
	});
});
