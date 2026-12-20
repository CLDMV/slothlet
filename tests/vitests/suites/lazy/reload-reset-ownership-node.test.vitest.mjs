/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/reload-reset-ownership-node.test.vitest.mjs
 *	@Date: 2026-12-19T03:38:17-08:00 (1797680297)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T03:47:13-08:00 (1797680833)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What the ownership records below a lazy folder answer after a reload resets the folder without loading
 * it (#1446). While the folder's nodes are held, each record answers the node it recorded before the reset, of the same
 * kind, so a rollback restores the node and a kind read sees the node's. A node nobody holds is released: once it is
 * collected, the record answers the plain value the node held, and the folder's next load records the node it builds.
 * A module mounted over a path under the folder and removed again leaves the folder's member as the folder's node, and
 * `leaves()` lists the folder's paths with the kinds it gave before the reload.
 *
 * Fixture (written at run time): `ns/a.mjs` exports a function `f` and an object `box`; `other/f.mjs` exports `f`.
 *
 * @module tests/vitests/suites/lazy/reload-reset-ownership-node
 */
import path from "node:path";
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeEach, afterEach, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";

const ROOT = path.join(process.cwd(), "tmp", "reload-reset-ownership-node");
const BASE = path.join(ROOT, "api");
const OTHER = path.join(ROOT, "other");
const PROBE = path.join(ROOT, "probe.mjs");
const OLD_A = 'export function f() {\n\treturn "old-f";\n}\nexport const box = { mark: "old" };\n';
const NEW_A =
	'export function f() {\n\treturn "new-f";\n}\nexport const box = { mark: "new" };\n// rewritten so the reload reads it again\n';

/**
 * Write the fixture.
 * @returns {void}
 */
function writeFixture() {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "ns"), { recursive: true });
	mkdirSync(OTHER, { recursive: true });
	writeFileSync(path.join(BASE, "ns", "a.mjs"), OLD_A);
	writeFileSync(path.join(OTHER, "f.mjs"), 'export function f() {\n\treturn "other-f";\n}\n');
}

/**
 * The base module's ownership record at a path.
 * @param {object} api - The api.
 * @param {string} apiPath - The path.
 * @returns {object|undefined} The record.
 */
