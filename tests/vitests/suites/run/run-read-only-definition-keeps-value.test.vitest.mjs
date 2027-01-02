/**
 * @fileoverview A definition through a run's `self` that makes a member read-only and names no value leaves the member its
 * value, as on a plain object: an object, an object with functions, a class instance, a `Map`, a function or a number, held
 * by the root's `prototype` or by an object put on the api, whether the run has a tree of its own before the definition,
 * after it, or never. A module given a frozen root by the diagnostics reads its object members, and a getter that reads an
 * object put at `prototype` in a run with a tree of its own answers with what the object holds.
 * @module tests/vitests/suites/run/run-read-only-definition-keeps-value
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-read-only-definition-keeps-value");
const CONFIGS = [
	["eager", "async"],
	["eager", "live"],
	["lazy", "async"],
	["lazy", "live"]
];

/** A class whose instance is put on the api. */
class Counter {
	constructor() {
		this.seed = "value";
	}
}

const VALUES = {
	object: () => ({ seed: "value" }),
	"object with a function": () => ({ seed: "value", hello: () => "value" }),
	"class instance": () => new Counter(),
	map: () => new Map([["seed", "value"]]),
	function: () => () => "value",
	number: () => 5
};
const read = (held) => (held instanceof Map ? held.get("seed") : typeof held === "function" ? held() : (held?.seed ?? held));
const DEFINITIONS = { "read-only": { writable: false }, "read-only and fixed": { writable: false, configurable: false } };
const TREES = ["before the definition", "after the definition", "never"];

beforeAll(() => {
	mkdirSync(path.join(ROOT, "extra"), { recursive: true });
	writeFileSync(path.join(ROOT, "extra", "one.mjs"), "export const one = () => 1;\n");
	for (const runtime of ["async", "live"]) {
		mkdirSync(path.join(ROOT, runtime, "mod"), { recursive: true });
		writeFileSync(path.join(ROOT, runtime, "root.mjs"), `export default function root() { return "root"; }\n`);
		writeFileSync(
			path.join(ROOT, runtime, "mod", "view.mjs"),
			`import { self } from "@cldmv/slothlet/runtime/${runtime}";
const read = ${read};
export const prototype = () => read(self.prototype);
export const member = () => read(self.mod.box.w);
export const root = (key) => {
	const held = self.slothlet.diag.api()[key];
	return held.seed ?? held.hello();
};
export const getter = () => ({ get answer() { return self.prototype.hello(); } });
`
		);
	}
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

const load = (mode, runtime, options) => slothlet({ base: path.join(ROOT, runtime), mode, runtime, silent: true, ...options });
const addModule = (api) => api.slothlet.api.add("extra", path.join(ROOT, "extra"));

describe.each(CONFIGS)("%s %s", (mode, runtime) => {
	describe.each(Object.keys(VALUES))("%s", (kind) => {
		it.each(
			Object.keys(DEFINITIONS).flatMap((definition) => TREES.flatMap((tree) => [false, true].map((fixed) => [definition, tree, fixed])))
		)("a member made %s keeps it, the tree made %s (held fixed and writable: %s)", async (definition, tree, fixed) => {
			const make = () => Object.defineProperty({}, "w", { value: VALUES[kind](), writable: true, enumerable: true, configurable: !fixed });
			const plain = make();
			const made = Reflect.defineProperty(plain, "w", DEFINITIONS[definition]);
			const written = Reflect.set(plain, "w", 7);
			const value = read(plain.w);
			const api = await load(mode, runtime);
			try {
				await api.mod.view.member;
				api.mod.box = make();
				const seen = await api.slothlet.context.run.self({}, async (view) => {
					if (tree === TREES[0]) await addModule(api);
					const answer = { made: Reflect.defineProperty(view.mod.box, "w", DEFINITIONS[definition]) };
					if (tree === TREES[1]) await addModule(api);
					answer.host = read(view.mod.box.w);
					answer.described = read(Object.getOwnPropertyDescriptor(view.mod.box, "w").value);
					answer.module = await api.mod.view.member();
					answer.written = Reflect.set(view.mod.box, "w", 7);
					answer.after = read(view.mod.box.w);
					return answer;
				});
				expect(seen).toEqual({ made, host: value, described: value, module: value, written, after: value });
				expect(read(api.mod.box.w)).toBe(value);
			} finally {
				await api.shutdown();
			}
		});

		it.each(Object.keys(DEFINITIONS).flatMap((definition) => [false, true].map((first) => [definition, first])))(
			"the root's prototype made %s in a run with a tree of its own keeps it (described first: %s)",
			async (definition, first) => {
				const plain = function root() {};
				plain.prototype = VALUES[kind]();
				const made = Reflect.defineProperty(plain, "prototype", DEFINITIONS[definition]);
				const value = read(plain.prototype);
				const api = await load(mode, runtime);
				try {
					await api.mod.view.prototype;
					api.prototype = VALUES[kind]();
					const seen = await api.slothlet.context.run.self({}, async (view) => {
						await addModule(api);
						if (first) Object.getOwnPropertyDescriptor(view, "prototype");
						return {
							made: Reflect.defineProperty(view, "prototype", DEFINITIONS[definition]),
							host: read(view.prototype),
							described: read(Object.getOwnPropertyDescriptor(view, "prototype").value),
							module: await api.mod.view.prototype()
						};
					});
					expect(seen).toEqual({ made, host: value, described: value, module: value });
					expect(read(api.prototype)).toBe(value);
				} finally {
					await api.shutdown();
				}
			}
		);
	});

	it("a value the run wrote stays when the member is made read-only", async () => {
		const plain = { w: { seed: "first" } };
		plain.w = { seed: "second" };
		Reflect.defineProperty(plain, "w", { writable: false });
		const api = await load(mode, runtime);
		try {
			await api.mod.view.member;
			api.mod.box = { w: { seed: "first" } };
			const seen = await api.slothlet.context.run.self({}, async (view) => {
				view.mod.box.w = { seed: "second" };
				Reflect.defineProperty(view.mod.box, "w", { writable: false });
				const answer = [view.mod.box.w.seed];
				await addModule(api);
				return [...answer, view.mod.box.w.seed];
			});
			expect(seen).toEqual([plain.w.seed, plain.w.seed]);
			expect(api.mod.box.w.seed).toBe("first");
		} finally {
			await api.shutdown();
		}
	});

	it.each(["prototype", "held"])("a module reads the %s of a frozen root handed out by the diagnostics", async (key) => {
		const api = await load(mode, runtime, { diagnostics: true });
		try {
			await api.mod.view.root;
			api[key] = VALUES["object with a function"]();
			Object.freeze(api);
			expect(await api.mod.view.root(key)).toBe("value");
		} finally {
			await api.shutdown();
		}
	});

	it("a getter calls a function of an object put at the root's prototype, in a run with a tree of its own", async () => {
		const api = await load(mode, runtime, { permissions: { mode: "on", policy: "allow" } });
		try {
			await api.mod.view.getter;
			api.prototype = VALUES["object with a function"]();
			const held = await api.mod.view.getter();
			const answer = await api.slothlet.context.run({}, async () => {
				await addModule(api);
				return held.answer;
			});
			expect(answer).toBe("value");
		} finally {
			await api.shutdown();
		}
	});
});
