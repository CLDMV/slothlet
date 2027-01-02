/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-hook-unpinned-views.test.vitest.mjs
 *	@Date: 2026-12-06T03:39:33-08:00 (1796557173)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:46:11-08:00 (1798825571)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview An unpinned module hook is still handed its registering module's views (#633 item 4).
 *
 * Pin enforcement off (`hook: { pin: false }` or the host switch `slothlet.hook.pin.disable()`)
 * honors a per-registration `pin: false`: the handler runs unpinned, with whatever caller identity
 * is ambient when it fires. That opt-out changes WHOSE identity the handler's own calls carry — it
 * must not change WHAT the payload hands it. A handler a module registered gets its payload as that
 * module reads the api through `self` (#625) whether it is pinned or not: a root view as `api`, the
 * call's nodes as the module's views of them. A denied path read through `ctx.api` is refused even
 * for an unpinned handler, and an allowed one answers.
 *
 * The fixture's `auditor` module registers hooks from within itself (via `self.slothlet.hook.on`)
 * so its registrations carry a real owner identity, and the permission rules deny `secret.**` to it.
 *
 * @module tests/vitests/suites/permissions/permissions-hook-unpinned-views
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const DIR = join(process.cwd(), "tmp", "hook-unpinned-views-fixture");

beforeAll(() => {
	mkdirSync(join(DIR, "db"), { recursive: true });
	mkdirSync(join(DIR, "secret"), { recursive: true });
	writeFileSync(join(DIR, "db", "write.mjs"), `export function write(x) { return "wrote:" + x; }\n`);
	writeFileSync(join(DIR, "db", "read.mjs"), `export function read() { return "data"; }\n`);
	writeFileSync(join(DIR, "secret", "get.mjs"), `export function get() { return "SECRET"; }\n`);
	writeFileSync(
		join(DIR, "auditor.mjs"),
		`import { self } from "@cldmv/slothlet/runtime";
let last = null;
const events = [];
export function arm() {
	return self.slothlet.hook.on("db.write:after", async (ctx) => {
		const seen = { path: ctx.path };
		try { seen.read = await ctx.api.db.read(); } catch (error) { seen.read = "refused:" + (error.code ?? error.message); }
		try { seen.secret = await ctx.api.secret.get(); } catch (error) { seen.secret = "refused:" + (error.code ?? error.message); }
		last = seen;
	}, { pin: false });
}
export function armRecorder(typePattern, options) {
	return self.slothlet.hook.on(typePattern, (ctx) => { events.push(ctx.path); }, options);
}
export function fired() { return events; }
export function lastSeen() { return last; }
`
	);
});

afterAll(() => rmSync(DIR, { recursive: true, force: true }));

const RULES = { mode: "on", policy: "allow", rules: [{ caller: "auditor.**", target: "secret.**", effect: "deny" }] };

describe.each(getMatrixConfigs())("Permissions > unpinned module hook views (#633 item 4) > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("hands an unpinned module hook handler its registering module's views (pin enforcement off via config)", async () => {
		api = await slothlet({ ...config, base: DIR, hook: { enabled: true, pin: false }, diagnostics: true, permissions: RULES });
		const id = await api.auditor.arm();
		const { registeredHooks } = api.slothlet.hook.list({ id });
		expect(registeredHooks[0].lockCaller).toBe(false); // the opt-out is honored, not force-pinned
		await api.db.write(1);
		const seen = await api.auditor.lastSeen();
		expect(seen.path).toBe("db.write"); // the unpinned handler fired
		expect(seen.read).toBe("data"); // its own view of an allowed path answers
		expect(seen.secret).toBe("refused:PERMISSION_DENIED"); // a denied path is refused through the view
	});

	it("the host opt-out still works with the views in place (pin.disable(), handler fires)", async () => {
		api = await slothlet({ ...config, base: DIR, hook: true, diagnostics: true, permissions: RULES });
		api.slothlet.hook.pin.disable(); // host-level switch: permit per-registration pin: false
		const id = await api.auditor.arm();
		const { registeredHooks } = api.slothlet.hook.list({ id });
		expect(registeredHooks[0].lockCaller).toBe(false); // opt-out honored, not force-pinned
		await api.db.write(1);
		const seen = await api.auditor.lastSeen();
		expect(seen.path).toBe("db.write"); // the opt-out did not break the mechanism: the handler still fires
		expect(seen.read).toBe("data");
		expect(seen.secret).toBe("refused:PERMISSION_DENIED"); // only the view changed, not the opt-out
	});

	it("a pinned module hook (pin enforced) fires its recorder as before", async () => {
		api = await slothlet({ ...config, base: DIR, hook: true, diagnostics: true, permissions: RULES });
		await api.auditor.armRecorder("db.read:before", { pin: false }); // pin enforced → force-pinned, warns
		await api.db.read();
		expect(await api.auditor.fired()).toEqual(["db.read"]); // the mechanism is unaffected by the views
	});
});
