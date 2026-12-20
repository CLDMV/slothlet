/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-sibling-reload-keeps-refusals.test.vitest.mjs
 *	@Date: 2026-12-14T00:00:00-08:00 (1797235200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-08:00 (1797148800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reload of a sibling does not change what a loaded node answers (#653, #1449).
 *
 * @description
 * A change queued on a node before it loaded is refused when it loads (the member has a getter only), and the refusal
 * stays with the node. The node loads first, then a sibling's path is reloaded: the user did not reload the node, so
 * what it answers is as it was, whether or not the reload rebuilds the level the two share. The answer does not depend
 * on when the node's load finishes relative to the reload.
 *
 * @module tests/vitests/suites/lazy/lazy-sibling-reload-keeps-refusals
 */

import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURE = TEST_DIRS.API_TEST_LAZY_UNLOADED_WRITE;

/**
 * Report what awaiting a value gives: `"ok"` or the code it rejected with.
 * @param {*} value - What to await.
 * @returns {Promise<string>} The outcome.
 */
async function settled(value) {
	try {
		await value;
		return "ok";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

describe.each([{ runtime: "async" }, { runtime: "live" }])(
	"a reload of a sibling keeps a loaded node's refusals — $runtime",
	({ runtime }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		it.each([["race.b"], ["race.b.y"]])(
			"the refusal queued on race.a.x is still its own once race.a.x loaded before the reload (reload %s)",
			async (reloadPath) => {
				api = await slothlet({ base: path.join(FIXTURE, "base"), mode: "lazy", runtime, silent: true, diagnostics: true });
				await api.slothlet.api.add("race", path.join(FIXTURE, "race"), { id: "race" });
				await api.race;
				// Queued before the file loads: refused when it does. The reference taken before the load is the one an await of it asks the
				// refusal from; awaiting the load itself takes nothing.
				const held = api.race.a.x.getterOnly;
				held.g = 2;
				await resolveWrapper(api.race.a.x).___materialize();
				await api.slothlet.api.reload(reloadPath);
				expect(await settled(held)).toBe("LAZY_WRITE_REFUSED");
			}
		);
	}
);
