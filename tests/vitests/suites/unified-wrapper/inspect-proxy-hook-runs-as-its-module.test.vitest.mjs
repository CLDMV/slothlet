/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/inspect-proxy-hook-runs-as-its-module.test.vitest.mjs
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
 * @fileoverview The print hook of a module's own Proxy runs as its module when the host prints the node.
 *
 * The host prints a node whose value is the module's own Proxy, and the print finds a hook on the Proxy's target.
 * That hook is code the module wrote, run by the host: it reads `self` as its definer
 * (docs/PERMISSIONS.md, "A script of the host's own has no definer and gets no `self`"), so a member the module may
 * read is read and one it is denied is refused. Under `attribution: "fast"` with `provenance: false` nothing says who
 * wrote it, and run by the host it has no `self`.
 * @module tests/vitests/suites/unified-wrapper/inspect-proxy-hook-runs-as-its-module
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import util from "node:util";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, afterEach, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const ROOT = makeTestTmpDirSync("inspect-proxy-hook-maker");
let rowCounter = 0;

/** The hook every shape carries: what its own reads of the two modules give. */
const HOOK = `import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

const read = (name) => {
	try {
		return self[name].name;
	} catch (error) {
		return error?.code ?? "threw";
	}
};
const hook = () => \`open=\${read("open")} denied=\${read("denied")}\`;
`;

/** The module's own Proxy in each shape the print finds a hook in. */
const SHAPES = {
	object: "export default new Proxy({ [util.inspect.custom]: hook }, {});\n",
	array: "export default new Proxy(Object.assign([1], { [util.inspect.custom]: hook }), {});\n",
	named: "export default new Proxy({ [util.inspect.custom]: hook }, {});\nexport const log = 5;\n",
	nested: "export default new Proxy({ n: { [util.inspect.custom]: hook } }, {});\n"
};

const DENY = [{ caller: "hooks.**", target: "denied.**", effect: "deny" }];

/**
 * Write a row's own copy of the fixture, so the modules its instance loads are objects no other row reads.
 * @returns {string} The row's base folder.
 */
function makeBase() {
	const base = join(ROOT, `row-${rowCounter++}`);
	mkdirSync(join(base, "hooks"), { recursive: true });
	for (const [shape, source] of Object.entries(SHAPES)) writeFileSync(join(base, "hooks", `${shape}.mjs`), HOOK + source);
	writeFileSync(join(base, "hooks", "bare.mjs"), "export default new Proxy({ a: 1 }, {});\n");
	writeFileSync(join(base, "open.mjs"), 'export default { name: "open" };\n');
	writeFileSync(join(base, "denied.mjs"), 'export default { name: "denied" };\n');
	writeFileSync(join(base, "waiter.mjs"), 'export default {\n\tasync hold(gate) {\n\t\tawait gate;\n\t\treturn "released";\n\t}\n};\n');
	return base;
}

afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

const BOOLS = [true, false];
const CELLS = ["precise", "fast"].flatMap((attribution) =>
	BOOLS.flatMap((capture) =>
		BOOLS.flatMap((provenance) =>
			["async", "live"].flatMap((runtime) => ["eager", "lazy"].map((mode) => ({ attribution, capture, provenance, runtime, mode })))
		)
	)
);

/**
 * Whether the docs give an answer for a cell's print from a place.
 * @param {object} cell - The settings.
 * @param {string} place - "outside" or "inside" a run.
 * @returns {boolean} False for the cell the docs leave open.
 */
function documented({ attribution, capture, provenance }, place) {
	// "fast" with capture off and provenance on, printed outside a run.
	return !(attribution === "fast" && !capture && provenance && place === "outside");
}

describe.each(CELLS)(
	"the print hook of a module's own Proxy $attribution capture=$capture provenance=$provenance $runtime/$mode",
	({ attribution, capture, provenance, runtime, mode }) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		async function make() {
			api = await slothlet({
				base: makeBase(),
				runtime,
				mode,
				silent: true,
				permissions: { mode: "on", policy: "allow", rules: DENY, caller: { attribution, capture, provenance } }
			});
			for (const shape of Object.keys(SHAPES)) await api.hooks[shape];
			return api;
		}

		for (const shape of Object.keys(SHAPES)) {
			for (const place of ["outside", "inside"]) {
				if (!documented({ attribution, capture, provenance }, place)) continue;
				it(`${shape}, printed ${place} a run`, async () => {
					await make();
					const print = () => util.inspect(api.hooks[shape], { breakLength: 200 });
					const run = () => (place === "outside" ? print() : api.slothlet.context.run({}, print));
					if (attribution === "fast" && !provenance) {
						if (place === "outside") {
							expect(await run()).toContain("open=CONTEXT_NOT_ACTIVE_SELF denied=CONTEXT_NOT_ACTIVE_SELF");
						} else {
							expect(await run()).toContain("open=open denied=denied");
						}
						return;
					}
					expect(await run()).toContain("open=open denied=PERMISSION_DENIED");
				});
			}

			if (runtime === "live" && attribution === "precise" && capture && provenance) {
				it(`${shape}, printed outside a run with another call suspended`, async () => {
					await make();
					let release;
					const held = api.waiter.hold(new Promise((resolve) => (release = resolve)));
					try {
						expect(util.inspect(api.hooks[shape], { breakLength: 200 })).toContain("open=open denied=PERMISSION_DENIED");
					} finally {
						release();
						await held;
					}
				});
			}
		}
	}
);

describe.each(CELLS.filter((cell) => cell.attribution === "precise"))(
	"the host's own print hook on a module's own Proxy capture=$capture provenance=$provenance $runtime/$mode",
	({ capture, provenance, runtime, mode }) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		for (const place of ["outside", "inside"]) {
			it(`runs as the host, printed ${place} a run`, async () => {
				api = await slothlet({
					base: makeBase(),
					runtime,
					mode,
					silent: true,
					permissions: { mode: "on", policy: "allow", rules: DENY, caller: { capture, provenance } }
				});
				await api.hooks.bare;
				api.hooks.bare[util.inspect.custom] = () => `host reads ${api.denied.name}`;
				const print = () => util.inspect(api.hooks.bare, { breakLength: 200 });
				expect(await (place === "outside" ? print() : api.slothlet.context.run({}, print))).toContain("host reads denied");
			});
		}
	}
);
