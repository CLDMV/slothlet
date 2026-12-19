/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/symbol-getter-instance.test.vitest.mjs
 *	@Date: 2026-12-12T17:49:05-08:00 (1797126545)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T18:07:34-08:00 (1797127654)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A symbol getter of an exported class instance answers as the string one beside it does (#1377): every row runs the
 * same steps on the node and on a plain instance of the same class and compares the answers.
 */
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_symbol_getter");

/** The nodes whose symbol getter is exported as `SIZE` beside the instance. */
const NODES = ["inst", "base", "override", "pair", "setonly", "thrower", "objret", "fnret", "thisret"];

/** The nodes read for their well-known symbol getters and built-in tags. */
const TAG_NODES = ["tag", "map", "search", "typed"];

/**
 * Run a step and report its outcome.
 * @param {function(): *} step - The step.
 * @returns {*} What it answered, or the error's constructor name.
 */
function attempt(step) {
	try {
		return step();
	} catch (error) {
		return error?.constructor?.name ?? String(error);
	}
}

/**
 * What a call answered, as a throw carries its code and message.
 * @param {function(): *} step - The call.
 * @returns {{ok: *}|{code: string, message: string}} The answer, or the throw.
 */
function outcome(step) {
	try {
		return { ok: step() };
	} catch (error) {
		return { code: error?.code ?? error?.constructor?.name ?? "Error", message: String(error?.message ?? error) };
	}
}

/**
 * One answer, comparable across the node and the plain instance: primitives as they are, a function by its call, an
 * object by its `mark`.
 * @param {*} value - What a step answered.
 * @returns {string} The comparable form.
 */
function classify(value) {
	if (value === undefined) return "undefined";
	if (typeof value === "function") {
		try {
			return `fn:${JSON.stringify(value())}`;
		} catch (error) {
			return `fn-throws:${error?.constructor?.name ?? String(error)}`;
		}
	}
	if (value !== null && typeof value === "object") {
		try {
			return `obj:${JSON.stringify(value.mark ?? "unmarked")}`;
		} catch {
			return "obj-unreadable";
		}
	}
	return JSON.stringify(value);
}

/**
 * The read steps on one target with one symbol, as the rows compare them.
 * @param {object} target - The node view, or the plain instance.
 * @param {symbol} sym - The symbol the getter sits under.
 * @returns {object} Each step's answer.
 */
function stepsOn(target, sym) {
	return {
		read: attempt(() => classify(target[sym])),
		in: attempt(() => sym in target),
		heir: attempt(() => classify(Object.create(target)[sym])),
		reflect: attempt(() => classify(Reflect.get(target, sym))),
		reflectOther: attempt(() => classify(Reflect.get(target, sym, { mark: "other" }))),
		desc: attempt(() => {
			const d = Object.getOwnPropertyDescriptor(target, sym);
			return d === undefined ? "none" : JSON.stringify({ e: d.enumerable, c: d.configurable, get: "get" in d, set: "set" in d });
		}),
		listed: attempt(() => Reflect.ownKeys(target).includes(sym))
	};
}

/**
 * The write steps on one target with one symbol: write through the accessor, then read back.
 * @param {object} target - The node view, or the plain instance.
 * @param {symbol} sym - The symbol the accessor sits under.
 * @param {boolean} stored - Read `stored` (a setter with no getter) instead of the accessor.
 * @returns {object} Each step's answer.
 */
function writeStepsOn(target, sym, stored = false) {
	return {
		write: attempt(() => {
			target[sym] = "w";
			return "ok";
		}),
		readBack: attempt(() => classify(stored ? target.stored : target[sym]))
	};
}

/**
 * The answer fields of a steps object: the ones the string getter is the reference for.
 * @param {object} steps - What stepsOn answered.
 * @returns {object} The answer fields.
 */
function answerOf(steps) {
	return { read: steps.read, in: steps.in, heir: steps.heir, reflect: steps.reflect, reflectOther: steps.reflectOther };
}

/**
 * The key's own metadata of a steps object: the ones a plain instance of the same class is the reference for.
 * @param {object} steps - What stepsOn answered.
 * @returns {object} The metadata fields.
 */
function metaOf(steps) {
	return { desc: steps.desc, listed: steps.listed };
}

/**
 * The well-known-tag answers on one target: what the engine derives from the getters the class gives.
 * @param {object} target - The node view, or the plain instance.
 * @returns {object} Each step's answer.
 */
function tagStepsOn(target) {
	return {
		toStringTag: attempt(() => classify(Reflect.get(target, Symbol.toStringTag))),
		toStringCall: attempt(() => Object.prototype.toString.call(target)),
		string: attempt(() => {
			const s = String(target);
			return s.length > 40 ? `${s.slice(0, 37)}…` : s;
		}),
		toPrimitive: attempt(() => {
			const primitive = Reflect.get(target, Symbol.toPrimitive);
			return primitive === undefined ? "undefined" : classify(primitive);
		}),
		// The iterator answers are compared as methods: the plain functions need a receiver, so a bare call of the
		// value itself is not what the engine does with them.
		iterator: attempt(() => classify(target[Symbol.iterator]())),
		asyncIterator: attempt(() => classify(target[Symbol.asyncIterator]()))
	};
}

/**
 * The plain instance and its module's symbol, loaded from the file directly. The symbol identity differs from the
 * api's module record's; every comparison is structural, so that does not matter.
 * @param {string} name - The file name.
 * @returns {Promise<{plain: object, sym: symbol}>} The plain instance and its symbol getter's key.
 */
async function plainOf(name) {
	const mod = await import(path.join(FIXTURE, "base", `${name}.mjs`));
	return { plain: new mod.Holder(), sym: mod.SIZE };
}

describe.each(getMatrixConfigs({}))("a symbol getter of a class instance answers as the string one (#1377) > $name", ({ config }) => {
	/** @type {object|undefined} The composed api. */
	let api;
	/** @type {Map<string, {plain: object, sym: symbol}>} The plain twins. */
	const twins = new Map();

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Load the base with the guest module mounted; every node is touched, so a lazy load has happened before the steps.
	 * @param {object} [options] - Extra options (permissions).
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(options = {}) {
		api = await slothlet({ ...config, base: path.join(FIXTURE, "base"), silent: true, ...options });
		await api.slothlet.api.add("guest", path.join(FIXTURE, "guest"), { id: "guest" });
		for (const name of [...NODES, ...TAG_NODES]) void api[name];
		for (const name of NODES) twins.set(name, await plainOf(name));
		return api;
	}

	describe("by the host", () => {
		it.each(NODES)("the %s node's symbol getter answers as its string one does", async (name) => {
			await load();
			const twin = twins.get(name);
			const throughSymbol = stepsOn(api[name], api[name].SIZE);
			// The string getter is the reference: the symbol getter answers exactly as it does, answer by answer.
			expect(answerOf(throughSymbol)).toEqual(answerOf(stepsOn(api[name], "size")));
			// The key's own metadata answers as a plain instance's key of the same kind does.
			expect(metaOf(throughSymbol)).toEqual(metaOf(stepsOn(twin.plain, twin.sym)));
			// And the answer's value is what a plain instance of the same class answers.
			expect(throughSymbol.read).toEqual(stepsOn(twin.plain, twin.sym).read);
		});

		it.each(["pair", "setonly"])("writing the %s node's symbol accessor answers as the plain instance's", async (name) => {
			await load();
			const twin = twins.get(name);
			expect(writeStepsOn(api[name], api[name].SIZE, name === "setonly")).toEqual(writeStepsOn(twin.plain, twin.sym, name === "setonly"));
		});
	});

	describe("by a module through self", () => {
		it.each(NODES)("the %s node's symbol getter answers as its string one does", async (name) => {
			await load();
			const twin = twins.get(name);
			const answers = outcome(() => api.guest.probe.steps(name));
			const throughString = outcome(() => api.guest.probe.stepsString(name));
			// The string getter is the reference, read through the same node. A read that throws throws the same way
			// for both keys, so the throw itself is the comparison there.
			if (!("ok" in answers)) {
				expect(answers).toEqual(throughString);
				return;
			}
			const shape = (o) => ({
				read: classify(o.read),
				symIn: o.symIn,
				heir: classify(o.heir),
				reflect: classify(o.reflect),
				reflectReceiver: classify(o.reflectReceiver)
			});
			expect(shape(answers.ok)).toEqual(shape(throughString.ok));
			// And the answer's value is what a plain instance of the same class answers.
			expect(classify(answers.ok.read)).toEqual(attempt(() => classify(twin.plain[twin.sym])));
		});
	});

	describe("by its own module", () => {
		it("the instance's own module reads its symbol getter through self as the plain instance does", async () => {
			await load();
			const twin = twins.get("inst");
			expect(await api.inst.readOwn()).toBe(twin.plain[twin.sym]);
		});
	});

	describe("inside a full run", () => {
		it.each(NODES)("the %s node's symbol getter answers as its string one does", async (name) => {
			await load();
			const twin = twins.get(name);
			let throughSymbol;
			await api.slothlet.context.run.self({}, async (view) => {
				throughSymbol = stepsOn(view[name], view[name].SIZE);
				// The string getter is the reference: the symbol getter answers exactly as it does, answer by answer.
				expect(answerOf(throughSymbol)).toEqual(answerOf(stepsOn(view[name], "size")));
			});
			// The key's own metadata answers as a plain instance's key of the same kind does, and the answer's value
			// is what a plain instance of the same class answers.
			expect(metaOf(throughSymbol)).toEqual(metaOf(stepsOn(twin.plain, twin.sym)));
			expect(throughSymbol.read).toEqual(stepsOn(twin.plain, twin.sym).read);
		});
	});

	describe("inside a partial run", () => {
		it.each(NODES)("the %s node's symbol getter answers as its string one does", async (name) => {
			await load();
			const twin = twins.get(name);
			const answers = await api.slothlet.context.scope({
				context: {},
				isolation: "partial",
				fn: () => ({ throughSymbol: stepsOn(api[name], api[name].SIZE), throughString: stepsOn(api[name], "size") })
			});
			// The string getter is the reference: the symbol getter answers exactly as it does, answer by answer.
			expect(answerOf(answers.throughSymbol)).toEqual(answerOf(answers.throughString));
			// The key's own metadata answers as a plain instance's key of the same kind does, and the answer's value
			// is what a plain instance of the same class answers.
			expect(metaOf(answers.throughSymbol)).toEqual(metaOf(stepsOn(twin.plain, twin.sym)));
			expect(answers.throughSymbol.read).toEqual(stepsOn(twin.plain, twin.sym).read);
		});
	});

	describe("the well-known tags and built-in instances", () => {
		// #1429 is the tag getters' own bug: the tag and search nodes' well-known tags diverge from the plain
		// value's in every config, so their rows are known failures; the map and typed nodes answer as the plain
		// value does and stay ordinary rows.
		const checkNodeTags = async (name) => {
			await load();
			const twin = twins.get(name);
			// Each tag answers on its own, so a failure names the node and the tag.
			const checkTags = (plainTags) => {
				for (const field of Object.keys(plainTags)) {
					expect(tagStepsOn(api[name])[field], `${name} ${field}`).toEqual(plainTags[field]);
				}
			};
			if (twin === undefined) {
				// A built-in instance has no class to construct: the plain twin is the module's default itself, whose
				// built-in tags answer from the same instance kind.
				const mod = await import(path.join(FIXTURE, "base", `${name}.mjs`));
				checkTags(tagStepsOn(mod.default));
				return;
			}
			checkTags(tagStepsOn(twin.plain));
		};
		it.fails.each(["tag", "search"])("the %s node answers its tags as the plain value does (#1429)", checkNodeTags);
		it.each(["map", "typed"])("the %s node answers its tags as the plain value does", checkNodeTags);
	});
});

describe("with permissions on", () => {
	/** The rule sets the rows run under, each comparing the symbol getter's answer to the string one's. */
	const RULE_SETS = [
		["no rule names the reader", { policy: "allow", rules: [] }],
		["a deny on the node", { policy: "allow", rules: [{ caller: "guest.**", target: "box.perm", effect: "deny" }] }],
		["a deny on the parent", { policy: "allow", rules: [{ caller: "guest.**", target: "box.**", effect: "deny" }] }],
		["an allow under a deny by default", { policy: "deny", rules: [{ caller: "guest.**", target: "box.perm.**", effect: "allow" }] }],
		[
			"a deny on the module for the member it calls",
			{ policy: "allow", rules: [{ caller: "box.perm.**", target: "other.helper", effect: "deny" }] }
		],
		[
			"a deny on the reader for the member it may not call",
			{ policy: "allow", rules: [{ caller: "guest.**", target: "other.helper", effect: "deny" }] }
		]
	];

	it.each(RULE_SETS)("the %s treats the symbol getter as the string one", async (_, permissions) => {
		const api = await slothlet({
			base: path.join(FIXTURE, "perms"),
			silent: true,
			permissions: { mode: "on", ...permissions }
		});
		try {
			await api.slothlet.api.add("guest", path.join(FIXTURE, "guest"), { id: "guest" });
			void api.box;
			const sym = api.box.perm.SIZE;
			const hostSize = outcome(() => api.box.perm.size);
			const hostSym = outcome(() => api.box.perm[sym]);
			expect(hostSym).toEqual(hostSize);
			// Both reads go through one probe leaf, so a refusal names the same caller on both sides. Both sides
			// answer the same thing, or both refuse with the same code: a refusal's message names the member the read
			// touched, and the symbol read's first touch is the named export the symbol comes from, one member deeper
			// than the string read, so the messages can name different members of the same node under one rule.
			const guest = outcome(() => api.guest.probe.parity("box", "perm"));
			const guestSym = guest.ok?.sym ?? {};
			const guestSize = guest.ok?.size ?? {};
			expect({ code: guestSym.code, ok: guestSym.ok }).toEqual({ code: guestSize.code, ok: guestSize.ok });
		} finally {
			await api.shutdown();
		}
	});
});
