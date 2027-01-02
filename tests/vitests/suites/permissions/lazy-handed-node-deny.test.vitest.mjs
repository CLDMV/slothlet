/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/lazy-handed-node-deny.test.vitest.mjs
 *	@Date: 2026-12-30T00:00:00-08:00 (1798617600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:45:47-08:00 (1798825547)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node a module returns before it loads reaches the host held to that module, not as the host's
 * own node (#2118).
 *
 * @description
 * Fixture `api_test_2118_lazy_handed_node`: `caller` hands the `secret` node out three ways — the node itself
 * (`handNode`), the node inside an object (`handBox`), and a leaf of it (`handPeek`) — and `secret` counts the
 * calls `peek` answered in `calls`. A rule denies `caller.**` the member `secret.**`. In every mode the module's
 * own read of the node stands, and the host is handed the reference held to the module that read it: the host's
 * call through it is the module's to make, and is refused with `PERMISSION_DENIED`, while `peek` never runs and
 * the handed reference is not `api.secret`. Lazy before the node has loaded, the host's `await` of the returned
 * stand-in adopted the raw node instead — `handed.peek()` answered `"peek"`, and `handed === api.secret` — the
 * adoption through `then` resolving with the node itself, never the reader the held view carries. The ordinary
 * host await of a lazy node still resolves the node itself, and an allowed handout answers through the captured
 * view in lazy as it does in eager. Async and live, `caller.attribution` "precise" and "fast".
 * @module tests/vitests/suites/permissions/lazy-handed-node-deny
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const BASE = resolve("api_tests/api_test_2118_lazy_handed_node/api");

const MODES = ["eager", "lazy"];
const RUNTIMES = ["async", "live"];
const ATTRIBUTIONS = ["precise", "fast"];
const configs = MODES.flatMap((mode) => RUNTIMES.flatMap((runtime) => ATTRIBUTIONS.map((attribution) => ({ mode, runtime, attribution }))));

/**
 * The code a refusal surfaces as, whether the call threw or its promise rejected.
 * @param {Function} run - The call to make.
 * @returns {Promise<string>} `"PERMISSION_DENIED"` when refused, the answer otherwise.
 */
const attempted = async (run) => {
	try {
		return await run();
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
};

describe.each(configs)(
	"a node a module returns before it loads (#2118) > $mode / $runtime / $attribution",
	({ mode, runtime, attribution }) => {
		let api;

		afterEach(async () => {
			api = await shutdownTestApi(api);
		});

		/**
		 * Build the instance under the deny rule.
		 * @returns {Promise<object>} The api.
		 */
		const build = async () => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				permissions: {
					mode: "on",
					policy: "allow",
					rules: [{ caller: "caller.**", target: "secret.**", effect: "deny" }],
					caller: { attribution }
				}
			});
			return api;
		};

		it("the handed node is held to the module, and its call is refused", async () => {
			await build();
			const handed = await api.caller.handNode();
			expect(handed === api.secret).toBe(false);
			expect(await attempted(() => handed.peek())).toBe("PERMISSION_DENIED");
			expect(await api.secret.calls).toEqual([]);
		});

		it("after the node has loaded the handout answers the same", async () => {
			await build();
			await api.secret.peek();
			const handed = await api.caller.handNode();
			expect(handed === api.secret).toBe(false);
			expect(await attempted(() => handed.peek())).toBe("PERMISSION_DENIED");
			expect(await api.secret.calls).toEqual(["peek"]);
		});

		it("the node inside an object, and a leaf of it, are refused", async () => {
			await build();
			const box = await attempted(async () => (await api.caller.handBox()).node.peek());
			const leaf = await attempted(async () => (await api.caller.handPeek())());
			expect(box).toBe("PERMISSION_DENIED");
			expect(leaf).toBe("PERMISSION_DENIED");
		});

		it("the host's own await of a lazy node still resolves the node itself", async () => {
			await build();
			expect(await api.secret).toBe(api.secret);
		});
	}
);

describe.each(configs)(
	"an allowed handout works through the captured view (#2118) > $mode / $runtime / $attribution",
	({ mode, runtime, attribution }) => {
		let api;

		afterEach(async () => {
			api = await shutdownTestApi(api);
		});

		it("the handed node's call answers, held to the module that handed it out", async () => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				permissions: { mode: "on", policy: "allow", rules: [], caller: { attribution } }
			});
			const handed = await api.caller.handNode();
			expect(handed === api.secret).toBe(false);
			expect(await handed.peek()).toBe("peek");
			expect(await api.secret.calls).toEqual(["peek"]);
		});
	}
);
