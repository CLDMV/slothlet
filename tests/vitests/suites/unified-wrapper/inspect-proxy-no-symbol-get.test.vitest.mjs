/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/inspect-proxy-no-symbol-get.test.vitest.mjs
 *	@Date: 2026-12-22T00:00:00-08:00 (1797926400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T05:44:54+00:00 (1798091094)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's print of a module's own Proxy node: the walk reads the members the rules let the module
 * read, asking the Proxy for its symbol (#2084). The record the Proxy's traps keep is the oracle beside the text. The
 * host's print of a module's own Proxy with a print function of its own runs that function as its module, whichever of
 * `caller.capture` and `caller.provenance` is off.
 * @module tests/vitests/suites/unified-wrapper/inspect-proxy-no-symbol-get
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import util from "node:util";
import { rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it, expect, afterEach, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const FIXTURE = resolve("api_tests/api_test_2061_proxy_inspect");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["precise", "fast", "off"].map((attribution) => ({ mode, runtime, attribution })))
);

describe.each(CONFIGS)("a module's print of a module's own Proxy node — $mode/$runtime/$attribution", ({ mode, runtime, attribution }) => {
	const options = { base: FIXTURE, mode, runtime, silent: true };
	if (attribution !== "off") options.permissions = { policy: "allow", caller: { attribution }, rules: [] };
	const label = attribution;
	let api;

	afterEach(async () => {
		if (api) {
			await api.shutdown();
			api = null;
		}
	});

	it("a module's print runs the walk and asks the Proxy for its symbol (#2084)", async () => {
		api = await slothlet(options);
		const shown = await api.reader.showModule();
		expect(shown.text, `module print (${label})`).toContain("a: 1");
		expect(shown.log, `module print asks the symbol (${label})`).toContain("get:Symbol(nodejs.util.inspect.custom)");
	});
});

describe("a module's print of a node whose member the rules refuse is shown the walk without it (#2084)", () => {
	const DENY_A = { mode: "on", policy: "allow", rules: [{ caller: "reader.**", target: "px.a", effect: "deny" }] };
	let api;

	afterEach(async () => {
		if (api) {
			await api.shutdown();
			api = null;
		}
	});

	it("a module refused the member is shown the print without it", async () => {
		api = await slothlet({ base: FIXTURE, mode: "eager", runtime: "live", silent: true, permissions: DENY_A });
		const shown = await api.reader.showModule();
		expect(shown.text).not.toContain("a: 1");
	});
});

/** A module's own Proxy whose print function reads a member it may read and one it may not. */
const HOOKED = `import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

const get = (name) => {
	try {
		return self[name].name;
	} catch (error) {
		return error.code;
	}
};

export default new Proxy({ [util.inspect.custom]: () => \`open=\${get("open")} denied=\${get("denied")}\` }, {});
`;

const HOOKED_ROOT = makeTestTmpDirSync("inspect-proxy-print-function");
writeFileSync(join(HOOKED_ROOT, "open.mjs"), 'export const name = "OPEN";\n');
writeFileSync(join(HOOKED_ROOT, "denied.mjs"), 'export const name = "DENIED";\n');
writeFileSync(join(HOOKED_ROOT, "me.mjs"), HOOKED);
afterAll(() => rmSync(HOOKED_ROOT, { recursive: true, force: true }));

const HOOK_CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(HOOK_CONFIGS)("the host's print of a module's own Proxy with a print function — $mode/$runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it.each(["provenance", "capture"])("caller.%s off: the function reads as its module, outside a run and in one", async (setting) => {
		api = await slothlet({
			base: HOOKED_ROOT,
			mode,
			runtime,
			silent: true,
			permissions: {
				mode: "on",
				policy: "allow",
				caller: { [setting]: false },
				rules: [{ caller: "me.**", target: "denied.**", effect: "deny" }]
			}
		});
		await api.open.name;
		await api.denied.name;
		await api.me;
		const expected = "open=OPEN denied=PERMISSION_DENIED";
		expect(util.inspect(api.me), "outside a run").toBe(expected);
		expect(await api.slothlet.context.run({}, () => util.inspect(api.me)), "in a run").toBe(expected);
	});
});
