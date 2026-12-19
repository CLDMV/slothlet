/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/module-inspect-hook.test.vitest.mjs
 *	@Date: 2026-12-13T12:24:18-08:00 (1797193458)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T06:47:06-08:00 (1797259626)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's `util.inspect` of a node answers to the module's own rules (#1400) and prints a
 * built-in or a hook-held class as plain JS does (#1401).
 *
 * @description
 * `util.inspect(self.v.conn)` inside a module found the class's own inspect hook through the node and Node ran it —
 * with the node as the receiver, which a hook reading private state cannot survive (#1401), and with no call check
 * on the hook, so a caller denied the member got its text anyway (#1400). Expected: the hook is a method call like
 * any other, checked against the reader; a caller that may not read or call the node is shown the members its rules
 * let it read; a caller that may is shown what the value itself answers — its own hook run on the value (#1425),
 * or, for a built-in with none, Node's own formatting of the value — the full string plain JS prints, showHidden
 * and `%o` included. The host's own ask of the same values keeps #1395's answers.
 * @module tests/vitests/suites/unified-wrapper/module-inspect-hook
 */

import util from "node:util";
import { describe, it, expect, afterEach, beforeAll } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_module_inspect_hook");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

const NO_RULES = { mode: "on", policy: "allow" };
const denyOn = (target) => ({ mode: "on", policy: "allow", rules: [{ caller: "guest.**", target, effect: "deny" }] });
const RULES_CONN = denyOn("v.conn");
const RULES_HIDDEN = denyOn("v.site.hidden");
const RULES_URL = denyOn("v.site.url");
const RULES_HEADERS = denyOn("v.site.headers");

/** The plain values the api's nodes front, loaded from the fixture files: what plain JS prints for each. */
const twins = {};

beforeAll(async () => {
	const [site, conn, vals] = await Promise.all([
		import(resolve(FIXTURE, "v", "site.mjs")),
		import(resolve(FIXTURE, "v", "conn.mjs")),
		import(resolve(FIXTURE, "v", "vals.mjs"))
	]);
	twins.url = site.url;
	twins.headers = site.headers;
	twins.hidden = site.hidden;
	twins.conn = conn.default;
	twins.plain = vals.plain;
	twins.own = vals.own;
});

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
	globalThis.__moduleInspectHookRan = undefined;
});

describe.each(matrix)("a module's util.inspect answers to its rules ($mode, $runtime)", ({ mode, runtime }) => {
	it("a caller denied the member is not shown the class's hook text, and the hook does not run (#1400)", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: RULES_CONN });
		const shown = await api.guest.probe("conn");
		expect(globalThis.__moduleInspectHookRan).toBe(undefined);
		expect(shown).toContain("Conn");
		expect(shown).not.toContain("open since 9:00");
	});

	it("a caller that may read the node is shown its hook's text, as plain JS prints it (#1400)", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: NO_RULES });
		const shown = await api.guest.probe("conn");
		expect(globalThis.__moduleInspectHookRan).toBe(true);
		expect(shown).toBe(util.inspect(twins.conn));
	});

	it("a class whose hook reads a private field prints what plain JS prints for one that may read it (#1401)", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: RULES_CONN });
		const shown = await api.guest.probe("site.hidden");
		expect(shown).toBe(util.inspect(twins.hidden));
	});

	it("a caller denied the private-field class is not shown what its hook answers (#1400)", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: RULES_HIDDEN });
		const shown = await api.guest.probe("site.hidden");
		expect(globalThis.__moduleInspectHookRan).toBe(undefined);
		expect(shown).toContain("Hidden");
		expect(shown).not.toContain("hidden s");
	});

	it("a class with a hook of its own prints what plain JS prints for one that may read it (#1400)", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: RULES_CONN });
		const shown = await api.guest.probe("vals.own");
		expect(shown).toBe(util.inspect(twins.own));
	});

	it("a URL prints the full string plain JS prints (#1401)", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: RULES_CONN });
		const shown = await api.guest.probe("site.url");
		expect(shown).toBe(util.inspect(twins.url));
	});

	it("a caller denied the URL is not shown what it holds (#1400)", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: RULES_URL });
		const shown = await api.guest.probe("site.url");
		expect(shown).toContain("URL");
		expect(shown).not.toContain("example.com");
	});

	it("a Headers object prints the full string plain JS prints (#1401)", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: RULES_CONN });
		const shown = await api.guest.probe("site.headers");
		expect(shown).toBe(util.inspect(twins.headers));
	});

	it("a caller denied the Headers object is not shown what it holds (#1400)", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: RULES_HEADERS });
		const shown = await api.guest.probe("site.headers");
		expect(shown).toContain("Headers");
		expect(shown).not.toContain("a: 'b'");
	});

	it("a folder holding them prints as plain JS prints the same object (#1401)", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: RULES_CONN });
		const shown = await api.guest.probe("site");
		expect(shown).toBe(util.inspect({ url: twins.url, headers: twins.headers, hidden: twins.hidden }));
	});

	it("showHidden lists no hook of the members object's own (#1400)", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: NO_RULES });
		const shown = await api.guest.probeShown("vals.plain", '{"showHidden":true}');
		expect(shown).toBe(util.inspect(twins.plain, { showHidden: true }));
		expect(shown).not.toContain("inspect.custom");
	});

	it("console.log's %o of a hook-held class shows the hook's text (#1400)", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: NO_RULES });
		const shown = await api.guest.probeFmt("conn");
		expect(globalThis.__moduleInspectHookRan).toBe(true);
		// %o asks with showHidden, and Node renders a proxy's own target and traps beside what it answers; the
		// hook's text is what the view answers, as the host's %o of the same node gives.
		expect(shown).toContain(util.inspect(twins.conn));
	});

	it("the host's own ask of the same values keeps #1395's answers", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: RULES_CONN });
		await api.v;
		expect(String(util.inspect(api.v.conn))).toContain("open since 9:00");
		expect(globalThis.__moduleInspectHookRan).toBe(true);
	});

	it("the host's ask of a built-in prints what plain JS prints (#1401)", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: RULES_CONN });
		await api.v;
		expect(String(util.inspect(api.v.site.url))).toBe(util.inspect(twins.url));
	});
});
