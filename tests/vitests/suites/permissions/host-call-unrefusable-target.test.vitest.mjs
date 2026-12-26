/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/host-call-unrefusable-target.test.vitest.mjs
 *	@Date: 2026-12-20T13:07:35-08:00 (1797800855)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T14:58:34-08:00 (1797807514)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A call the host makes into a leaf no rule can keep from any module costs no stack read, and every change of the
 * rules, the modules or the instances that could make a rule apply brings the read back (#1524).
 *
 * @description
 * A leaf that no deny, no conditional rule and no `requires` can keep from a module (with a deny policy: one an unconditional `**`
 * allow opens to every module) is called by the host without reading the stack: nobody could be refused. The answers stay those
 * of a call that reads: a module's raw function the host calls is refused wherever a rule now names it, whether the rule was added
 * at run time, is conditional, comes from a mounted module's manifest or is held in a run's own copy; a removed module's raw
 * function is refused whatever the rules say; and two instances keep their answers apart. A leaf that returns a primitive and asks
 * `metadata.caller()` later, from a timer, after a raw function of a module called it, gets null.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import slothlet from "@cldmv/slothlet";
import { stackReadCount } from "#helpers/stack-read";

const ROOT = path.join(process.cwd(), "tmp", "host-call-unrefusable-target");
const MODULES = ["guest", "other", "late", "extra"];
const LEAVES = {
	leaf: ["export default function leaf() {", '\treturn "ok";', "}"],
	obj: ["export default function obj() {", "\treturn { n: 1 };", "}"],
	take: ["export default function take(value) {", '\treturn String(value?.k ?? "none");', "}"],
	who: [
		'import { self } from "@cldmv/slothlet/runtime";',
		"export default function who() {",
		'\treturn self.slothlet.metadata.caller()?.path?.join(".") ?? null;',
		"}"
	],
	after: [
		'import { self } from "@cldmv/slothlet/runtime";',
		"export default async function after() {",
		"\tawait Promise.resolve();",
		'\treturn self.slothlet.metadata.caller()?.path?.join(".") ?? null;',
		"}"
	],
	timer: [
		'import { self } from "@cldmv/slothlet/runtime";',
		"export default function ask() {",
		"\tsetTimeout(() => {",
		'\t\tglobalThis[Symbol.for("host-call-unrefusable-target.answer")](self.slothlet.metadata.caller()?.path?.join(".") ?? null);',
		"\t});",
		"\treturn 1;",
		"}"
	]
};

/**
 * Write a fixture file, creating its folder.
 * @param {string} file - Path below the fixture root.
 * @param {string[]} lines - File contents, one line each.
 * @returns {void}
 */
function write(file, lines) {
	const target = path.join(ROOT, file);
	mkdirSync(path.dirname(target), { recursive: true });
	writeFileSync(target, lines.join("\n") + "\n");
}

/**
 * Each module's file as the host imports it itself, before the module is mounted: the function in it is the module's raw code.
 * @type {Record<string, {run: function(Function): *}>}
 */
const plains = {};

beforeAll(async () => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const [name, lines] of Object.entries(LEAVES)) {
		write(`api/probe/${name}.mjs`, ["/**", " * A leaf of the fixture.", " * @returns {*} Its answer.", " */", ...lines]);
		// The same leaf under a path a rule names for a module that does not exist, so the call into it reads the stack.
		write(`api/probe/read/${name}.mjs`, [
			"/**",
			" * A leaf of the fixture the rules name.",
			" * @returns {*} Its answer.",
			" */",
			...lines
		]);
	}
	for (const name of MODULES) {
		write(`mods/${name}/run.mjs`, [
			"/**",
			" * Call a function.",
			" * @param {Function} fn - The function.",
			" * @returns {*} What it returned.",
			" */",
			"export function run(fn) {",
			"\treturn fn();",
			"}"
		]);
		plains[name] = await import(pathToFileURL(path.join(ROOT, "mods", name, "run.mjs")).href);
	}
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const RUNTIMES = ["async", "live"];
const NAMED = { caller: "nobody.**", target: "probe.read.**", effect: "deny" };

/**
 * Call and say how it went: `ok`, `D` when the rules refused the call, `E` for anything else.
 * @param {Function} call - The call.
 * @returns {string} The answer.
 */
function attempt(call) {
	try {
		return call() === "ok" ? "ok" : "?";
	} catch (error) {
		return error?.code === "PERMISSION_DENIED" ? "D" : "E";
	}
}

/**
 * Start an instance with the module `guest` and `other` mounted, whose code the host runs.
 * @param {string} runtime - The runtime.
 * @param {object} permissions - The permissions config.
 * @param {string} [mode="eager"] - The load mode.
 * @returns {Promise<object>} The api.
 */
async function boot(runtime, permissions, mode = "eager") {
	const api = await slothlet({
		base: path.join(ROOT, "api"),
		runtime,
		mode,
		silent: true,
		hook: true,
		permissions: { mode: "on", ...permissions, rules: [NAMED, ...(permissions.rules ?? [])] }
	});
	await api.probe;
	for (const name of ["guest", "other"]) await mount(api, name);
	return api;
}

/**
 * Mount a module of the fixture.
 * @param {object} api - The instance.
 * @param {string} name - The module.
 * @param {object} [options] - The `api.add` options.
 * @returns {Promise<void>}
 */
async function mount(api, name, options = {}) {
	await api.slothlet.api.add(name, path.join(ROOT, "mods", name), { id: name, ...options });
	await api[name];
}

/**
 * The module's raw code the host runs, which calls a leaf through the host's own api.
 * @param {object} api - The instance.
 * @param {string} name - The module.
 * @param {string} [leaf="leaf"] - The leaf, below `probe`.
 * @returns {function(): *} The call.
 */
const raw =
	(api, name, leaf = "leaf") =>
	() =>
		plains[name].run(() => leaf.split(".").reduce((node, key) => node[key], api.probe)());

describe.each(RUNTIMES)("a module's raw function, called by the host > %s", (runtime) => {
	let api = null;

	afterAll(async () => {
		await api?.shutdown();
		api = null;
	});

	/**
	 * Start a fresh instance for a row, shutting the one before down.
	 * @param {object} permissions - The permissions config.
	 * @returns {Promise<object>} The api.
	 */
	const fresh = async (permissions) => {
		await api?.shutdown();
		api = null;
		api = await boot(runtime, permissions);
		return api;
	};

	it("no rule on the leaf: ok", async () => {
		await fresh({ policy: "allow" });
		expect(attempt(raw(api, "guest"))).toBe("ok");
	});

	it("a deny added at run time names the module: refused, and ok again once it is removed", async () => {
		await fresh({ policy: "allow" });
		const call = raw(api, "guest");
		expect(attempt(call)).toBe("ok");
		const id = api.slothlet.permissions.rules.add({ caller: "guest.**", target: "probe.leaf", effect: "deny" });
		expect(attempt(call)).toBe("D");
		api.slothlet.permissions.rules.remove(id);
		expect(attempt(call)).toBe("ok");
	});

	it("a deny for another module leaves the module alone", async () => {
		await fresh({ policy: "allow", rules: [{ caller: "other.**", target: "probe.leaf", effect: "deny" }] });
		expect([attempt(raw(api, "guest")), attempt(raw(api, "other"))]).toEqual(["ok", "D"]);
	});

	it("a conditional deny keeps the module from the leaf while its condition holds, and runs it on every call", async () => {
		let holds = true;
		let runs = 0;
		await fresh({
			policy: "allow",
			rules: [
				{
					caller: "guest.**",
					target: "probe.leaf",
					effect: "deny",
					condition: () => {
						runs++;
						return holds;
					}
				}
			]
		});
		const call = raw(api, "guest");
		expect(attempt(call)).toBe("D");
		const first = runs;
		holds = false;
		expect(attempt(call)).toBe("ok");
		expect(runs).toBeGreaterThan(first);
	});

	it("a conditional rule added at run time brings the check back for a leaf that had none", async () => {
		await fresh({ policy: "allow" });
		const call = raw(api, "guest");
		expect(attempt(call)).toBe("ok");
		api.slothlet.permissions.rules.add({ caller: "guest.**", target: "probe.leaf", effect: "deny", condition: () => true });
		expect(attempt(call)).toBe("D");
	});

	it("a deny policy with an allow for another module keeps the module from the leaf", async () => {
		await fresh({ policy: "deny", rules: [{ caller: "other.**", target: "probe.leaf", effect: "allow" }] });
		expect([attempt(raw(api, "guest")), attempt(raw(api, "other"))]).toEqual(["D", "ok"]);
	});

	it("a deny policy with an allow for every module, then a deny for the module, then removed: ok, D, ok", async () => {
		await fresh({ policy: "deny", rules: [{ caller: "**", target: "probe.leaf", effect: "allow" }] });
		const call = raw(api, "guest");
		expect(attempt(call)).toBe("ok");
		const id = api.slothlet.permissions.rules.add({ caller: "guest.**", target: "probe.leaf", effect: "deny" });
		expect(attempt(call)).toBe("D");
		api.slothlet.permissions.rules.remove(id);
		expect(attempt(call)).toBe("ok");
	});

	it("a deny policy with a conditional allow for every module: ok while it holds, D when it does not, the condition run each call", async () => {
		let holds = true;
		let runs = 0;
		await fresh({
			policy: "deny",
			rules: [
				{
					caller: "**",
					target: "probe.leaf",
					effect: "allow",
					condition: () => {
						runs++;
						return holds;
					}
				}
			]
		});
		const call = raw(api, "guest");
		expect(attempt(call)).toBe("ok");
		const first = runs;
		holds = false;
		expect(attempt(call)).toBe("D");
		expect(runs).toBeGreaterThan(first);
	});

	it("a deny policy with an allow for every module: ok, and refused once that rule is removed", async () => {
		await fresh({ policy: "deny" });
		const call = raw(api, "guest");
		const id = api.slothlet.permissions.rules.add({ caller: "**", target: "probe.leaf", effect: "allow" });
		expect(attempt(call)).toBe("ok");
		api.slothlet.permissions.rules.remove(id);
		expect(attempt(call)).toBe("D");
	});

	it("a module mounted with a manifest that denies it the leaf is refused, and a module that is not named is not", async () => {
		await fresh({ policy: "allow" });
		await mount(api, "late", { permissions: { deny: ["probe.leaf"] } });
		expect([attempt(raw(api, "late")), attempt(raw(api, "guest"))]).toEqual(["D", "ok"]);
	});

	it("a module removed after its raw function was called is answered as it is when the leaf's rules read the stack", async () => {
		await fresh({ policy: "allow" });
		await mount(api, "late");
		expect([attempt(raw(api, "late")), attempt(raw(api, "late", "read.leaf"))]).toEqual(["ok", "ok"]);
		await api.slothlet.api.remove("late");
		const free = attempt(raw(api, "late"));
		expect(free).toBe(attempt(raw(api, "late", "read.leaf")));
	});

	it("a rule added after a reload refuses the module", async () => {
		await fresh({ policy: "allow" });
		expect(attempt(raw(api, "guest"))).toBe("ok");
		await api.slothlet.reload();
		await api.probe;
		const call = raw(api, "guest");
		const answered = attempt(call);
		api.slothlet.permissions.rules.add({ caller: "guest.**", target: "probe.leaf", effect: "deny" });
		expect([answered, attempt(call)]).toEqual([answered, "D"]);
	});

	it("two instances keep their answers apart", async () => {
		await fresh({ policy: "allow" });
		const second = await boot(runtime, { policy: "allow", rules: [{ caller: "guest.**", target: "probe.leaf", effect: "deny" }] });
		try {
			const a = raw(api, "guest");
			const b = raw(second, "guest");
			expect([attempt(a), attempt(b), attempt(a), attempt(b)]).toEqual(["ok", "D", "ok", "D"]);
			api.slothlet.permissions.rules.add({ caller: "guest.**", target: "probe.leaf", effect: "deny" });
			expect([attempt(a), attempt(b)]).toEqual(["D", "D"]);
		} finally {
			await second.shutdown();
		}
	});

	it("a rule added in a run's own copy refuses inside the run and not outside it", async () => {
		await fresh({ policy: "allow" });
		const outside = raw(api, "guest");
		expect(attempt(outside)).toBe("ok");
		const inside = await api.slothlet.context.run({}, async () => {
			await mount(api, "extra");
			const call = raw(api, "guest");
			const first = attempt(call);
			api.slothlet.permissions.rules.add({ caller: "guest.**", target: "probe.leaf", effect: "deny" });
			return [first, attempt(call)];
		});
		expect(inside).toEqual(["ok", "D"]);
		expect(attempt(outside)).toBe("ok");
	});

	it("permissions switched off and on again: ok while off, refused by a rule added meanwhile once on", async () => {
		await fresh({ policy: "allow" });
		const call = raw(api, "guest");
		expect(attempt(call)).toBe("ok");
		api.slothlet.permissions.control.mode("off");
		api.slothlet.permissions.rules.add({ caller: "guest.**", target: "probe.leaf", effect: "deny" });
		expect(attempt(call)).toBe("ok");
		api.slothlet.permissions.control.mode("on");
		expect(attempt(call)).toBe("D");
	});

	/**
	 * The answers of the same raw call into the leaf no rule names and into the one a rule names, which reads the stack.
	 * @param {string} leaf - The leaf below `probe`.
	 * @param {function(function(): *): *} observe - What is made of the call.
	 * @returns {Promise<Array<*>>} The two answers.
	 */
	const both = async (leaf, observe) => [await observe(raw(api, "guest", leaf)), await observe(raw(api, "guest", `read.${leaf}`))];

	it("an object the leaf returns is written by the module's code as it is when the leaf's rules read the stack", async () => {
		await fresh({ policy: "allow" });
		const [free, read] = await both("obj", (call) => {
			const value = call();
			try {
				value.m = 1;
				return `wrote:${Object.keys(value).join(",")}`;
			} catch (error) {
				return `threw:${error?.code ?? error?.name}`;
			}
		});
		expect(free).toBe(read);
	});

	it("an object the module's code passes in reaches the leaf as it does when the leaf's rules read the stack", async () => {
		await fresh({ policy: "allow" });
		const free = plains.guest.run(() => api.probe.take({ k: "v" }));
		const read = plains.guest.run(() => api.probe.read.take({ k: "v" }));
		expect(free).toBe(read);
	});

	it("metadata.caller() in the leaf's synchronous part and after an await answers as the runtime names it", async () => {
		await fresh({ policy: "allow" });
		const [sync, syncRead] = await both("who", (call) => call());
		const [later, laterRead] = await both("after", (call) => call());
		// A raw function of a module the host calls is named by no call: on the async runtime the leaf reads null
		// wherever it asks, with or without the read (the reading target gives null too); the live runtime names the
		// module's function.
		const expected = runtime === "async" ? null : "guest.run";
		expect([sync, syncRead, later, laterRead]).toEqual([expected, expected, expected, expected]);
	});

	it("a hook on the leaf sees the same caller as it does when the rules read the stack", async () => {
		await fresh({ policy: "allow" });
		const seen = [];
		api.slothlet.hook.on("probe.**:around", ({ path: at, caller, entry, next }) => {
			seen.push({ at, entry, caller: caller ? caller.path.join(".") : null });
			return next();
		});
		raw(api, "guest")();
		raw(api, "guest", "read.leaf")();
		expect(seen).toHaveLength(2);
		expect(seen.map(({ entry, caller }) => ({ entry, caller }))[0]).toEqual(seen.map(({ entry, caller }) => ({ entry, caller }))[1]);
	});
});

describe("a leaf that returns a primitive and asks metadata.caller() later (async)", () => {
	let api = null;

	beforeAll(async () => {
		api = await boot("async", { policy: "allow" });
	});

	afterAll(async () => {
		await api?.shutdown();
		api = null;
	});

	it("gets null from a timer after a raw function of a module called it", async () => {
		const answered = new Promise((resolve) => {
			globalThis[Symbol.for("host-call-unrefusable-target.answer")] = resolve;
		});
		try {
			expect(raw(api, "guest", "timer")()).toBe(1);
			expect(await answered).toBeNull();
		} finally {
			delete globalThis[Symbol.for("host-call-unrefusable-target.answer")];
		}
	});
});

describe.each(["async"].flatMap((runtime) => ["eager", "lazy"].map((mode) => [runtime, mode])))(
	"the stack reads of a host call (%s, %s)",
	(runtime, mode) => {
		let api = null;

		afterAll(async () => {
			await api?.shutdown();
			api = null;
		});

		/**
		 * How many stack reads a direct host call of a leaf costs, once it is warm.
		 * @param {string} name - The leaf.
		 * @returns {number} The reads.
		 */
		const reads = (name) => {
			api.probe[name]();
			const before = stackReadCount();
			api.probe[name]();
			return stackReadCount() - before;
		};

		it("none where no rule names the leaf", async () => {
			api = await boot(runtime, { policy: "allow" }, mode);
			expect(reads("leaf")).toBe(0);
		});

		it("none under a deny policy where an unconditional allow for every module opens the leaf", async () => {
			await api?.shutdown();
			api = await boot(runtime, { policy: "deny", rules: [{ caller: "**", target: "probe.leaf", effect: "allow" }] }, mode);
			expect(reads("leaf")).toBe(0);
		});

		it("one where a rule keeps the leaf from some module, and none for a leaf no rule names", async () => {
			await api?.shutdown();
			api = await boot(runtime, { policy: "allow", rules: [{ caller: "guest.**", target: "probe.leaf", effect: "deny" }] }, mode);
			expect(reads("leaf")).toBe(1);
			expect(reads("obj")).toBe(0);
		});

		it("one where the allow opens the leaf to some modules only", async () => {
			await api?.shutdown();
			api = await boot(runtime, { policy: "deny", rules: [{ caller: "guest.**", target: "probe.leaf", effect: "allow" }] }, mode);
			expect(reads("leaf")).toBe(1);
		});

		it("one where a conditional rule matches the leaf", async () => {
			await api?.shutdown();
			api = await boot(
				"async",
				{ policy: "allow", rules: [{ caller: "guest.**", target: "probe.leaf", effect: "allow", condition: () => true }] },
				mode
			);
			expect(reads("leaf")).toBe(1);
		});

		it("one again once a rule is added at run time, and none again once it is removed", async () => {
			await api?.shutdown();
			api = await boot(runtime, { policy: "allow" }, mode);
			expect(reads("leaf")).toBe(0);
			const id = api.slothlet.permissions.rules.add({ caller: "guest.**", target: "probe.leaf", effect: "deny" });
			expect(reads("leaf")).toBe(1);
			api.slothlet.permissions.rules.remove(id);
			expect(reads("leaf")).toBe(0);
		});

		it("one once a module has been removed from the instance", async () => {
			await api?.shutdown();
			api = await boot(runtime, { policy: "allow" }, mode);
			await mount(api, "late");
			expect(reads("leaf")).toBe(0);
			await api.slothlet.api.remove("late");
			expect(reads("leaf")).toBe(1);
		});

		it("one for an object argument and none for a primitive one", async () => {
			await api?.shutdown();
			api = await boot(runtime, { policy: "allow" }, mode);
			api.probe.take("x");
			const before = stackReadCount();
			api.probe.take("x");
			expect(stackReadCount() - before).toBe(0);
			const objectBefore = stackReadCount();
			api.probe.take({ k: 1 });
			expect(stackReadCount() - objectBefore).toBe(1);
		});

		it("one for a leaf a hook matches, and none for another", async () => {
			await api?.shutdown();
			api = await boot(runtime, { policy: "allow" }, mode);
			api.slothlet.hook.on("probe.obj:before", () => {});
			expect(reads("obj")).toBe(1);
			expect(reads("leaf")).toBe(0);
		});
	}
);
