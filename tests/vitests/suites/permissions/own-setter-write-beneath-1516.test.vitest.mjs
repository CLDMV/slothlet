/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/own-setter-write-beneath-1516.test.vitest.mjs
 *	@Date: 2026-12-23T15:11:15-08:00 (1798067475)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T17:06:58-08:00 (1798074418)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a setter of a node writes beneath that node, where another module mounted a node (#1516).
 *
 * @description
 * Fixture `tmp/own-setter-write-beneath-1516`:
 * - `api/cfg.mjs` is a file of the api's base folder, so its module holds the whole tree by the registry's ownership
 *   rule. Its node `obj` has a data member `store`, a setter `own` that writes `this.store`, and a setter `body` whose
 *   body writes `this.plug.st.val`, a node another module mounted beneath `cfg.obj` (`plug/st.mjs`).
 * - A rule denies every write under `cfg.**`, or under `cfg.obj.plug.**`.
 * - The host writes `own` and `body`. `own` lands. `body` is the module's own code writing a node the module only holds
 *   because it holds the whole tree: it is refused, and the mounted node keeps its value.
 * - A setter the host defines on `cfg.obj` is the host's own code, and the host may write the mounted node directly, so
 *   what such a setter writes beneath the node lands. A node elsewhere is not the setter's: a write to it is refused.
 * - Where the setter's node belongs to a module mounted with `api.add` (`data`), that module holds only what it mounted,
 *   so a node another module mounted beneath its node is not its own: the write is refused with `LOOSE_SET_NOT_OWNED`,
 *   and the mounted node keeps its value.
 *
 * @module tests/vitests/suites/permissions/own-setter-write-beneath-1516
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "own-setter-write-beneath-1516");
const BASE = path.join(ROOT, "api");
const PLUG = path.join(ROOT, "plug");
const DATA = path.join(ROOT, "data");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const dir of [BASE, PLUG, DATA]) mkdirSync(dir, { recursive: true });
	writeFileSync(path.join(BASE, "math.mjs"), "export function add(a, b) {\n\treturn a + b;\n}\n");
	writeFileSync(
		path.join(BASE, "cfg.mjs"),
		`export const obj = {
	store: 1,
	set own(v) {
		this.store = v;
	},
	set body(v) {
		this.plug.st.val = v;
	}
};
export function ping() {
	return 1;
}
`
	);
	writeFileSync(path.join(PLUG, "st.mjs"), "export const val = 0;\n");
	writeFileSync(path.join(DATA, "data.mjs"), "export const obj = { store: 1 };\nexport function ping() {\n\treturn 1;\n}\n");
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

/**
 * What a check gave, or the code of what it threw.
 * @param {function(): *} fn - The check.
 * @returns {string} `"ok"`, or the code of what it threw.
 */
function codeOf(fn) {
	try {
		fn();
		return "ok";
	} catch (error) {
		return error?.code ?? error?.message;
	}
}

const RULES = [
	["a deny on the setter's own path", [{ caller: "**", target: "cfg.**:write", effect: "deny" }]],
	["a deny on the mounted path", [{ caller: "**", target: "cfg.obj.plug.**:write", effect: "deny" }]]
];

const CONFIGS = [
	["async", "eager", "precise"],
	["async", "lazy", "precise"],
	["live", "eager", "precise"],
	["live", "lazy", "precise"],
	["async", "eager", "fast"],
	["async", "lazy", "fast"],
	["live", "eager", "fast"],
	["live", "lazy", "fast"]
];

describe.each(CONFIGS)("a setter writing a node mounted beneath its own %s/%s/%s", (runtime, mode, attribution) => {
	let api;
	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	/**
	 * Build an instance with the given rules, mount the node beneath `cfg.obj` and the data module.
	 * @param {Array<object>} rules - The permission rules.
	 * @returns {Promise<object>} The instance.
	 */
	async function make(rules) {
		api = await slothlet({
			base: BASE,
			runtime,
			mode,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules, caller: { attribution } }
		});
		await api.cfg.ping();
		await api.cfg.obj;
		await api.slothlet.api.add("cfg.obj.plug", PLUG);
		await api.cfg.obj.plug.st;
		await api.slothlet.api.add("data", DATA);
		await api.data.ping();
		return api;
	}

	const PLACES = [
		["plain", (write) => write(api)],
		["run", (write) => api.slothlet.context.run.self({}, (view) => write(view))],
		["nested", (write) => api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, (view) => write(view)))]
	];

	describe.each(PLACES)("%s", (_where, from) => {
		describe.each(RULES)("under %s", (_name, rules) => {
			it("a setter of the module's whose body writes the mounted node is refused, and the setter that writes its own member lands", async () => {
				await make(rules);
				const seen = await from((view) => {
					const own = codeOf(() => (view.cfg.obj.own = 5));
					const body = codeOf(() => (view.cfg.obj.body = 6));
					return { own, body, store: view.cfg.obj.store, val: view.cfg.obj.plug.st.val };
				});
				expect(seen).toEqual({
					own: "ok",
					body: "PERMISSION_DENIED",
					store: 5,
					val: 0
				});
			});

			it("a setter the host defined writes the mounted node as the host does, and not a node elsewhere", async () => {
				await make(rules.concat([{ caller: "**", target: "data.**:write", effect: "deny" }]));
				Object.defineProperty(api.cfg.obj, "beneath", {
					set(v) {
						this.plug.st.val = v;
					},
					configurable: true
				});
				Object.defineProperty(api.cfg.obj, "elsewhere", {
					set(v) {
						api.data.obj.store = v;
					},
					configurable: true
				});
				const seen = await from((view) => {
					const beneath = codeOf(() => (view.cfg.obj.beneath = 7));
					const elsewhere = codeOf(() => (view.cfg.obj.elsewhere = 8));
					return { beneath, elsewhere, val: view.cfg.obj.plug.st.val, other: view.data.obj.store };
				});
				expect(seen).toEqual({
					beneath: "ok",
					elsewhere: "PERMISSION_DENIED",
					val: 7,
					other: 1
				});
			});

			it("a setter the host defined on the node of a module mounted with api.add is not let write a node another module mounted beneath it", async () => {
				await make(rules.concat([{ caller: "**", target: "data.**:write", effect: "deny" }]));
				await api.slothlet.api.add("data.obj.plug", PLUG);
				await api.data.obj.plug.st;
				Object.defineProperty(api.data.obj, "beneath", {
					set(v) {
						this.plug.st.val = v;
					},
					configurable: true
				});
				const seen = await from((view) => ({
					beneath: codeOf(() => (view.data.obj.beneath = 7)),
					val: view.data.obj.plug.st.val
				}));
				expect(seen).toEqual({ beneath: "LOOSE_SET_NOT_OWNED", val: 0 });
			});
		});
	});
});
