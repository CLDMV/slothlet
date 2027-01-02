/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/view-per-instance-2733.test.vitest.mjs
 *	@Date: 2027-01-02T00:00:00-08:00 (1798876800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T04:33:24-08:00 (1798893204)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A view or a record kept for the whole process answers a second instance with the first one's (#2733):
 * a `Buffer` method read in a later instance's module call is refused with the first instance's ended context, a
 * write one instance's rules deny goes through when another instance held the same object first, a class's prototype
 * write and a write to an unexported class's instance are decided by whichever instance touched them first. Every
 * shared answer is held against what the same instance answers when it is the only one that ever saw the object, so
 * each instance's own rules decide its own reads and writes. The rows run eager/lazy x async/live, outside a run and
 * in a full and partial run, with the rules on (and, for the read row, off).
 *
 * Fixture `api_test_2733_view_per_instance`. The shared objects live on `globalThis.__s`, which the test sets before
 * each boot; the modules export what `__s` holds, so every instance's members are the objects of its round.
 * @module tests/vitests/suites/permissions/view-per-instance-2733
 */
import { describe, it, expect } from "vitest";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_2733_view_per_instance");
const PROBE = path.join(DIR, "collected.mjs");
const EACH_BOOT = path.join(DIR, "collected-each-boot.mjs");
const DENIED = "PERMISSION_DENIED";

/**
 * The shared objects of one round: two live instances of the rows hold these same values. The class and its instance
 * are of classes this module defines, so the class's own code is not what any module exports.
 * @returns {object} The values, keyed as the modules export them.
 */
function fresh() {
	class Box {
		constructor() {
			this.n = 0;
			this.o = { s: 1 };
		}
		bump() {
			this.n++;
			return this.n;
		}
	}
	class Owned extends Box {}
	const fn = () => 1;
	fn.o = { s: 1 };
	fn.x = 0;
	class Own {
		bump() {
			return 1;
		}
	}
	return {
		buf: Buffer.from("abc"),
		date: new Date(0),
		map: new Map([
			["a", 1],
			["o", { s: 1 }]
		]),
		ta: new Uint8Array([1, 2, 3]),
		inst: new Owned(),
		plain: { x: 0, o: { s: 1 } },
		fn,
		cls: Own,
		clsProto: Own.prototype,
		hid: new (class Hidden {
			constructor() {
				this.o = { s: 1 };
			}
			bump() {
				return 1;
			}
		})()
	};
}

/** The operations the host route runs on the value it reads, named as the module's own are. */
const OPS = {
	bufRead: (v) => v.toString(),
	dateRead: (v) => v.getTime(),
	mapRead: (v) => v.get("a"),
	mapEntry: (v) => v.get("o"),
	taRead: (v) => v.at(0),
	bufWrite: (v) => {
		v.extra = 1;
		return "done";
	},
	dateWrite: (v) => (v.setTime(5), "done"),
	mapWrite: (v) => (v.set("n", 1), "done"),
	taWrite: (v) => (v.fill(7), "done"),
	instBump: (v) => String(v.bump()),
	clsZZ: (v) => String((v.prototype.zz = 1)),
	clsTag: (v) => String((v.prototype.bump.tag = 1)),
	hidZZ: (v) => String((Object.getPrototypeOf(v).zz = 1))
};

/** The member and operation each write row asks: the map, Date, typed array and Buffer writes of the table. */
const WRITE_PAIRS = [
	["map", "mapWrite"],
	["date", "dateWrite"],
	["ta", "taWrite"],
	["buf", "bufWrite"]
];

/** The member and operation each class row asks: the prototype write and the prototype method's own write. */
const CLASS_PAIRS = [
	["cls", "clsZZ"],
	["cls", "clsTag"]
];

/** The member and operation the read row asks, as the host callback reads them. */
const READ_PAIRS = [
	["buf", "bufRead"],
	["date", "dateRead"],
	["map", "mapRead"]
];

/** The write rules the rows boot an instance with: `b` may write the instance's members unless a rule denies it. */
const WV = { caller: "b.**", target: "v.**:write", effect: "allow" };
const RULES = {
	open: [WV],
	noRule: [],
	denyWrite: [
		WV,
		{ caller: "b.**", target: "v.data.**:write", effect: "deny" },
		{ caller: "b.**", target: "v.give.**:write", effect: "deny" }
	],
	denyReadInst: [WV, { caller: "b.**", target: "v.data.inst.**", effect: "deny" }],
	denyWriteW: [{ caller: "b.**", target: "w.**:write", effect: "deny" }]
};

/** The run isolations the rows ask in: outside a run, in a full run, in a partial run. */
const RUNS = [null, "full", "partial"];

/** The read routes: through `self`, taken with `give.take`, handed in as an argument, in a host callback. */
const ROUTES = ["self", "take", "arg", "host"];

/**
 * Answer what `fn` returned, or what it threw as: a refused ask is one the rows compare.
 * @param {function(): Promise<*>|*} fn - The ask.
 * @returns {Promise<string>} The answer, or the error's code.
 */
const attempt = async (fn) => {
	try {
		return String(await fn());
	} catch (error) {
		return error?.code ?? String(error?.message ?? error).slice(0, 60);
	}
};

/**
 * Boot one instance over the shared base, mount the operations module, and warm the members the rows read.
 * @param {object} [rules] - The rules to boot with; nothing when the permissions are off.
 * @param {object} config - The mode and runtime to boot with.
 * @param {string} config.mode - The mode.
 * @param {string} config.runtime - The runtime.
 * @param {boolean} [perm] - Whether the permissions run (default true).
 * @returns {Promise<{api: object, ops: object}>} The instance and its operations module.
 */
async function boot(rules, { mode, runtime }, perm = true) {
	const api = await slothlet({
		base: path.join(DIR, "base"),
		mode,
		runtime,
		silent: true,
		...(perm ? { permissions: perm === "plain" ? { mode: "on" } : { mode: "on", policy: "allow", rules: rules ?? [] } } : {})
	});
	await api.slothlet.api.add("b", path.join(DIR, "b"), { id: "b" });
	await api.v.data.mine();
	await api.v.give.keep();
	const ops = api.b.ops ?? api.b;
	await ops.go(() => 1);
	return { api, ops };
}

/**
 * Ask one instance for one answer: the operation `op` on the member `k` of the path `top`, through the route `route`,
 * inside the run isolation `run` (or outside any run).
 * @param {{api: object, ops: object}} inst - The instance and its operations module.
 * @param {string} route - The route.
 * @param {string|null} run - The run isolation, or null for outside any run.
 * @param {string} top - The path the instance reads at.
 * @param {string} op - The operation.
 * @param {string} k - The member.
 * @returns {Promise<string>} The answer.
 */
async function askOne(inst, route, run, top, op, k) {
	const { api, ops } = inst;
	const fn = () => {
		if (route === "self") return ops.viaSelf(op, k, top);
		if (route === "take") return ops.viaTake(op, k, top);
		if (route === "arg") return ops.viaArg(globalThis.__s[k], op);
		if (route === "host") return ops.go(() => OPS[op](api[top].data[k]));
	};
	return attempt(() => (run === null ? fn() : api.slothlet.context.scope({ context: {}, isolation: run, fn })));
}

/**
 * Ask one instance for every answer of a row: each route, each member and operation pair, in each run isolation.
 * @param {{api: object, ops: object}} inst - The instance.
 * @param {string[]} routes - The routes.
 * @param {string[][]} pairs - The member and operation pairs.
 * @param {string[]|null[]} runs - The run isolations.
 * @param {string} [top] - The path the instance reads at.
 * @returns {Promise<object>} The answers, keyed by `route member operation (run)`.
 */
async function askAll(inst, routes, pairs, runs, top = "v") {
	const out = {};
	for (const route of routes)
		for (const [k, op] of pairs)
			for (const run of runs) out[`${route} ${k} ${op}${run ? ` (${run})` : ""}`] = await askOne(inst, route, run, top, op, k);
	return out;
}

/** The matrix the rows run: both modes on both runtimes. */
const CONFIGS = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) CONFIGS.push({ name: `${mode}/${runtime}`, mode, runtime });

