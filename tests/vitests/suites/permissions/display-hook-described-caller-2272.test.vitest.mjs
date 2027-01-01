/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/display-hook-described-caller-2272.test.vitest.mjs
 *	@Date: 2026-12-27T20:32:30-08:00 (1798432350)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:45:38-08:00 (1798825538)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A display hook taken from a node's description answers by who asks (#2272).
 *
 * The host is given what the hook shows as a value. A module is answered text. The rows take the hook from the
 * description of open and sealed nodes, with the rules on, off and with no permissions.
 * @module tests/vitests/suites/permissions/display-hook-described-caller-2272
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import util from "node:util";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, afterEach, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const ROOT = makeTestTmpDirSync("display-hook-described-caller-2272");
let rowDir = null;
let rowCounter = 0;

const HOOK = util.inspect.custom;
const NODES = ["px", "inst", "obj", "fnv"];

const VALUE = 'const value = { pub: "SECRET", fn() { return 1; } };\n';
const VAULT = {
	px: `${VALUE}export default new Proxy(value, {});\n`,
	inst: 'class Kept {\n\tpub = "SECRET";\n\tfn() {\n\t\treturn 1;\n\t}\n}\nexport default new Kept();\n',
	obj: `${VALUE}export default value;\n`,
	fnv: 'const value = () => 1;\nvalue.pub = "SECRET";\nexport default value;\n',
	map: 'export default new Map([["pub", "SECRET"]]);\n'
};

const TAKER = `import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

export default {
	ask(name) {
		const hook = Object.getOwnPropertyDescriptor(self.vault[name], util.inspect.custom).value;
		const answer = hook.call(self.vault[name], 2, {}, util.inspect);
		return { kind: typeof answer, text: String(answer) };
	}
};
`;

beforeAll(() => mkdirSync(ROOT, { recursive: true }));
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

const SETTINGS = ["none", "off", "precise"];
const CLOSES = ["open", "sealed"];
const ROWS = ["async", "live"].flatMap((runtime) =>
	["eager", "lazy"].flatMap((mode) => SETTINGS.flatMap((setting) => CLOSES.map((close) => ({ runtime, mode, setting, close }))))
);

describe.each(ROWS)("a described display hook as $runtime/$mode, rules $setting, $close node", ({ runtime, mode, setting, close }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
		if (rowDir !== null) rmSync(rowDir, { recursive: true, force: true });
		rowDir = null;
	});

	/**
	 * Build a row's instance, every node loaded and closed as the row says.
	 * @returns {Promise<void>} Resolves when built.
	 */
	async function make() {
		rowDir = join(ROOT, `row-${rowCounter++}`);
		mkdirSync(join(rowDir, "vault"), { recursive: true });
		for (const [name, source] of Object.entries(VAULT)) writeFileSync(join(rowDir, "vault", `${name}.mjs`), source);
		writeFileSync(join(rowDir, "taker.mjs"), TAKER);
		const options = { base: rowDir, runtime, mode, silent: true, api: { mutations: { freeze: true } } };
		if (setting === "off") options.permissions = { mode: "off" };
		else if (setting === "precise") options.permissions = { mode: "on", policy: "allow", rules: [] };
		api = await slothlet(options);
		for (const name of Object.keys(VAULT)) {
			await api.vault[name];
			util.inspect(api.vault[name]);
			if (close === "sealed") Object.seal(api.vault[name]);
		}
	}

	/**
	 * The hook the host takes from a node's description, called directly and by a promise.
	 * @param {string} name - The node.
	 * @returns {Promise<Array<*>>} The answers.
	 */
	async function hostAnswers(name) {
		const hook = Object.getOwnPropertyDescriptor(api.vault[name], HOOK).value;
		return [
			hook.call(api.vault[name], 2, {}, util.inspect),
			await Promise.resolve(2).then(hook.bind(api.vault[name], 2, {}, util.inspect))
		];
	}

	it("answers the host with the value", async () => {
		await make();
		// A sealed node describes no hook to the host, so there is none for the host to take.
		if (close === "sealed") {
			for (const name of Object.keys(VAULT)) expect(Object.getOwnPropertyDescriptor(api.vault[name], HOOK), name).toBeUndefined();
			return;
		}
		for (const name of NODES) {
			for (const answer of await hostAnswers(name)) {
				expect(typeof answer, name).not.toBe("string");
				expect(answer.pub, name).toBe("SECRET");
			}
		}
		// A Map shows as the text of its entries, to the host too.
		for (const answer of await hostAnswers("map")) expect(util.inspect(answer), "map").toContain("SECRET");
	});

	it("answers a module with text", async () => {
		await make();
		for (const name of NODES) {
			const answer = await api.taker.ask(name);
			expect(answer.kind, name).toBe("string");
			expect(answer.text, name).toContain("SECRET");
		}
	});
});
