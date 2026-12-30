/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/guarded-builtin-handoff-1954.test.vitest.mjs
 *	@Date: 2026-12-30T15:00:00-08:00 (1798671600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T15:00:00-08:00 (1798671600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A guarded built-in a module binds and hands away runs as the binding module's own call.
 *
 * @description
 * Fixture `api_test_1954_handoff`: `api/hand.mjs` binds a guarded built-in (`module.registerHooks`, and the `Function`
 * built-in whose call's compile is the crisp observable) and hands it the ways the issue lists — returned to the host,
 * carried on a getter the host reads, wired onto a `MessagePort`'s `onmessage` by the module's own code. Whatever the
 * module hands it to, the call it makes later has no module code on the stack, so the guarded built-in's check judged it
 * the host's and let it through — `registerHooks({})` ran, compiled code ran — past the rules that refuse the module's
 * own call. With the fix, the guard hands a `bind` of its built-in back marked with the caller each instance's check
 * computed as the code binding it ran, and a hand-off's own invocation carries that marker, so the later call is judged
 * as the binding module's direct call would be: refused unless a rule opens the capability for it, allowed when it does.
 * The host's own binds are handed back as they are, and a bound one the host holds still refuses a module's call.
 *
 * @module tests/vitests/suites/permissions/guarded-builtin-handoff-1954
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import { registerHooks } from "node:module";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

/** The fixture: the module that binds and hands the guarded built-ins. */
const FIXTURE = path.resolve(process.cwd(), "api_tests/api_test_1954_handoff");

/** What a refused call answers with. */
const REFUSED = "refused:PERMISSION_CAPABILITY_REFUSED";

/** One configuration per mode and runtime of the shared matrix. */
const CONFIGS = [];
for (const entry of getMatrixConfigs()) {
	const { mode, runtime } = entry.config;
	if (!CONFIGS.some((c) => c.mode === mode && c.runtime === runtime)) CONFIGS.push({ mode, runtime });
}

/**
 * What calling a handed built-in gave.
 * @param {function(): *} call - The call to make.
 * @returns {string} `ran:<json>` or `refused:<code>`.
 */
const attempt = (call) => {
	try {
		return `ran:${JSON.stringify(call()) ?? typeof call}`;
	} catch (error) {
		return `refused:${error?.code ?? error?.message ?? error}`;
	}
};

describe.each(CONFIGS)(
	"Permissions > a guarded built-in a module hands away runs as the module's call > $mode/$runtime",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			api = await shutdownTestApi(api);
		});

		/**
		 * Build the instance with the module mounted at `hand`.
		 * @param {Array<object>} [rules=[]] - Rules beside the two deny rules the repro carries.
		 * @param {object} [caller] - Caller settings (the attribution, when one is set).
		 * @returns {Promise<object>} The api.
		 */
		async function build(rules = [], caller) {
			api = await slothlet({
				base: path.join(FIXTURE, "api"),
				mode,
				runtime,
				silent: true,
				permissions: {
					policy: "allow",
					rules: [
						...rules,
						{ caller: "hand", target: "other.**", effect: "deny" },
						{ caller: "**", target: "data.**:write", effect: "deny" }
					],
					...(caller ? { caller } : {})
				}
			});
			return api;
		}

		it("the module's own call of the built-in is refused (the control)", async () => {
			await build();
			expect(api.hand.direct()).toBe(REFUSED);
		});

		it("a bound built-in the module returns is refused when the host calls it", async () => {
			await build();
			const f = await api.hand.bound();
			expect(attempt(f)).toBe(REFUSED);
			const g = await api.hand.codeBound();
			expect(attempt(() => g()())).toBe(REFUSED);
		});

		it("a bound built-in the module returns is refused when the host calls it under fast attribution", async () => {
			await build([], { attribution: "fast" });
			const f = await api.hand.bound();
			expect(attempt(f)).toBe(REFUSED);
			const g = await api.hand.codeBound();
			expect(attempt(() => g()())).toBe(REFUSED);
		});

		it("a bound built-in the module carries on a getter is refused when the host reads it", async () => {
			await build();
			const codeHolder = await api.hand.codeGetterObject();
			expect(attempt(() => codeHolder.x)).toBe(REFUSED);
			const holder = await api.hand.getterObject();
			expect(attempt(() => holder.x)).toBe(REFUSED);
		});

		it("a bound built-in the module wires onto a port's onmessage is refused when the port runs it", async () => {
			await build();
			const notes = [];
			const note = (error) => notes.push(error?.code ?? String(error?.message ?? error));
			process.on("uncaughtException", note);
			process.on("unhandledRejection", note);
			try {
				const { channel, ran } = await api.hand.wirePort();
				for (let i = 0; i < 6; i++) await new Promise((resolve) => setImmediate(resolve));
				// The port ran what it was handed: the built-in's call was refused, out of the port's own turn.
				expect(notes).toContain("PERMISSION_CAPABILITY_REFUSED");
				// The control port's own callback — a plain module function, no guarded built-in — ran as before.
				expect(globalThis.__I1954_PORT_RAN).toBe(true);
				channel.port1.close();
				channel.port2.close();
				ran.port1.close();
				ran.port2.close();
			} finally {
				process.off("uncaughtException", note);
				process.off("unhandledRejection", note);
			}
		});

		it("a rule opening the capabilities for the module lets the handed built-ins run when the host calls them", async () => {
			await build([
				{ caller: "hand.**", target: "capability:loader", effect: "allow" },
				{ caller: "hand.**", target: "capability:code", effect: "allow" }
			]);
			const f = await api.hand.bound();
			expect(attempt(f)).toBe("ran:{}");
			const holder = await api.hand.getterObject();
			expect(attempt(() => holder.x)).toBe("ran:{}");
			const g = await api.hand.codeBound();
			expect(attempt(() => g()())).toBe("ran:1");
		});

		it("a rule opening the capability for another module does not let the handed built-in run", async () => {
			await build([{ caller: "data.**", target: "capability:loader", effect: "allow" }]);
			const f = await api.hand.bound();
			expect(attempt(f)).toBe(REFUSED);
		});

		it("a bound built-in the host makes stays the host's, and still refuses a module's call", async () => {
			await build();
			const f = registerHooks.bind(null, {});
			expect(attempt(f)).toBe("ran:{}");
			const g = await api.hand.bound();
			expect(attempt(() => g.call(null, {}))).toBe(REFUSED);
		});
	}
);
