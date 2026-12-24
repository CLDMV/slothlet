/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/inspect-hook-caller-arguments.test.vitest.mjs
 *	@Date: 2026-12-23T21:22:39-08:00 (1798089759)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T05:58:18+00:00 (1798091898)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a module passes a node's display hook is handed no object of the print.
 *
 * Node calls `stylize` as a method of its print context, which holds the objects being printed. A module's `inspect`,
 * `stylize` and `sorted` are given strings only, with no receiver. The host's own call is given what it always was.
 * @module tests/vitests/suites/unified-wrapper/inspect-hook-caller-arguments
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import util from "node:util";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, afterEach, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const ROOT = makeTestTmpDirSync("inspect-hook-caller-arguments");
let rowCounter = 0;

/** Each node's source, and the member a deny names. */
const VAULT = {
	map: ['export default new Map([["SECRET", 1], ["b", 2]]);\n', "size"],
	set: ['export default new Set(["SECRET", "b"]);\n', "size"],
	url: ['export default new URL("https://example.com/SECRET?b=2");\n', "href"],
	obj: ['export default { pub: "SECRET", b: 2 };\n', "pub"],
	inst: ['class Kept {\n\tpub = "SECRET";\n\tb = 2;\n}\nexport default new Kept();\n', "pub"],
	fnv: ['const value = () => 1;\nvalue.pub = "SECRET";\nvalue.b = 2;\nexport default value;\n', "pub"]
};
const NODES = Object.keys(VAULT);

const READER = `import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

export default {
	ask(name, argument) {
		const got = [];
		const receivers = [];
		const passed = {
			inspect: [
				undefined,
				(value) => {
					got.push(value);
					return "";
				}
			],
			stylize: [
				{
					stylize(text, style) {
						got.push(text, style);
						if (this !== undefined) receivers.push(this);
						return text;
					}
				},
				util.inspect
			],
			sorted: [
				{
					sorted(first, second) {
						got.push(first, second);
						if (this !== undefined) receivers.push(this);
						return 0;
					}
				},
				util.inspect
			]
		};
		const [options, inspect] = passed[argument];
		const answer = self.vault[name][util.inspect.custom](2, options, inspect);
		return {
			kind: typeof answer,
			text: String(answer),
			objects: got.filter((value) => typeof value !== "string").map((value) => typeof value),
			receivers: receivers.length
		};
	}
};
`;

const RUNS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const ROWS = NODES.flatMap((node) => ["inspect", "stylize", "sorted"].map((argument) => [node, argument]));

describe.each(RUNS)("what a module passes a display hook ($mode/$runtime)", ({ mode, runtime }) => {
	let api;

	beforeAll(() => mkdirSync(ROOT, { recursive: true }));
	afterAll(() => rmSync(ROOT, { recursive: true, force: true }));
	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	/**
	 * Build an instance over the fixtures with every node loaded.
	 * @param {object[]} rules - The permission rules.
	 * @returns {Promise<void>}
	 */
	async function make(rules) {
		const base = join(ROOT, `row-${rowCounter++}`);
		mkdirSync(join(base, "vault"), { recursive: true });
		for (const [name, [source]] of Object.entries(VAULT)) writeFileSync(join(base, "vault", `${name}.mjs`), source);
		writeFileSync(join(base, "reader.mjs"), READER);
		api = await slothlet({ base, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules } });
		await api.reader;
		for (const name of NODES) await api.vault[name];
	}

	it.each(ROWS)("%s, %s: a module allowed to read is given strings only", async (node, argument) => {
		await make([]);
		const out = await api.reader.ask(node, argument);
		expect(out.kind).toBe("string");
		expect(out.objects).toEqual([]);
		expect(out.receivers).toBe(0);
	});

	it.each(ROWS)("%s, %s: a module denied a member is given strings only", async (node, argument) => {
		await make([{ caller: "reader.**", target: `vault.${node}.${VAULT[node][1]}`, effect: "deny" }]);
		const out = await api.reader.ask(node, argument);
		expect(out.kind).toBe("string");
		expect(out.objects).toEqual([]);
		expect(out.receivers).toBe(0);
	});

	it.each([
		["map", Map],
		["set", Set]
	])("%s: the host's own call is answered the value itself", async (node, kind) => {
		await make([]);
		const answer = api.vault[node][util.inspect.custom](2, {}, () => "");
		expect(answer).toBeInstanceOf(kind);
	});

	it("url: the host's own call is answered the string a URL's own hook answers", async () => {
		await make([]);
		const twin = new URL("https://example.com/SECRET?b=2")[util.inspect.custom](2, {}, () => "");
		expect(typeof twin).toBe("string");
		expect(api.vault.url[util.inspect.custom](2, {}, () => "")).toBe(twin);
	});
});
