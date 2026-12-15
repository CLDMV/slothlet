/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/browser/plain-copy-wait.browser.test.vitest.mjs
 *	@Date: 2026-12-08T00:00:00-08:00 (1796716800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T14:53:24+00:00 (1797260004)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A leaf's call waiting at a gate while a plain (untagged) import of the leaf's file — one a sibling api
 * file made — runs and reaches a gated target (#1233). What that import evaluates is the sibling's code: it is never
 * answered as the waiting leaf's call, on every engine.
 *
 * @description
 * Fixture `api_test_plain_copy_wait_browser`: `gate/hold.mjs` is a leaf whose `gated` waits at a gate the host holds
 * and then reports who the vault sees; `sibling/sib.mjs`, `sibling/dyn.mjs` and `sibling/odd.mjs` each import
 * `../gate/hold.mjs` itself, so a second module of the file runs — the sibling's plain import, which carries none of
 * slothlet's import tags. With the leaf's call waiting, each copy's `gated` reaches the vault too: the access is
 * refused on every engine — the copy is never the waiting leaf's call, and the stack no engine's user sees names the
 * sibling for it (Firefox's harness runs with `javascript.options.asyncstack: false`, matching stock Firefox with
 * devtools closed, so the outer async frame a debuggee's stack alone carries is not there to answer by). The `odd`
 * module's import has no literal specifier, so no scan can say what it loads: its importers are unknown, and there
 * the leaf's own call keeps the refusal an engine that strips the query from a stack location gives it (WebKit) —
 * engines that keep the query answer the leaf's own call.
 * @module tests/browser/plain-copy-wait
 */

import { describe, it, expect } from "vitest";
import { plainCopyWaitManifest, plainCopyWaitRel } from "virtual:browser-fixture-manifest";

const BASE = new URL("/" + plainCopyWaitRel + "/", location.origin).href;

/** Deny by default; the vault's `whoami` answers for everyone, its secret is the gate leaf's alone. */
const RULES = [
	{ caller: "**", target: "slothlet.**", effect: "allow" },
	{ caller: "**", target: "vault.secret.whoami", effect: "allow" },
	{ caller: "gate.**", target: "vault.secret.secret", effect: "allow" }
];

const LEAF = "gate.hold.gated";

/**
 * A gate the host holds.
 * @returns {{gate: Promise<void>, release: function(): void}} The gate and its release.
 */
function deferred() {
	let release;
	const gate = new Promise((resolve) => {
		release = resolve;
	});
	return { gate, release };
}

/**
 * Capture a call's outcome.
 * @param {Promise<*>} call - The call.
 * @returns {Promise<{ok: boolean, value?: *, code?: string}>} The outcome.
 */
async function attempt(call) {
	try {
		return { ok: true, value: await call };
	} catch (error) {
		return { ok: false, code: error?.code ?? String(error) };
	}
}

/**
 * The copy's access is refused on every engine — never answered as the waiting leaf's call, and never as anything
 * more than the information the stack supports (Firefox's harness pref below removes the outer async frame a
 * debuggee's stack alone carries, so no engine's stack names the sibling here).
 * @param {{ok: boolean, value?: *, code?: string}} outcome - The captured outcome.
 */
function expectRefused(outcome) {
	expect(outcome.ok).toBe(false);
	expect(outcome.code).toBe("PERMISSION_DENIED");
}

/**
 * Boot the fixture.
 * @param {Array<object>} [rules] - The permission rules.
 * @returns {Promise<object>} The api.
 */
async function boot(rules = RULES) {
	const mod = await import("@cldmv/slothlet");
	const slothlet = mod.default ?? mod.slothlet;
	return slothlet({
		base: BASE,
		loader: {
			platform: "browser",
			files: plainCopyWaitManifest,
			resolve: ({ path }) => new URL(path, BASE).href
		},
		mode: "eager",
		silent: true,
		permissions: { policy: "deny", rules, caller: { attribution: "precise" } }
	});
}

describe("browser: a plain import of a waiting leaf's file > the copy is never the leaf's call", () => {
	it("inside the sibling's call, the copy's gated access is never the waiting leaf's call", async () => {
		const api = await boot();
		try {
			const { gate, release } = deferred();
			const waiting = attempt(api.gate.hold.gated(gate));
			const copy = attempt(api.sibling.sib.runCopy(gate));
			await new Promise((resolve) => setTimeout(resolve, 50));
			release();
			await waiting;
			expectRefused(await copy);
		} finally {
			await api.shutdown();
		}
	});

	it("run by the page, the copy's gated access is never the waiting leaf's call", async () => {
		const api = await boot();
		try {
			const fn = await api.sibling.sib.give();
			const { gate, release } = deferred();
			const waiting = attempt(api.gate.hold.gated(gate));
			await new Promise((resolve) => setTimeout(resolve, 50));
			const copy = attempt(fn(gate));
			await new Promise((resolve) => setTimeout(resolve, 50));
			release();
			await waiting;
			expectRefused(await copy);
		} finally {
			await api.shutdown();
		}
	});

	it("without the leaf's call waiting, the copy is the sibling's call", async () => {
		const api = await boot();
		try {
			const { gate, release } = deferred();
			const copy = attempt(api.sibling.sib.runCopy(gate));
			await new Promise((resolve) => setTimeout(resolve, 50));
			release();
			const outcome = await copy;
			expect(outcome.ok).toBe(true);
			expect(outcome.value).toBe("sibling.sib.runCopy");
		} finally {
			await api.shutdown();
		}
	});

	it("the copy a literal dynamic import loads is never the waiting leaf's call", async () => {
		const api = await boot();
		try {
			const { gate, release } = deferred();
			const waiting = attempt(api.gate.hold.gated(gate));
			const copy = attempt(api.sibling.dyn.runCopy(gate));
			await new Promise((resolve) => setTimeout(resolve, 50));
			release();
			await waiting;
			expectRefused(await copy);
		} finally {
			await api.shutdown();
		}
	});

	it("a module whose importers are unknown keeps the leaf's own refusal, and its copy is never the leaf's call", async () => {
		const api = await boot();
		try {
			const { gate, release } = deferred();
			// The leaf's own call: engines that keep the query in a stack location answer it; an engine that strips
			// the query (WebKit) refuses it here, where the module's importers are unknown.
			const waiting = attempt(api.gate.hold.gated(gate));
			const copy = attempt(api.sibling.odd.runCopy(gate));
			await new Promise((resolve) => setTimeout(resolve, 50));
			release();
			const leafOutcome = await waiting;
			if (leafOutcome.ok) expect(leafOutcome.value).toBe(LEAF);
			else expect(leafOutcome.code).toBe("PERMISSION_DENIED");
			expectRefused(await copy);
		} finally {
			await api.shutdown();
		}
	});
});
