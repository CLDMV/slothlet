/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shutdown_collected/collected.mjs
 *	@Date: 2026-11-29T14:39:56-08:00 (1795991996)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T15:41:42-08:00 (1795995702)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Load an instance, call it, shut it down and drop it, then collect garbage: prints "collected" when the
 * instance's api is gone, "kept" when something still holds it (#1080). Run with `--expose-gc`; the first argument is
 * the runtime, the second the mode.
 * @module api_tests/api_test_shutdown_collected/collected
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const [runtime = "async", mode = "eager"] = process.argv.slice(2);
let collected = false;
const registry = new FinalizationRegistry(() => {
	collected = true;
});
await (async () => {
	const api = await slothlet({ base: path.join(path.dirname(fileURLToPath(import.meta.url)), "api"), runtime, mode, silent: true });
	await api.calls.ping();
	registry.register(api, "api");
	await api.shutdown();
})();
for (let round = 0; round < 30 && !collected; round++) {
	globalThis.gc();
	await new Promise((resolve) => setTimeout(resolve, 20));
}
console.log(collected ? "collected" : "kept");
process.exit(0);
