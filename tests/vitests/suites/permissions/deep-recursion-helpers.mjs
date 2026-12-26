/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/deep-recursion-helpers.mjs
 *	@Date: 2026-12-24T04:02:55-08:00 (1798113775)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T04:16:22-08:00 (1798114582)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The helpers the deep-recursion rows share: the fixture paths, the configs and rule sets, the
 * instance builder, and the waiters. Not a test file; the three deep-recursion suites import it.
 * @module tests/vitests/suites/permissions/deep-recursion-helpers
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
export const DIR = path.resolve(ROOT, "api_tests/api_test_2051_deep_recursion/api");
export const DENIED = "PERMISSION_DENIED";

/** The mode and runtime configs. Rows run a config only where the answer can differ by it: the attribution
 * dim joins where a hand-off is in the row, the mode dim joins where the load's own flow is, and the runtime
 * dim stays on every row that walks at all. */
export const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

/** The deny on the reader's reads of the deep node. */
export const READER_RULES = [{ caller: "reader.deep.**", target: "deep.d300.**", effect: "deny" }];

/** The deny on the other module's reads of the deep node. */
export const OTHER_RULES = [{ caller: "other.deep.**", target: "deep.d300.**", effect: "deny" }];

/**
 * The deny on the innermost member of the deep node alone, so only a read that reaches the bottom of the node is
 * refused and a shallow read beside it answers — the shape the planted closures' reads land in.
 */
export const PLANTED_RULES = [{ caller: "other.**", target: `deep.d300.${"n.".repeat(300)}leaf`, effect: "deny" }];

/** The attribution settings the caller rows run under, on every mode and runtime. */
export const ATTRIBUTIONS = ["precise", "fast"];

/** The names the host plants its own comparison and the package's under, for the reader's call to run. */
export const HOST_EQ = "SLOTHLET_2051_HOST_EQ";

/** A plain twin of `deep.d300`, built in the host, for the host's own comparison. */
export const HOST_TWIN = (() => {
	let nested = { leaf: 1 };
	for (let index = 0; index < 300; index++) nested = { n: nested };
	return nested;
})();

/** A plain twin of `deep.d2`, built in the host, for the host's shallow control. */
export const HOST_TWIN2 = { n: { leaf: 1 } };

/**
 * Build an instance for a config, with the rule set given.
 * @param {{mode: string, runtime: string, attribution?: string, capture?: boolean}} config - The config.
 * @param {Array<object>|null} [rules=null] - The rules, or none.
 * @param {boolean} [permissions=true] - Whether the permission system is on.
 * @returns {Promise<object>} The instance.
 */
export async function build(config, rules = null, permissions = true) {
	const { slothlet } = await import("@cldmv/slothlet");
	return slothlet({
		base: DIR,
		mode: config.mode,
		runtime: config.runtime,
		silent: true,
		...(permissions
			? {
					permissions: {
						policy: "allow",
						caller: {
							...(config.attribution ? { attribution: config.attribution } : {}),
							...(config.capture === undefined ? {} : { capture: config.capture })
						},
						...(rules ? { rules } : {})
					}
				}
			: {})
	});
}

/**
 * The same configs under each value of `caller.attribution`.
 * @param {Array<{mode: string, runtime: string}>} configs - The mode and runtime configs.
 * @returns {Array<{mode: string, runtime: string, attribution: string}>} Every config under every attribution.
 */
export const withAttributions = (configs) => configs.flatMap((config) => ATTRIBUTIONS.map((attribution) => ({ ...config, attribution })));

/**
 * What a call gave, or the code of what it threw, awaited where the call hands a promise (a lazy leaf does).
 * @param {function(): *} call - The call.
 * @returns {Promise<*>} The answer, or the error's code.
 */
export const codeOf = async (call) => {
	try {
		return await call();
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
};

/**
 * Wait for an answer the fixture leaves somewhere: a global the queued job writes, or a leaf of the instance's timer.
 * One poll for both, so a shut-down instance's answer can never be read for the instance in hand.
 * @param {string|function(): *} read - A global name, or a getter answering the value so far (undefined while waiting).
 * @returns {Promise<*>} The answer, or `timeout`.
 */
export async function waitFor(read) {
	for (let ticks = 0; ticks < 200; ticks++) {
		const value = typeof read === "string" ? globalThis[read] : read();
		if (value !== undefined) return value;
		await new Promise((resolve) => setTimeout(resolve, 25));
	}
	return "timeout";
}

/**
 * Run the cyclic comparison in a Node process of its own and return what it gave. One process per config, results
 * kept by config name: a first comparison of a cyclic value answers from the engine's own cycle handling, which a
 * comparison that ran before it in the same process switches for good.
 * @param {{mode: string, runtime: string}} config - The config.
 * @returns {Promise<boolean>} What the comparison gave.
 */
const cycRows = new Map();
export function runCyc({ mode, runtime }) {
	const name = `${mode}/${runtime}`;
	if (!cycRows.has(name)) {
		const script = `
			import { slothlet } from "@cldmv/slothlet";
			const keep = setInterval(() => {}, 1000);
			const api = await slothlet({
				base: ${JSON.stringify(DIR)}, mode: ${JSON.stringify(mode)}, runtime: ${JSON.stringify(runtime)}, silent: true,
				permissions: { policy: "allow" }
			});
			await api.deep.ping();
			process.stdout.write("RESULT " + JSON.stringify(await api.reader.deep.cyc()) + "\\n");
			clearInterval(keep);
		`;
		const child = spawnSync(process.execPath, ["--conditions=slothlet-dev", "--input-type=module", "-e", script], {
			cwd: ROOT,
			encoding: "utf8",
			timeout: 120000
		});
		const line = String(child.stdout)
			.split("\n")
			.find((text) => text.startsWith("RESULT "));
		if (!line) throw new Error(`no result: ${child.stderr}`);
		cycRows.set(name, JSON.parse(line.slice("RESULT ".length)));
	}
	return cycRows.get(name);
}
