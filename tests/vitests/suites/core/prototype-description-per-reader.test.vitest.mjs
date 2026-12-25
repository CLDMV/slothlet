/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/prototype-description-per-reader.test.vitest.mjs
 *	@Date: 2026-12-25T13:57:08-08:00 (1798235828)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T13:57:08-08:00 (1798235828)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A description of a function root's `prototype`, and of any member held fixed, is answered by the read of
 * the module asking: a refused read leaves the member out, withholds its value while it is writable and throws once it is
 * read-only, and what one reader is refused changes nothing another is told (docs/PERMISSIONS.md). Data at the root's
 * `prototype` is checked as a read of the member. A reader that may read it is answered as the plain function answers.
 * @module tests/vitests/suites/core/prototype-description-per-reader
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "prototype-description-per-reader");
const EXTRA = path.join(ROOT, "extra");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const ROOTS = {
	fn: "",
	number: "root.prototype = 5;\n",
	map: `root.prototype = new Map([["k", 1]]);\n`
};
const RUNTIMES = {
	async: "@cldmv/slothlet/runtime/async",
	live: "@cldmv/slothlet/runtime/live",
	default: "@cldmv/slothlet/runtime"
};
const DENY = {
	mode: "on",
	policy: "allow",
	rules: [
		{ caller: "mod.den", target: "**", effect: "deny" },
		{ caller: "mod.den.**", target: "**", effect: "deny" },
		{ caller: "mod.**", target: "mod.**", effect: "allow" }
	]
};