describe.each(CONFIGS)(
	"#2733: a view kept for the whole process answers a second instance with the first one's ($name)",
	({ mode, runtime }) => {
		/**
		 * Boot one instance alone with the rules named and ask it everything a row asks, so the shared answers are held
		 * against what the instance answers when it is the only one that ever saw the object.
		 * @param {object} rules - The rules.
		 * @param {string[]} routes - The routes.
		 * @param {string[][]} pairs - The member and operation pairs.
		 * @param {string[]|null[]} runs - The run isolations.
		 * @param {string} [top] - The path the instance reads at.
		 * @returns {Promise<object>} The answers.
		 */
		async function solo(rules, routes, pairs, runs, top = "v") {
			globalThis.__s = fresh();
			const inst = await boot(rules, { mode, runtime });
			const answers = await askAll(inst, routes, pairs, runs, top);
			await shutdownTestApi(inst.api);
			return answers;
		}

		it("a Buffer method, a Date method and a Map entry read in a module's call answer in every instance, three one after another and three all open (the rules on and off)", async () => {
			const want = { buf: "abc", date: "0", map: "1" };
			for (const perm of ["plain", true, false]) {
				for (const round of ["one after another", "all open"]) {
					const instances = round === "all open" ? [null, null, null] : [];
					globalThis.__s = fresh();
					for (let i = 0; i < 3; i++) {
						const inst = await boot(RULES.open, { mode, runtime }, perm);
						if (round === "all open") instances[i] = inst;
						for (const [k, op] of READ_PAIRS)
							expect(await askOne(inst, "host", null, "v", op, k), `${round}, instance ${i}, ${k}`).toBe(want[k]);
						if (round === "one after another") await shutdownTestApi(inst.api);
					}
					for (const inst of instances) if (inst) await shutdownTestApi(inst.api);
				}
			}
		});

		it("a write one instance denies stays denied in that instance while another instance allows it, whatever the run the write is made in", async () => {
			for (const [first, second] of [
				["noRule", "denyWrite"],
				["denyWrite", "denyWrite"]
			]) {
				const alone = {
					first: await solo(RULES[first], ["self", "host"], WRITE_PAIRS, RUNS),
					second: await solo(RULES[second], ["self", "host"], WRITE_PAIRS, RUNS)
				};
				expect(alone.second["self map mapWrite"], "the deny answers alone").toBe(DENIED);
				globalThis.__s = fresh();
				const one = await boot(RULES[first], { mode, runtime });
				const two = await boot(RULES[second], { mode, runtime });
				const a1 = await askAll(one, ["self", "host"], WRITE_PAIRS, RUNS);
				const a2 = await askAll(two, ["self", "host"], WRITE_PAIRS, RUNS);
				const a3 = await askAll(one, ["self", "host"], WRITE_PAIRS, RUNS);
				for (const [who, got] of [
					["first", a1],
					["second", a2],
					["first again", a3]
				]) {
					const want = who.startsWith("second") ? alone.second : alone.first;
					for (const q of Object.keys(got)) expect(got[q], `${who}: ${q}`).toBe(want[q]);
				}
				await shutdownTestApi(one.api);
				await shutdownTestApi(two.api);
			}
		});

		it("after the first instance shut down, the second's writes stay denied and its reads answer", async () => {
			const aloneB = await solo(RULES.denyWrite, ["self", "host"], WRITE_PAIRS, RUNS);
			const aloneBRead = await solo(RULES.denyWrite, ["host"], [["map", "mapEntry"]], [null]);
			expect(aloneBRead["host map mapEntry"], "the entry answers alone").toBe("[object Object]");
			globalThis.__s = fresh();
			const one = await boot(RULES.denyWrite, { mode, runtime });
			await askAll(one, ["self", "host"], WRITE_PAIRS, RUNS);
			await askOne(one, "host", null, "v", "mapEntry", "map");
			await shutdownTestApi(one.api);
			const two = await boot(RULES.denyWrite, { mode, runtime });
			const got = await askAll(two, ["self", "host"], WRITE_PAIRS, RUNS);
			for (const q of Object.keys(got)) expect(got[q], `second after the first ended: ${q}`).toBe(aloneB[q]);
			const read = await askOne(two, "host", null, "v", "mapEntry", "map");
			expect(read, "the entry the first instance read answers after it ended").toBe("[object Object]");
			await shutdownTestApi(two.api);
		});

		it("a class's prototype write a module denies stays denied through every route, as an argument and returned by a call alike", async () => {
			for (const [first, second] of [
				["noRule", "denyWrite"],
				["denyWrite", "denyWrite"]
			]) {
				const alone = {
					first: await solo(RULES[first], ROUTES, CLASS_PAIRS, [null, "full"]),
					second: await solo(RULES[second], ROUTES, CLASS_PAIRS, [null, "full"])
				};
				// Taken from a call, the class is answered for every loaded path that exports it: in eager mode `w` too, which no rule lets `b` write.
				for (const q of ["self cls clsZZ", "self cls clsTag"]) expect(alone.second[q], `the deny answers alone: ${q}`).toBe(DENIED);
				// Taken from a call the refusal is the loose set's in eager mode (every loaded path answers it) and the deny rule's in lazy.
				for (const q of ["take cls clsZZ", "take cls clsTag"])
					expect(alone.second[q], `refused alone: ${q}`).toBe(mode === "eager" ? "LOOSE_SET_NOT_OWNED" : DENIED);
				globalThis.__s = fresh();
				const one = await boot(RULES[first], { mode, runtime });
				const two = await boot(RULES[second], { mode, runtime });
				const a1 = await askAll(one, ROUTES, CLASS_PAIRS, [null, "full"]);
				const a2 = await askAll(two, ROUTES, CLASS_PAIRS, [null, "full"]);
				for (const [who, got] of [
					["first", a1],
					["second", a2]
				]) {
					const want = who === "first" ? alone.first : alone.second;
					for (const q of Object.keys(got)) expect(got[q], `${who}: ${q}`).toBe(want[q]);
				}
				await shutdownTestApi(one.api);
				await shutdownTestApi(two.api);
			}
		});

		it("an instance method on a returned instance is held to each instance's own read rules, in either order", async () => {
			for (const [denied, allowed] of [
				["second", "first"],
				["first", "second"]
			]) {
				const rulesOf = {
					first: denied === "first" ? RULES.denyReadInst : RULES.noRule,
					second: denied === "second" ? RULES.denyReadInst : RULES.noRule
				};
				const aloneDenied = await solo(rulesOf[denied], ["self", "take"], [["inst", "instBump"]], [null]);
				const aloneAllowed = await solo(rulesOf[allowed], ["self", "take"], [["inst", "instBump"]], [null]);
				expect(aloneDenied["self inst instBump"], "the denied instance refuses the bump alone").toBe(DENIED);
				globalThis.__s = fresh();
				const one = await boot(rulesOf.first, { mode, runtime });
				const two = await boot(rulesOf.second, { mode, runtime });
				const bump = [["inst", "instBump"]];
				const instances = { first: one, second: two };
				// Each bump counts on the one object, so an allowed answer is a number, whichever it is.
				const shape = (answers) => Object.fromEntries(Object.entries(answers).map(([q, a]) => [q, /^\d+$/.test(a) ? "a count" : a]));
				for (const [turn, who, alone] of [
					["before", allowed, aloneAllowed],
					["between", denied, aloneDenied],
					["after", allowed, aloneAllowed]
				])
					expect(shape(await askAll(instances[who], ["self", "take"], bump, [null])), `${who}, ${turn}`).toEqual(shape(alone));
				await shutdownTestApi(one.api);
				await shutdownTestApi(two.api);
			}
		});

		it("a write to an unexported class's instance is held to the instance that owns the read, at the path it reads at", async () => {
			const aloneA = await solo(RULES.noRule, ["take"], [["hid", "hidZZ"]], [null], "v");
			const aloneB = await solo(RULES.denyWriteW, ["take"], [["hid", "hidZZ"]], [null], "w");
			expect(aloneB["take hid hidZZ"], "the denied write refuses alone").toBe(DENIED);
			globalThis.__s = fresh();
			const one = await boot(RULES.noRule, { mode, runtime });
			const two = await boot(RULES.denyWriteW, { mode, runtime });
			const a1 = await askAll(one, ["take"], [["hid", "hidZZ"]], [null], "v");
			const a2 = await askAll(two, ["take"], [["hid", "hidZZ"]], [null], "w");
			for (const q of Object.keys(a1)) expect(a1[q], `first at v: ${q}`).toBe(aloneA[q]);
			for (const q of Object.keys(a2)) expect(a2[q], `second at w: ${q}`).toBe(aloneB[q]);
			await shutdownTestApi(one.api);
			await shutdownTestApi(two.api);
		});

		it("an instance with permissions off is handed a class's prototype as the object it is, whatever an instance with permissions on read before it", async () => {
			const asks = [
				["clsProto", "protoSame"],
				["clsProto", "protoZZ"]
			];
			for (const top of ["v", "w"]) {
				for (const end of [false, true]) {
					globalThis.__s = fresh();
					const one = await boot(RULES.denyWrite, { mode, runtime });
					const two = await boot(null, { mode, runtime }, false);
					await askAll(one, ["self", "take"], [["cls", "clsZZ"]], [null]);
					await askAll(one, ["take"], asks, [null]);
					if (end) await shutdownTestApi(one.api);
					const got = await askAll(two, ["take"], asks, [null], top);
					expect(got, `read at ${top}${end ? ", after the first ended" : ""}`).toEqual({
						"take clsProto protoSame": "true",
						"take clsProto protoZZ": "1"
					});
					if (!end) await shutdownTestApi(one.api);
					await shutdownTestApi(two.api);
				}
			}
		});

		it("within one instance the same member reads to the same view, as the guard rows pin today", async () => {
			globalThis.__s = fresh();
			const one = await boot(RULES.open, { mode, runtime });
			expect(await attempt(() => one.api.v.data.map === one.api.v.data.map), "the map reads to the same view").toBe("true");
			expect(
				await attempt(() => one.api.v.data.buf.toString === one.api.v.data.buf.toString),
				"the Buffer method reads to the same view"
			).toBe("true");
			expect(await attempt(() => one.ops.sameSelf("v", "cls")), "the class reads to the same view through self").toBe("true");
			await shutdownTestApi(one.api);
		});
	}
);

