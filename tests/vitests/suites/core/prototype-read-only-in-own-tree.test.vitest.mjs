/**
 * @fileoverview The root's `prototype` stays readable to every reader when a definition through the `self` of a run with a
 * tree of its own names it read-only or gives it its own value, as a plain function's does, and so does an object member
 * of an object put on the api.
 * @module tests/vitests/suites/core/prototype-read-only-in-own-tree
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "prototype-read-only-in-own-tree");
const RUNTIMES = ["async", "live"];
const READ_ONLY = { writable: false, configurable: false };
const describeIt = (target) => Object.getOwnPropertyDescriptor(target, "prototype");

beforeAll(() => {
	mkdirSync(path.join(ROOT, "extra"), { recursive: true });
	writeFileSync(path.join(ROOT, "extra", "one.mjs"), "export const one = () => 1;\n");
	for (const runtime of RUNTIMES) {
		mkdirSync(path.join(ROOT, runtime, "mod"), { recursive: true });
		writeFileSync(path.join(ROOT, runtime, "root.mjs"), `export default function root() { return "root"; }\n`);
		writeFileSync(
			path.join(ROOT, runtime, "mod", "view.mjs"),
			`import { self } from "@cldmv/slothlet/runtime/${runtime}";\nexport const seed = () => self.prototype.seed ?? self.prototype;\n`
		);
	}
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

/**
 * Run `change` on the `self` of a run with a tree of its own, and read the member as the host and as a module after it.
 * @param {string} runtime - The runtime.
 * @param {*} value - What the root's `prototype` is set to before the run.
 * @param {function(object): *} change - The change.
 * @returns {Promise<{made: *, host: *, module: *, outside: *}>} What the change answered, and what each reads.
 */
async function after(runtime, value, change) {
	const api = await slothlet({ base: path.join(ROOT, runtime), mode: "eager", runtime, silent: true });
	try {
		api.prototype = value;
		const seen = await api.slothlet.context.run.self({}, async (view) => {
			await api.slothlet.api.add("extra", path.join(ROOT, "extra"));
			return { made: change(view), host: view.prototype.seed ?? view.prototype, module: await api.mod.view.seed() };
		});
		return { ...seen, outside: api.prototype.seed ?? api.prototype };
	} finally {
		await api.shutdown();
	}
}

describe.each(RUNTIMES)("eager %s", (runtime) => {
	it.each([false, true])("an object put there is made read-only, as a plain function's is (described first: %s)", async (first) => {
		const plain = function root() {};
		plain.prototype = { seed: "value" };
		const made = Reflect.defineProperty(plain, "prototype", READ_ONLY);
		const seen = await after(runtime, { seed: "value" }, (view) => {
			if (first) describeIt(view);
			return Reflect.defineProperty(view, "prototype", READ_ONLY);
		});
		expect(seen).toEqual({ made, host: plain.prototype.seed, module: plain.prototype.seed, outside: "value" });
	});

	it("a number put there is made read-only, as a plain function's is", async () => {
		const plain = function root() {};
		plain.prototype = 5;
		const made = Reflect.defineProperty(plain, "prototype", READ_ONLY);
		const seen = await after(runtime, 5, (view) => Reflect.defineProperty(view, "prototype", READ_ONLY));
		expect(seen).toEqual({ made, host: plain.prototype, module: plain.prototype, outside: 5 });
	});

	it.each([
		["it is defined with its own description", (target) => Reflect.defineProperty(target, "prototype", describeIt(target))],
		["the root is frozen", (target) => Object.isFrozen(Object.freeze(target))]
	])("an object put there keeps its value after %s, as a plain function's does", async (_, change) => {
		const plain = function root() {};
		plain.prototype = { seed: "value" };
		const made = change(plain);
		const seen = await after(runtime, { seed: "value" }, change);
		expect(seen).toEqual({ made, host: plain.prototype.seed, module: plain.prototype.seed, outside: "value" });
	});

	it("an object member of an object made read-only and fixed keeps its value, as a plain object's does", async () => {
		const plain = { w: { seed: "value" } };
		const made = Reflect.defineProperty(plain, "w", READ_ONLY);
		const api = await slothlet({ base: path.join(ROOT, runtime), mode: "eager", runtime, silent: true });
		try {
			api.mod.box = { w: { seed: "value" } };
			const seen = await api.slothlet.context.run.self({}, async (view) => {
				await api.slothlet.api.add("extra", path.join(ROOT, "extra"));
				const own = Reflect.defineProperty(view.mod.box, "w", READ_ONLY);
				return { made: own, read: view.mod.box.w.seed, described: Object.getOwnPropertyDescriptor(view.mod.box, "w").value.seed };
			});
			expect(seen).toEqual({ made, read: plain.w.seed, described: plain.w.seed });
			expect(api.mod.box.w.seed).toBe("value");
		} finally {
			await api.shutdown();
		}
	});
});