beforeAll(() => {
	mkdirSync(EXTRA, { recursive: true });
	writeFileSync(path.join(EXTRA, "leaf.mjs"), `export const leaf = () => 1;\n`);
	for (const [kind, extra] of Object.entries(ROOTS)) {
		for (const [runtime, specifier] of Object.entries(RUNTIMES)) {
			const dir = path.join(ROOT, `${kind}-${runtime}`);
			mkdirSync(path.join(dir, "mod"), { recursive: true });
			writeFileSync(path.join(dir, "root.mjs"), `export default function root() { return "root"; }\nexport const secret = "S3";\n${extra}`);
			for (const name of ["den", "ok"]) {
				writeFileSync(
					path.join(dir, "mod", `${name}.mjs`),
					`import { self } from "${specifier}";
const R = (f) => { try { return f(); } catch (error) { return error?.code ?? error?.name; } };
export const describe = (key) => R(() => Object.getOwnPropertyDescriptor(self, key));
export const read = (key) => R(() => self[key]);
export const later = new Promise((resolve) => setTimeout(() => resolve(describe("prototype")), 0));
`
				);
			}
		}
	}
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

/**
 * Where a row's calls are made. The function gets what its module calls go through: the run's own view, or the api.
 */
const PLACES = {
	"a run": (api, fn) => api.slothlet.context.run({}, () => fn(api)),
	"a nested run": (api, fn) => api.slothlet.context.run({}, () => api.slothlet.context.run({}, () => fn(api))),
	"a run through its own view": (api, fn) => api.slothlet.context.run.self({}, (view) => fn(view))
};
const OWN_TREE_VIEW = (api, fn) =>
	api.slothlet.context.run.self({}, async (view) => {
		await api.slothlet.api.add("extra", EXTRA);
		return fn(view);
	});

/**
 * Run a row on an instance of its own.
 */
const withApi = async ({ mode, runtime }, kind, permissions, row) => {
	const api = await slothlet({ base: path.join(ROOT, `${kind}-${runtime}`), mode, runtime, silent: true, permissions });
	try {
		return await row(api);
	} finally {
		await api.shutdown();
	}
};

/** The plain function a module that may read is answered like. */
const plain = () => function twin() {};
const attributes = ({ writable, enumerable, configurable }) => ({ writable, enumerable, configurable });

describe.each(CONFIGS)("$mode $runtime", (config) => {
	describe.each(Object.keys(PLACES))("in %s", (place) => {
		const inside = PLACES[place];

		it("a member of the frozen root is refused to a denied module and described to an allowed one", async () => {
			await withApi(config, "fn", DENY, (api) =>
				inside(api, async (target) => {
					Object.freeze(api);
					expect(await target.mod.den.describe("secret")).toBe("PERMISSION_DENIED");
					expect((await target.mod.ok.describe("secret")).value).toBe("S3");
				})
			);
		});

		it("a read-only prototype is read by an allowed module after a denied one asked for its description", async () => {
			await withApi(config, "fn", DENY, (api) => {
				api.prototype = 5;
				Object.defineProperty(api, "prototype", { writable: false });
				return inside(api, async (target) => {
					await target.mod.den.describe("prototype");
					expect(await target.mod.ok.read("prototype")).toBe(5);
				});
			});
		});

		it("a denied module's description of a read-only prototype is refused", async () => {
			await withApi(config, "fn", DENY, (api) => {
				api.prototype = 5;
				Object.defineProperty(api, "prototype", { writable: false });
				return inside(api, async (target) => {
					expect(await target.mod.den.describe("prototype")).toBe("PERMISSION_DENIED");
				});
			});
		});

		it.each([
			["number", (value) => value, 5],
			["map", (value) => value.get("k"), 1]
		])("the %s the run started on is refused to a denied module after the host puts another", async (kind, of, started) => {
			await withApi(config, kind, DENY, (api) =>
				inside(api, async (target) => {
					api.prototype = [1, 2];
					expect(await target.mod.den.read("prototype")).toBe("PERMISSION_DENIED");
					expect(of(await target.mod.ok.read("prototype"))).toBe(started);
				})
			);
		});

		it("a read-only prototype is left out of a denied module's description", async () => {
			await withApi(config, "fn", DENY, (api) => {
				Object.defineProperty(api, "prototype", { writable: false });
				return inside(api, async (target) => {
					expect(await target.mod.den.describe("prototype")).toBe(undefined);
					expect(typeof (await target.mod.ok.describe("prototype")).value).toBe("object");
				});
			});
		});
	});

	it.each([
		["number", (value) => value, 5],
		["map", (value) => value.get("k"), 1]
	])("a %s at the root's prototype is refused to a denied module outside a run", async (kind, of, held) => {
		await withApi(config, kind, DENY, async (api) => {
			expect(await api.mod.den.read("prototype")).toBe("PERMISSION_DENIED");
			expect(of(await api.mod.ok.read("prototype"))).toBe(held);
		});
	});

	it("a run's view made read-only after a description answers as a plain function", async () => {
		await withApi(config, "fn", undefined, (api) =>
			OWN_TREE_VIEW(api, (view) => {
				const twin = plain();
				const answers = (holder) => {
					Object.getOwnPropertyDescriptor(holder, "prototype");
					const made = Reflect.defineProperty(holder, "prototype", { writable: false });
					return [made, attributes(Object.getOwnPropertyDescriptor(holder, "prototype"))];
				};
				expect(answers(view)).toEqual(answers(twin));
			})
		);
	});

	it("a run's view takes a fixed definition of its prototype as a plain function does", async () => {
		await withApi(config, "fn", undefined, (api) =>
			OWN_TREE_VIEW(api, (view) => {
				const answers = (holder) => {
					const made = Reflect.defineProperty(holder, "prototype", {
						value: 1,
						writable: false,
						enumerable: false,
						configurable: false
					});
					return [made, holder.prototype, Object.getOwnPropertyDescriptor(holder, "prototype")];
				};
				expect(answers(view)).toEqual(answers(plain()));
			})
		);
	});
});

describe.each(["async", "default"])("a description made by a timer a file started as it loaded (%s runtime)", (runtime) => {
	it("answers the function's own prototype", async () => {
		const api = await slothlet({ base: path.join(ROOT, `fn-${runtime}`), mode: "eager", runtime: "async", silent: true });
		try {
			const described = await api.mod.ok.later;
			expect(attributes(described)).toEqual({ writable: true, enumerable: false, configurable: false });
			expect(described.value).toBe(api.prototype);
		} finally {
			await api.shutdown();
		}
	});
});
