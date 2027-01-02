/**
 * @fileoverview A description of the root's `prototype` answers with the value only when the last check made for it
 * allowed the reader: the rules decide as they are when the value is handed over (docs/PERMISSIONS.md).
 * @module tests/vitests/suites/core/prototype-description-last-check
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "prototype-description-last-check");
const RUNTIMES = ["async", "live"];
const PLACES = {
	"outside a run": (api, ask) => ask(),
	"in a run": (api, ask) => api.slothlet.context.run({}, async () => ask()),
	"in a run with a tree of its own": (api, ask) =>
		api.slothlet.context.run({}, async () => {
			await api.slothlet.api.add("extra", path.join(ROOT, "extra"));
			return ask();
		})
};

beforeAll(() => {
	mkdirSync(path.join(ROOT, "extra"), { recursive: true });
	writeFileSync(path.join(ROOT, "extra", "one.mjs"), "export const one = () => 1;\n");
	for (const runtime of RUNTIMES) {
		mkdirSync(path.join(ROOT, runtime, "mod"), { recursive: true });
		writeFileSync(path.join(ROOT, runtime, "root.mjs"), `export default function root() { return "root"; }\n`);
		writeFileSync(
			path.join(ROOT, runtime, "mod", "view.mjs"),
			`import { self } from "@cldmv/slothlet/runtime/${runtime}";
export const described = () => {
	try {
		return Object.getOwnPropertyDescriptor(self, "prototype")?.value === undefined ? "no value" : "value";
	} catch (error) {
		return error?.code;
	}
};
`
		);
	}
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

describe.each(RUNTIMES)("eager %s", (runtime) => {
	describe.each(Object.keys(PLACES))("%s", (place) => {
		it.each(["the function's own prototype", "a number"])("%s is withheld once a check of the description refused it", async (kind) => {
			const handedOut = [];
			for (let from = 1; from <= 8; from++) {
				let asking = false;
				let checks = 0;
				const condition = () => asking && ++checks >= from;
				const permissions = {
					mode: "on",
					policy: "allow",
					rules: [
						{ caller: "mod.view.**", target: "**", effect: "deny", condition },
						{ caller: "mod.**", target: "mod.**", effect: "allow" }
					]
				};
				const api = await slothlet({ base: path.join(ROOT, runtime), mode: "eager", runtime, silent: true, permissions });
				try {
					if (kind === "a number") api.prototype = 4242;
					const view = await api.mod.view;
					const answer = await PLACES[place](api, async () => {
						asking = true;
						const got = await view.described();
						asking = false;
						return got;
					});
					if (checks >= from && answer === "value") handedOut.push(from);
				} finally {
					await api.shutdown();
				}
			}
			expect(handedOut).toEqual([]);
		});
	});
});