describe("#2733: an instance whose Buffer method was read in a module's call is collected after shutdown", () => {
	/**
	 * Run the collection probe in a child process with the garbage collector exposed.
	 * @param {string} mode - The mode to boot the probe's instance with.
	 * @returns {object} What the probe reported.
	 */
	function probe(mode) {
		const run = spawnSync(process.execPath, ["--expose-gc", "--conditions=slothlet-dev", PROBE, mode, "async"], {
			encoding: "utf8",
			timeout: 90_000
		});
		expect(run.status, run.stderr).toBe(0);
		return JSON.parse(run.stdout.trim());
	}

	it("eager, async", (ctx) => {
		const out = probe("eager");
		if (out.skipped) return ctx.skip();
		expect(out.answered, "the read answers before the shutdown").toBe("abc");
		expect(out.collected, "the instance is collected").toBe(true);
	}, 120_000);

	it("lazy, async", (ctx) => {
		const out = probe("lazy");
		if (out.skipped) return ctx.skip();
		expect(out.answered, "the read answers before the shutdown").toBe("abc");
		expect(out.collected, "the instance is collected").toBe(true);
	}, 120_000);
});

describe("#2733: ended instances do not pile up on an object that outlives them", () => {
	it.each(["eager", "lazy"])(
		"%s, async: ten instances, each ended after the host read the object's constructor",
		(mode) => {
			const run = spawnSync(process.execPath, ["--expose-gc", "--conditions=slothlet-dev", EACH_BOOT, mode, "async"], {
				encoding: "utf8",
				timeout: 90_000
			});
			expect(run.status, run.stderr).toBe(0);
			const out = JSON.parse(run.stdout.trim());
			expect(out.answered, "the read answers").toBe("function");
			// The first instance to read the class may stay for as long as the class does; no later one may.
			expect(out.held, "ended instances still held").toBeLessThanOrEqual(1);
		},
		120_000
	);
});