function record(api, apiPath) {
	const ownership = resolveWrapper(api.ns).____slothlet.handlers.ownership;
	const stack = ownership.pathToModule.get(apiPath) ?? [];
	return stack.find((entry) => entry.moduleID === ownership.getCurrentOwner("ns")?.moduleID);
}

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe.each([["async"], ["live"]])("%s runtime: the records below a lazy folder a reload resets", (runtime) => {
	let api;

	beforeEach(() => {
		writeFixture();
	});

	afterEach(async () => {
		if (api) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Open the instance, load `ns.a`, rewrite its file and reload the folder, which resets it without loading it.
	 * @returns {Promise<{kept: object, keptBox: object, before: object}>} The nodes held and what the records answered before.
	 */
	async function resetFolder() {
		api = await slothlet({ base: BASE, runtime, mode: "lazy", silent: true });
		await api.ns.a;
		await api.ns.a.box;
		const kept = api.ns.a;
		const keptBox = api.ns.a.box;
		const before = {
			a: { wrapper: resolveWrapper(record(api, "ns.a").value), type: typeof record(api, "ns.a").value },
			box: { wrapper: resolveWrapper(record(api, "ns.a.box").value), type: typeof record(api, "ns.a.box").value }
		};
		writeFileSync(path.join(BASE, "ns", "a.mjs"), NEW_A);
		await api.slothlet.api.reload("ns");
		expect(api.slothlet.node(api.ns).materialized).toBe(false);
		return { kept, keptBox, before };
	}

	it("a record answers the node it recorded, of the same kind, while the node is held", async () => {
		const { kept, keptBox, before } = await resetFolder();
		expect(before.a.wrapper).toBe(resolveWrapper(kept));
		expect(before.box.wrapper).toBe(resolveWrapper(keptBox));
		const a = record(api, "ns.a").value;
		const box = record(api, "ns.a.box").value;
		expect(resolveWrapper(a)).toBe(before.a.wrapper);
		expect(typeof a).toBe(before.a.type);
		expect(resolveWrapper(box)).toBe(before.box.wrapper);
		expect(typeof box).toBe(before.box.type);
		// Still unloaded: reading the records loads nothing.
		expect(api.slothlet.node(api.ns).materialized).toBe(false);
	});

	it("the folder's next load records its nodes in place of the ones answered until then", async () => {
		const { kept } = await resetFolder();
		expect(await api.ns.a.f()).toBe("new-f");
		expect(api.ns.a).toBe(kept);
		expect(resolveWrapper(record(api, "ns.a").value)).not.toBe(null);
		expect(resolveWrapper(record(api, "ns.a.box").value)).not.toBe(null);
	});

	it("a module mounted over a path under the folder and removed again leaves the folder's member as the folder's node", async () => {
		const { kept } = await resetFolder();
		await api.slothlet.api.add("ns.a", OTHER, { id: "other", collision: { force: true } });
		expect(await api.ns.a.f()).toBe("other-f");
		await api.slothlet.api.remove("other");
		expect(resolveWrapper(api.ns.a)).not.toBe(null);
		expect(api.ns.a).toBe(kept);
		expect(await api.ns.a.f()).toBe("new-f");
		expect(await api.ns.a.box.mark).toBe("new");
	});

	it("leaves() lists the folder's paths with the kinds it gave before the reload", async () => {
		api = await slothlet({ base: BASE, runtime, mode: "lazy", silent: true });
		await api.ns.a;
		const before = await api.slothlet.api.leaves(".", { details: true });
		writeFileSync(path.join(BASE, "ns", "a.mjs"), NEW_A);
		await api.slothlet.api.reload("ns");
		expect(api.slothlet.node(api.ns).materialized).toBe(false);
		expect(await api.slothlet.api.leaves(".", { details: true })).toEqual(before);
	});
});

const PROBE_SOURCE = `
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";

const [runtime] = process.argv.slice(2);
const BASE = path.join(path.dirname(fileURLToPath(import.meta.url)), "api");
const api = await slothlet({ base: BASE, runtime, mode: "lazy", silent: true });
const ownership = resolveWrapper(api.ns).____slothlet.handlers.ownership;
const owner = ownership.getCurrentOwner("ns").moduleID;
const record = () => ownership.pathToModule.get("ns.a.box").find((entry) => entry.moduleID === owner);
let collected = false;
const registry = new FinalizationRegistry(() => {
	collected = true;
});
await (async () => {
	await api.ns.a;
	await api.ns.a.box;
	registry.register(api.ns.a.box, "box");
	writeFileSync(path.join(BASE, "ns", "a.mjs"), ${JSON.stringify(NEW_A)});
	await api.slothlet.api.reload("ns");
})();
// The collector runs until the node is collected, or for a fixed number of rounds.
for (let round = 0; round < 50 && !collected; round++) {
	globalThis.gc();
	await new Promise((resolve) => setImmediate(resolve));
}
const parked = record().value;
const out = {
	collected,
	parkedIsNode: resolveWrapper(parked) !== null,
	unloaded: api.slothlet.node(api.ns).materialized === false
};
out.answer = await api.ns.a.f();
out.loadedIsNode = resolveWrapper(record().value) !== null;
await api.slothlet.shutdown();
console.log(JSON.stringify(out));
`;

describe.each([["async"], ["live"]])("%s runtime: a node below the reset folder nobody holds", (runtime) => {
	it("is collected; its record then answers the plain value it held, and the folder's next load records its new node", () => {
		writeFixture();
		writeFileSync(PROBE, PROBE_SOURCE);
		const run = spawnSync(process.execPath, ["--expose-gc", "--conditions=slothlet-dev", PROBE, runtime], {
			encoding: "utf8",
			timeout: 60_000
		});
		expect(run.stderr).toBe("");
		const out = JSON.parse(run.stdout.trim());
		expect(out).toEqual({ collected: true, parkedIsNode: false, unloaded: true, answer: "new-f", loadedIsNode: true });
	});
});
