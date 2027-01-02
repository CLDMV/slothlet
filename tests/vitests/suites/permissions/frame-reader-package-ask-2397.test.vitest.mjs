/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/frame-reader-package-ask-2397.test.vitest.mjs
 *	@Date: 2026-12-23T00:00:00-08:00 (1798012800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T00:00:00-08:00 (1798012800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A package asking a node's inspect hook for a module is answered as that module is (#2397).
 *
 * A function a module handed out, and the print hook of a module's own Proxy, run by the host, call a package that asks
 * a denied node's hook. The ask is the module's: nothing of the node comes back.
 * @module tests/vitests/suites/permissions/frame-reader-package-ask-2397
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import util from "node:util";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it, expect, afterEach, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const ROOT = makeTestTmpDirSync("frame-reader-package-ask-2397");
let rowCounter = 0;

/** A package's own code: it asks the node's hook and hands on what it was given. */
const PACKAGE = `import util from "node:util";
export const ask = (node) => node[util.inspect.custom](4, {}, (value) => value);
`;

const VAULT = {
	plain: 'export default { pub: "SECRET", fn() { return "CALLED"; } };\n',
	inst: 'class Kept {\n\tpub = "SECRET";\n\tfn() {\n\t\treturn "CALLED";\n\t}\n}\nexport default new Kept();\n'
};

const ASK = `import util from "node:util";
import * as shared from "shared2397ask";
import { self } from "@cldmv/slothlet/runtime";

function ask() {
	const kind = globalThis.__kind2397ask;
	let got;
	try {
		got = shared.ask(self.vault[kind]);
	} catch (error) {
		got = error?.code ?? "threw";
	}
	globalThis.__got2397ask = got;
	return "ASKED";
}
`;
const HANDED = `${ASK}
export default {
	handOut() {
		return () => ask();
	}
};
`;
const OWN_PROXY = `${ASK}
export default new Proxy({ [util.inspect.custom]: () => ask() }, {});
`;

const DENY = [{ caller: "**", target: "vault.**", effect: "deny" }];

afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

describe.each(["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime }))))(
	"a package's ask for a module ($mode/$runtime)",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = null;
			delete globalThis.__kind2397ask;
			delete globalThis.__got2397ask;
		});

		async function make(kind) {
			const dir = join(ROOT, `row-${rowCounter++}`);
			const write = (path, source) => {
				mkdirSync(dirname(join(dir, path)), { recursive: true });
				writeFileSync(join(dir, path), source);
			};
			write("node_modules/shared2397ask/package.json", '{"name":"shared2397ask","version":"1.0.0","type":"module","exports":"./index.mjs"}');
			write("node_modules/shared2397ask/index.mjs", PACKAGE);
			for (const [name, source] of Object.entries(VAULT)) write(`api/vault/${name}.mjs`, source);
			write("api/handed.mjs", HANDED);
			write("api/own.mjs", OWN_PROXY);
			globalThis.__kind2397ask = kind;
			api = await slothlet({
				base: join(dir, "api"),
				mode,
				runtime,
				silent: true,
				permissions: { mode: "on", policy: "allow", rules: DENY, caller: { capture: true } }
			});
			await api.vault[kind];
			await api.handed;
			await api.own;
		}

		/**
		 * Nothing of the node may come back: a refusal, or text that shows none of it.
		 * @returns {void}
		 */
		function expectNothing() {
			const got = globalThis.__got2397ask;
			expect(got, "the package asked").toBeDefined();
			expect(typeof got, "no object is handed back").toBe("string");
			expect(got).not.toContain("SECRET");
			expect(got).not.toContain("CALLED");
		}

		for (const kind of Object.keys(VAULT)) {
			it(`${kind}: inside a function the module handed out`, async () => {
				await make(kind);
				const handed = await api.handed.handOut();
				await handed();
				expectNothing();
			});

			it(`${kind}: inside the print hook of the module's own Proxy`, async () => {
				await make(kind);
				util.inspect(api.own);
				expectNothing();
			});
		}
	}
);
