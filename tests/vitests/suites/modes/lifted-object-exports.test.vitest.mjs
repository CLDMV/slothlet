/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/modes/lifted-object-exports.test.vitest.mjs
 *	@Date: 2026-12-12T03:07:17-08:00 (1797073637)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T15:44:12-08:00 (1797896652)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The named exports of a file with no default export, in a folder where two or more files have a default
 * export, are lifted onto the folder; an object or class instance among them is a node, as it is behind a default export
 * of its own. Permission rules, hooks, the caller and the context inside its methods, and a full run's isolation all apply
 * to it as they do to that other node.
 *
 * @description
 * Fixture `api_test_lifted_objects`: `ns` holds two defaults (`aa`, `bb`) and files with no default (`one`, `two`, and a
 * nested folder `deep`); `ctl` holds each value behind a default export of its own, which is the reference; a mount added
 * with `api.add` and an addapi file in a folder with its self-named file lift the same way. Expected values are the
 * reference's, or, for what stays a value (a `Map`, a string, a function), what the same tree answers in lazy mode. Eager and
 * lazy; async and live.
 * @module tests/vitests/suites/modes/lifted-object-exports
 */

import { describe, it, expect, afterEach, beforeAll, afterAll } from "vitest";
import { types } from "node:util";
import { resolve, join } from "node:path";
import slothlet from "@cldmv/slothlet";
import { probe, attempt } from "../../../../api_tests/api_test_lifted_objects/lib/probe.mjs";
import { SHAPES } from "../../../../api_tests/api_test_lifted_objects/lib/shapes.mjs";

const FIX = resolve("api_tests/api_test_lifted_objects");
const OBJECTS = ["plain", "nested", "arr", "inst", "instPrivate", "getterObj", "frozen", "nullProto", "ownProxy"];
const DATA = ["map", "set", "date", "str", "num", "nul", "undef", "fn"];
const FIELDS = Object.keys(probe({}));
// The paths a method reports are held to the path each row walked, in full (the `who` rows), not compared pairwise.
const WHO_FIELDS = ["who", "nestedWho"];
const PAIR_FIELDS = FIELDS.filter((field) => !WHO_FIELDS.includes(field));
const setups = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const setupsByPermissions = setups.flatMap((setup) => ["off", "on"].map((perm) => ({ ...setup, perm })));
// The option a row's permissions setting stands for.
const permissionsOf = (perm) => (perm === "on" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {});

/**
 * The export a fixture file keeps for the test, as the file itself evaluated it: slothlet loads each file as an instance of
 * its own, so importing the file from the test gives another copy that a write through the api never reaches.
 * @param {string} key - The name the file keeps its export under.
 * @returns {*} The file's own export.
 */
const ownExport = (key) => globalThis.lifted_own?.[key];

/** Forget what the fixture files kept, so a row reads only what the instance it built evaluated. */
const forgetOwn = () => {
	delete globalThis.lifted_own;
};

// What the last row kept does not stay on the worker once the file ends.
afterAll(forgetOwn);

/**
 * The same answers with the path of a node written without the folder it sits in.
 * @param {*} value - The answers.
 * @returns {string} Their JSON.
 */
const normal = (value) => JSON.stringify(value);

/**
 * The node at a path of the api.
 * @param {object} api - The api.
 * @param {string[]} at - The path walked.
 * @returns {*} The node.
 */
const reach = (api, at) => at.reduce((node, key) => node[key], api);

/**
 * What a value is, as the rows compare a value that stays one.
 * @param {*} value - The value.
 * @returns {Record<string, *>} A summary.
 */
const summary = (value) => ({
	type: typeof value,
	ctor: attempt(() => value?.constructor?.name ?? null),
	proxy: types.isProxy(value),
	json: attempt(() => JSON.stringify(value) ?? "undefined"),
	call: typeof value === "function" ? attempt(() => value()) : null
});

const boot = async (mode, runtime, extra = {}) => {
	const api = await slothlet({ base: join(FIX, "main"), mode, runtime, silent: true, ...extra });
	// A method that reads another module reads a loaded one: a lazy module is a stand-in until it has loaded.
	await api.vaultA;
	await api.vaultB;
	return api;
};

describe.each(setups)("lifted objects are nodes > $mode / $runtime", ({ mode, runtime }) => {
	let api;
	const cache = new Map();

	beforeAll(async () => {
		api = await boot(mode, runtime);
		await api.slothlet.api.add("mnt", join(FIX, "mount"));
		await api.slothlet.api.add("ap", join(FIX, "ap"));
		for (const name of ["ns", "ctl", "mnt", "ap"]) await api[name];
		// A lazy node answers once it has loaded; the rows read nodes, not stand-ins.
		for (const { lifted, control } of cases) {
			await lifted();
			await control();
		}
	});

	afterAll(async () => {
		await api?.shutdown?.();
	});

	const cases = [
		...[...OBJECTS, "secret"].map((key) => ({ site: "ns", key, at: ["ns", key], controlAt: ["ctl", key] })),
		{ site: "ns.deep", key: "secret", at: ["ns", "deep", "secret"], controlAt: ["ctl", "deep", "secret"] },
		{
			site: "mnt (directly at the mount point: not lifted, one level down)",
			key: "secret",
			at: ["mnt", "one", "secret"],
			controlAt: ["ctl", "secret"]
		},
		{ site: "ap", key: "secret", at: ["ap", "secret"], controlAt: ["ctl", "secret"] }
	].map((entry) => ({ ...entry, lifted: () => reach(api, entry.at), control: () => reach(api, entry.controlAt) }));

	describe.each(cases.map((entry) => [`${entry.site}.${entry.key}`, entry]))("%s", (_title, { lifted, control, at, controlAt }) => {
		const answers = (which) => {
			const id = `${which}`;
			return (
				(cache.get(lifted) ?? cache.set(lifted, {}).get(lifted))[id] ??
				((cache.get(lifted)[id] = probe(which === "lifted" ? lifted() : control())), cache.get(lifted)[id])
			);
		};

		it("is a proxy, as the reference is", () => {
			expect(types.isProxy(lifted())).toBe(types.isProxy(control()));
			expect(types.isProxy(lifted())).toBe(true);
		});

		it("is the same node every time", () => {
			expect(lifted()).toBe(lifted());
		});

		it("reports the path it was reached at, in full", () => {
			for (const [node, path] of [
				[lifted(), at],
				[control(), controlAt]
			]) {
				// A method reached through a module's own Proxy has no node of its own, so the path it reports is told by the file the
				// code is written in; `lib/shapes.mjs` is the file of every lifted node of this tree. It has to be a node of that file,
				// never another file's or another module's. The matrix below, which builds the Proxy where one node uses its file,
				// holds it to the exact path.
				const own = path[path.length - 1] === "ownProxy";
				const answers = probe(node);
				if (own) {
					const roots = path[0] === "ctl" ? ["ctl"] : ["ns", "mnt", "ap"];
					if (answers.who !== null) expect(roots.some((root) => answers.who === root || answers.who.startsWith(`${root}.`))).toBe(true);
					continue;
				}
				if (answers.who !== null) expect(answers.who).toBe([...path, "who"].join("."));
				if (answers.nestedWho !== null) expect(answers.nestedWho).toBe([...path, "nest", "deep", "who"].join("."));
			}
		});

		it.each(PAIR_FIELDS)("%s answers as the reference does", (field) => {
			expect(normal(answers("lifted")[field])).toBe(normal(answers("control")[field]));
		});
	});

	it.each(DATA)("%s stays what it is, as lazy leaves it", async (key) => {
		const other = await boot("lazy", runtime);
		try {
			await other.ns;
			await other.ns[key];
			await api.ns[key];
			expect(normal(summary(api.ns[key]))).toBe(normal(summary(other.ns[key])));
		} finally {
			await other.shutdown();
		}
	});

	it("a root-level folder is unchanged: nothing is lifted onto the root", async () => {
		const root = await slothlet({ base: join(FIX, "rootlevel"), mode, runtime, silent: true });
		try {
			const other = await slothlet({ base: join(FIX, "rootlevel"), mode: "lazy", runtime, silent: true });
			try {
				expect(Object.keys(root).sort()).toEqual(Object.keys(other).sort());
				expect(normal(summary(root.one?.secret))).toBe(normal(summary(other.one?.secret)));
			} finally {
				await other.shutdown();
			}
		} finally {
			await root.shutdown();
		}
	});
});

describe.each(setups)("permission rules reach a lifted object as they reach the reference > $mode / $runtime", ({ mode, runtime }) => {
	const VARIANTS = [
		{ name: "a deny on the folder", keys: ["secret", "plain"], rules: (f) => [{ caller: "reader.**", target: `${f}.**`, effect: "deny" }] },
		{
			name: "a deny on the member",
			keys: ["secret", "plain", "inst"],
			rules: (f) => [{ caller: "reader.**", target: `${f}.secret.**`, effect: "deny" }]
		},
		{
			name: "a deny on one exact path",
			keys: ["secret"],
			rules: (f) => [{ caller: "reader.**", target: `${f}.secret.token`, effect: "deny" }]
		},
		{
			name: "a deny on a nested path",
			keys: ["nested"],
			rules: (f) => [{ caller: "reader.**", target: `${f}.nested.nest.**`, effect: "deny" }]
		},
		{
			name: "a deny on a getter",
			keys: ["getterObj"],
			rules: (f) => [{ caller: "reader.**", target: `${f}.getterObj.g`, effect: "deny" }]
		},
		{ name: "a deny on a method", keys: ["secret"], rules: (f) => [{ caller: "reader.**", target: `${f}.secret.call`, effect: "deny" }] },
		{
			name: "the deny policy",
			policy: "deny",
			keys: ["secret", "plain"],
			rules: () => [{ caller: "friend.**", target: "**", effect: "allow" }]
		}
	];
	describe.each(VARIANTS)("$name", ({ keys, rules, policy }) => {
		let api;
		beforeAll(async () => {
			api = await boot(mode, runtime, {
				permissions: { mode: "on", policy: policy ?? "allow", rules: [...rules("ns"), ...rules("ctl")] }
			});
			await api.slothlet.api.add("reader", join(FIX, "main", "reader"), { id: "reader" });
			await api.slothlet.api.add("friend", join(FIX, "main", "friend"), { id: "friend" });
		});
		afterAll(async () => {
			await api?.shutdown?.();
		});

		describe.each(keys)("%s", (key) => {
			it.each(["reader", "friend"])("as %s: reaching the node answers as the reference does", async (who) => {
				const lifted = await api[who].look("ns", key);
				const control = await api[who].look("ctl", key);
				expect(normal(typeof lifted === "string" ? lifted : "node")).toBe(normal(typeof control === "string" ? control : "node"));
			});

			it.each(PAIR_FIELDS)("as reader: %s answers as the reference does", async (field) => {
				const lifted = await api.reader.look("ns", key);
				const control = await api.reader.look("ctl", key);
				const pick = (answer) => (typeof answer === "string" ? answer : answer[field]);
				expect(normal(pick(lifted))).toBe(normal(pick(control)));
			});

			it.each(["ns", "ctl"])("as friend: %s reports the path it was reached at, in full", async (folder) => {
				const answer = await api.friend.look(folder, key);
				// The expected shape first: a read the rules leave alone answers the record, never the code of a
				// refusal — a denied read fails here instead of passing the row silently.
				expect(answer !== null && typeof answer === "object").toBe(true);
				if (answer.who !== null) expect(answer.who).toBe(key === "ownProxy" ? `${folder}.${key}` : `${folder}.${key}.who`);
			});

			it.each(PAIR_FIELDS)("as friend (a reader the rules leave alone): %s answers as the reference does", async (field) => {
				const lifted = await api.friend.look("ns", key);
				const control = await api.friend.look("ctl", key);
				const pick = (answer) => (typeof answer === "string" ? answer : answer[field]);
				expect(normal(pick(lifted))).toBe(normal(pick(control)));
			});
		});
	});
});

describe.each(setups)("hooks and context reach a lifted object's methods > $mode / $runtime", ({ mode, runtime }) => {
	let api;
	afterEach(async () => {
		await api?.shutdown?.();
	});

	it("a before and an after hook on ns.secret.call fire once, as they do on the reference", async () => {
		api = await boot(mode, runtime, { hook: true });
		const fired = { ns: [], ctl: [] };
		for (const folder of ["ns", "ctl"]) {
			api.slothlet.hook.on(`${folder}.secret.call:before`, () => void fired[folder].push("before"));
			api.slothlet.hook.on(`${folder}.secret.call:after`, () => void fired[folder].push("after"));
		}
		await api.ns.secret.call();
		await api.ctl.secret.call();
		expect(fired.ns).toEqual(["before", "after"]);
		expect(fired.ctl).toEqual(["before", "after"]);
	});

	it("the context of a run is the context inside its methods, as for the reference", async () => {
		api = await boot(mode, runtime);
		const seen = await api.slothlet.context.run({ user: "u1" }, async () => [await api.ns.secret.ctx(), await api.ctl.secret.ctx()]);
		expect(seen).toEqual(["u1", "u1"]);
	});

	it("a method reports its own path when a module calls it, whoever calls", async () => {
		api = await boot(mode, runtime);
		await api.slothlet.api.add("friend", join(FIX, "main", "friend"), { id: "friend" });
		const lifted = await api.friend.look("ns", "secret");
		const control = await api.friend.look("ctl", "secret");
		expect(lifted.who).toBe("ns.secret.who");
		expect(control.who).toBe("ctl.secret.who");
	});
});

describe.each(setups)("a full run keeps what it writes through self > $mode / $runtime", ({ mode, runtime }) => {
	let api;
	beforeAll(async () => {
		api = await boot(mode, runtime);
		await api.slothlet.api.add("friend", join(FIX, "main", "friend"), { id: "friend" });
	});
	afterAll(async () => {
		await api?.shutdown?.();
	});

	it.each(["ns", "ctl"])("%s.secret: in a full run the write stays in the run", async (folder) => {
		const inside = await api.slothlet.context.run({}, () => api.friend.write(folder, "secret", 9));
		expect(inside).toBe(9);
		expect(await api.friend.readW(folder, "secret")).toBe("none");
		expect(api[folder].secret.w).toBeUndefined();
	});

	it.each(["ns", "ctl"])("%s.secret: in a partial run the write reaches the instance", async (folder) => {
		const inside = await api.slothlet.context.scope({
			context: {},
			isolation: "partial",
			fn: () => api.friend.write(folder, "secret", 11)
		});
		expect(inside).toBe(11);
		expect(await api.friend.readW(folder, "secret")).toBe(11);
		delete api[folder].secret.w;
	});

	it.each(["ns", "ctl"])("%s.secret: with no run the write reaches the instance", async (folder) => {
		expect(await api.friend.write(folder, "secret", 13)).toBe(13);
		expect(await api.friend.readW(folder, "secret")).toBe(13);
		delete api[folder].secret.w;
	});
});

describe.each(setups)("a lifted object through reload, removal and collisions > $mode / $runtime", ({ mode, runtime }) => {
	let api;
	afterEach(async () => {
		await api?.shutdown?.();
	});

	it("after a reload, the lifted node answers as the reference does", async () => {
		api = await boot(mode, runtime);
		await api.ns.secret;
		await api.slothlet.reload();
		await api.ns.secret;
		await api.ctl.secret;
		expect(types.isProxy(api.ns.secret)).toBe(true);
		expect(probe(api.ns.secret).who).toBe("ns.secret.who");
		expect(probe(api.ctl.secret).who).toBe("ctl.secret.who");
		for (const field of PAIR_FIELDS) expect(normal(probe(api.ns.secret)[field])).toBe(normal(probe(api.ctl.secret)[field]));
	});

	it("a rule still reaches it after a reload", async () => {
		api = await boot(mode, runtime, {
			permissions: {
				mode: "on",
				policy: "allow",
				rules: [
					{ caller: "reader.**", target: "ns.secret.**", effect: "deny" },
					{ caller: "reader.**", target: "ctl.secret.**", effect: "deny" }
				]
			}
		});
		await api.slothlet.api.add("reader", join(FIX, "main", "reader"), { id: "reader" });
		await api.slothlet.reload();
		const lifted = await api.reader.look("ns", "secret");
		const control = await api.reader.look("ctl", "secret");
		expect(normal(lifted)).toBe(normal(control));
	});

	it("removing the lifted member answers as removing the reference does", async () => {
		api = await boot(mode, runtime);
		await api.ns.secret;
		const removeNs = await attempt(() => api.slothlet.api.remove("ns.secret"));
		const removeCtl = await attempt(() => api.slothlet.api.remove("ctl.secret"));
		expect(normal(removeNs)).toBe(normal(removeCtl));
		expect(api.ns.secret === undefined).toBe(api.ctl.secret === undefined);
	});

	it.each(["merge", "skip", "replace", "warn", "error"])(
		"two lifted files exporting one name, collision mode %s, answer as lazy answers",
		async (collision) => {
			const answerOf = async (m) => {
				try {
					const instance = await boot(m, runtime, { api: { collision } });
					try {
						await instance.ns;
						return { threw: null, secret: summary(instance.ns.secret), twice: summary(instance.ns.twice) };
					} finally {
						await instance.shutdown();
					}
				} catch (error) {
					return { threw: error?.code ?? error?.name ?? "threw" };
				}
			};
			expect(normal(await answerOf(mode))).toBe(normal(await answerOf("lazy")));
		}
	);
});

const LAYOUTS = [
	{ name: "three", note: "the smallest layout that lifts: three files, one named, two default", at: ["ns", "secret"] },
	{ name: "one-default", note: "one default: nothing is lifted, the member stays under its file", at: ["ns", "one", "secret"] },
	{
		name: "named-has-default",
		note: "the file with the named export has a default too: it stays under its file",
		at: ["ns", "one", "secret"]
	},
	{ name: "named-like-folder", note: "the file is named like its folder", at: ["ns", "secret"] },
	{ name: "order-after", note: "ns/{a,ns,z}: the file with the named export sorts after the self-named file", at: ["ns", "secret"] },
	{ name: "order-before", note: "ns/{a,c,ns}: the file with the named export sorts before the self-named file", at: ["ns", "secret"] },
	{ name: "addapi-own-first", note: "aa/{aa,addapi}: the folder's own file sorts before the addapi file", at: ["aa", "secret"] }
];

describe.each(setups)("neighbouring layouts answer as the reference does > $mode / $runtime", ({ mode, runtime }) => {
	describe.each(LAYOUTS)("$name ($note)", ({ name, at }) => {
		it("reports the path it was reached at, in full", async () => {
			const api = await slothlet({ base: join(FIX, "layouts", name), mode, runtime, silent: true });
			try {
				await api[at[0]];
				const node = await reach(api, at);
				expect(probe(node).who).toBe([...at, "who"].join("."));
			} finally {
				await api.shutdown();
			}
		});

		it.each(PAIR_FIELDS)("%s", async (field) => {
			const api = await slothlet({ base: join(FIX, "layouts", name), mode, runtime, silent: true });
			try {
				await api[at[0]];
				await api.ctl;
				const node = await reach(api, at);
				const control = await api.ctl.secret;
				expect(normal(probe(node)[field])).toBe(normal(probe(control)[field]));
			} finally {
				await api.shutdown();
			}
		});
	});

	it.each([
		["a subfolder of a mount", "mount-sub", ["mnt", "sub", "secret"]],
		["directly at the mount point", "mount", ["mnt", "one", "secret"]]
	])("%s reports the path it was reached at, in full, and answers as the reference does", async (_note, dir, at) => {
		const api = await boot(mode, runtime);
		try {
			await api.slothlet.api.add("mnt", join(FIX, dir === "mount" ? "mount" : join("layouts", dir)));
			await api.mnt;
			const node = await reach(api, at);
			const control = await api.ctl.secret;
			expect(probe(node).who).toBe([...at, "who"].join("."));
			expect(probe(control).who).toBe("ctl.secret.who");
			for (const field of PAIR_FIELDS) expect(normal(probe(node)[field])).toBe(normal(probe(control)[field]));
		} finally {
			await api.shutdown();
		}
	});
});

describe.each(setups.flatMap((setup) => ["off", "on"].map((perm) => ({ ...setup, perm }))))(
	"an allowed change in a full run stays in the run > $mode / $runtime / permissions $perm",
	({ mode, runtime, perm }) => {
		const OPS = [
			["newMember", "plain"],
			["replace", "plain"],
			["nested", "nested"],
			["push", "arr"],
			["remove", "plain"],
			["define", "plain"],
			["freeze", "plain"]
		];
		it.each(OPS)("%s on a lifted %s: the run keeps it, the instance does not, and the reference agrees", async (op, key) => {
			const api = await boot(mode, runtime, perm === "on" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {});
			try {
				await api.slothlet.api.add("friend", join(FIX, "main", "friend"), { id: "friend" });
				await api.ns[key];
				await api.ctl[key];
				const before = { ns: normal(probe(api.ns[key])), ctl: normal(probe(api.ctl[key])) };
				const inside = {};
				await api.slothlet.context.run({}, async () => {
					inside.ns = await api.friend.mutate("ns", key, op);
					inside.ctl = await api.friend.mutate("ctl", key, op);
				});
				expect(normal(inside.ns)).toBe(normal(inside.ctl));
				expect(normal(probe(api.ns[key]))).toBe(before.ns);
				expect(normal(probe(api.ctl[key]))).toBe(before.ctl);
				expect(Object.isFrozen(api.ns[key])).toBe(false);
			} finally {
				await api.shutdown();
			}
		});
	}
);

describe.each(setups)("a :read rule reaches a lifted object as it reaches the reference > $mode / $runtime", ({ mode, runtime }) => {
	const TARGETS = [(f) => `${f}.**:read`, () => "**:read", (f) => `${f}.secret.**:read`, (f) => `${f}.secret.token:read`];
	it.each(TARGETS.map((target, index) => [index, target]))("target form %s", async (_index, target) => {
		const api = await boot(mode, runtime, {
			permissions: {
				mode: "on",
				policy: "allow",
				rules: ["ns", "ctl"].map((folder) => ({ caller: "reader.**", target: target(folder), effect: "deny" }))
			}
		});
		try {
			await api.slothlet.api.add("reader", join(FIX, "main", "reader"), { id: "reader" });
			const lifted = await api.reader.look("ns", "secret");
			const control = await api.reader.look("ctl", "secret");
			const differing =
				typeof lifted === "string" || typeof control === "string"
					? []
					: PAIR_FIELDS.filter((field) => normal(lifted[field]) !== normal(control[field]));
			expect(typeof lifted === "string" ? lifted : "node").toBe(typeof control === "string" ? control : "node");
			expect(differing.map((field) => `${field}: ${normal(lifted[field])} vs ${normal(control[field])}`)).toEqual([]);
		} finally {
			await api.shutdown();
		}
	});
});

/** An object answer, as the rows summarize one. */
const objectAnswer = (value, json = JSON.stringify(value)) => ({
	type: "object",
	ctor: "Object",
	json,
	call: null,
	keys: Object.keys(value).sort()
});
const TEXT = { type: "string", ctor: "String", json: '"text"', call: null, keys: ["0", "1", "2", "3"] };
const functionAnswer = (keys) => ({ type: "function", ctor: "Function", json: "undefined", call: "f", keys });
const MAP = { type: "object", ctor: "Map", json: "{}", call: null, keys: [] };
const arrayAnswer = (items) => ({
	type: "object",
	ctor: "Array",
	json: JSON.stringify(items),
	call: null,
	keys: items.map((_, i) => `${i}`)
});
const REFUSED = "COLLISION_ERROR";

// What each pair answers per collision mode, written out. The first file loads first: it keeps the slot under merge, skip and
// warn (warn merges as merge does), the second takes it under merge-replace and replace, and `error` refuses the build. A
// value that stays a value (a string, a Map, a function) takes no members from the other file in a merge.
// Merge-replace of two array nodes keeps the first one's overlapping elements, where the same pair of objects overwrites them.
// That is the existing node-against-node merge (#1992), not this change, so the cell pins no answer for the value.
const UNPINNED = Symbol("unpinned");

const DUPS = [
	[
		"dup-obj-obj",
		"object, then object",
		{ a: 1, x: 1 },
		{
			merge: objectAnswer({ a: 1, x: 1, y: 2 }),
			"merge-replace": objectAnswer({ x: 1, a: 2, y: 2 }),
			replace: objectAnswer({ a: 2, y: 2 }),
			skip: objectAnswer({ a: 1, x: 1 }),
			warn: objectAnswer({ a: 1, x: 1, y: 2 }),
			error: REFUSED
		}
	],
	[
		"dup-obj-str",
		"object, then string",
		{ a: 1, x: 1 },
		{
			merge: objectAnswer({ a: 1, x: 1 }),
			"merge-replace": TEXT,
			replace: TEXT,
			skip: objectAnswer({ a: 1, x: 1 }),
			warn: objectAnswer({ a: 1, x: 1 }),
			error: REFUSED
		}
	],
	[
		"dup-str-obj",
		"string, then object",
		"text",
		{
			merge: TEXT,
			"merge-replace": objectAnswer({ a: 2, y: 2 }),
			replace: objectAnswer({ a: 2, y: 2 }),
			skip: TEXT,
			warn: TEXT,
			error: REFUSED
		}
	],
	[
		"dup-obj-fn",
		"object, then function",
		{ a: 1, x: 1 },
		{
			merge: functionAnswer(["a", "x"]),
			"merge-replace": functionAnswer(["a", "x"]),
			replace: functionAnswer([]),
			skip: objectAnswer({ a: 1, x: 1 }),
			warn: functionAnswer(["a", "x"]),
			error: REFUSED
		}
	],
	[
		"dup-fn-str",
		"function, then string",
		null,
		{
			merge: functionAnswer([]),
			"merge-replace": TEXT,
			replace: TEXT,
			skip: functionAnswer([]),
			warn: functionAnswer([]),
			error: REFUSED
		}
	],
	[
		"dup-obj-map",
		"object, then Map",
		{ a: 1, x: 1 },
		{
			merge: objectAnswer({ a: 1, x: 1 }),
			"merge-replace": MAP,
			replace: MAP,
			skip: objectAnswer({ a: 1, x: 1 }),
			warn: objectAnswer({ a: 1, x: 1 }),
			error: REFUSED
		}
	],
	[
		"dup-arr-arr",
		"array, then array",
		[1, 2],
		{
			merge: arrayAnswer([1, 2]),
			"merge-replace": UNPINNED,
			replace: arrayAnswer([3]),
			skip: arrayAnswer([1, 2]),
			warn: arrayAnswer([1, 2]),
			error: REFUSED
		}
	]
];

describe.each(setupsByPermissions)(
	"two lifted files exporting one name answer as written out > $mode / $runtime / permissions $perm",
	({ mode, runtime, perm }) => {
		describe.each(["merge", "merge-replace", "replace", "skip", "warn", "error"])("collision mode %s", (collision) => {
			it.each(DUPS)("%s (%s)", async (name, _note, original, answers) => {
				forgetOwn();
				let api = null;
				let refused = null;
				try {
					api = await slothlet({
						base: join(FIX, "layouts", name),
						mode,
						runtime,
						silent: true,
						...permissionsOf(perm),
						api: { collision }
					});
					await api.ns;
					await api.ns.dup;
				} catch (error) {
					refused = error?.code ?? error?.name ?? "threw";
				}
				try {
					const expected = answers[collision];
					if (expected === REFUSED) {
						expect(refused).toBe(REFUSED);
					} else if (expected === UNPINNED) {
						expect(refused).toBeNull();
					} else {
						expect(refused).toBeNull();
						const answer = summary(api.ns.dup);
						expect({
							type: answer.type,
							ctor: answer.ctor,
							json: answer.json,
							call: answer.call,
							keys: attempt(() => Object.keys(api.ns.dup ?? {}).sort())
						}).toEqual(expected);
					}
					// The first file's own export, as the file evaluated it, is never changed by the second.
					const first = ownExport(name);
					expect(first).not.toBeUndefined();
					if (typeof first === "function") {
						expect([first(), Object.keys(first)]).toEqual(["f", []]);
					} else expect(JSON.parse(JSON.stringify(first))).toEqual(original);
					// The second file's own function is never written into either.
					if (name === "dup-obj-fn" && refused === null) {
						const second = ownExport("dup-obj-fn:second");
						expect(typeof second).toBe("function");
						expect(Object.keys(second)).toEqual([]);
					}
				} finally {
					await api?.shutdown?.();
				}
			});
		});
	}
);

describe.each(setups)("a module's own exported object keeps its members after the build > $mode / $runtime", ({ mode, runtime }) => {
	it("the object a lifted file exports still holds every member, and the api's node answers", async () => {
		forgetOwn();
		const api = await boot(mode, runtime);
		try {
			await api.ns.plain;
			// The object the file evaluated, read where the file kept it, still has every member a fresh one has.
			const own = ownExport("main_plain");
			expect(Object.keys(own).sort()).toEqual(Object.keys(SHAPES.plain()).sort());
			expect(Object.keys(own).length).toBeGreaterThan(3);
			expect(own.token).toBe("S");
			expect(api.ns.plain.token).toBe("S");
		} finally {
			await api.shutdown();
		}
	});
});

// What a method of each shape reports and may read, called by the host and by a module. The lifted object and the same shape
// as a default export of a file of its own are built in the same test, and each is held to the written-out answer, so both
// being wrong cannot pass. The node's own code (`ns.**`) is denied vault A and allowed vault B; the calling module (`friend.**`)
// is denied vault B and allowed vault A: a method that runs as its own node reads B and not A.
const WHO_SHAPES = ["plain", "inst", "getterObj", "instPrivate", "ownProxy"];
const WHO_RULES = [
	{ caller: "ns.**", target: "vaultA.**", effect: "deny" },
	{ caller: "friend.**", target: "vaultB.**", effect: "deny" }
];

describe.each(setups)("a method reports its own path and runs with its own rights > $mode / $runtime", ({ mode, runtime }) => {
	let lifted;
	let ordinary;
	const reads = (shape, caller) => ({
		a: "ERR PERMISSION_DENIED",
		// A module's own Proxy runs as its module under its caller as well: both have to be allowed.
		b: shape === "ownProxy" && caller === "friend" ? "ERR PERMISSION_DENIED" : "vaultB"
	});

	beforeAll(async () => {
		const permissions = { mode: "on", policy: "allow", rules: WHO_RULES };
		lifted = await slothlet({ base: join(FIX, "main"), mode, runtime, silent: true, permissions });
		await lifted.slothlet.api.add("friend", join(FIX, "main", "friend"), { id: "friend" });
		ordinary = await slothlet({ base: join(FIX, "layouts", "ref"), mode, runtime, silent: true, permissions });
		for (const api of [lifted, ordinary]) {
			await api.ns;
			await api.vaultA;
			await api.vaultB;
		}
	});

	afterAll(async () => {
		await lifted?.shutdown?.();
		await ordinary?.shutdown?.();
	});

	const answerOf = async (api, key, caller) => {
		if (caller === "friend") {
			const answer = await api.friend.invokeAll("ns", key);
			return { who: answer.who, reads: answer.reads };
		}
		const node = await api.ns[key];
		const read = await node.reads();
		return { who: await node.who(), reads: `a=${read.a} b=${read.b}` };
	};

	describe.each(WHO_SHAPES)("%s", (shape) => {
		it.each(["host", "friend"])("called by the %s", async (caller) => {
			const expectedReads = reads(shape, caller);
			const expectedText = `a=${expectedReads.a} b=${expectedReads.b}`;
			const liftedAnswer = await answerOf(lifted, shape, caller);
			const ordinaryAnswer = await answerOf(ordinary, `s_${shape}`, caller);
			expect(liftedAnswer.who).toBe(shape === "ownProxy" ? `ns.${shape}` : `ns.${shape}.who`);
			expect(ordinaryAnswer.who).toBe(shape === "ownProxy" ? `ns.s_${shape}` : `ns.s_${shape}.who`);
			expect(liftedAnswer.reads).toBe(expectedText);
			expect(ordinaryAnswer.reads).toBe(expectedText);
		});

		it("is the same node on every read, as the ordinary file's is", async () => {
			const same = async (api, key) => {
				const host = (await api.ns[key]) === (await api.ns[key]);
				const viaSelf = await api.friend.same("ns", key);
				return { host, viaSelf };
			};
			const liftedSame = await same(lifted, shape);
			const ordinarySame = await same(ordinary, `s_${shape}`);
			expect(liftedSame.host).toBe(true);
			expect(ordinarySame.host).toBe(true);
			expect(liftedSame.viaSelf).toBe(ordinarySame.viaSelf);
		});
	});
});

// A module and a node that are written with one helper file: a module that imports the file the shapes are written in cannot be
// told from them by where the code is, so a method of a class instance, a getter object, a private-field class or a module's own
// Proxy, called from that module, reports the module and runs with its rights. The ordinary default-export file does the same, so
// this is how a shared helper behaves, not a part of lifting; the rows keep it written down. A plain object's methods are nodes of
// their own and are told apart.
describe.each(setups)("a module and a node sharing a helper file > $mode / $runtime", ({ mode, runtime }) => {
	let api;
	beforeAll(async () => {
		api = await slothlet({
			base: join(FIX, "layouts", "overlap"),
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: WHO_RULES }
		});
		await api.ns;
		await api.vaultA;
		await api.vaultB;
	});
	afterAll(async () => {
		await api?.shutdown?.();
	});

	it.each([
		["lifted", "plain", "plain"],
		["lifted", "inst", "inst"],
		["lifted", "getterObj", "getterObj"],
		["ordinary", "plain", "s_plain"],
		["ordinary", "inst", "s_inst"],
		["ordinary", "getterObj", "s_getterObj"]
	])("%s %s: the host gets its own path and rights; the module that imports the helper file does not", async (_kind, shape, key) => {
		const node = await api.ns[key];
		const host = await node.who();
		expect(host).toBe(`ns.${key}.who`);
		const read = await node.reads();
		expect([read.a, read.b]).toEqual(["ERR PERMISSION_DENIED", "vaultB"]);
		const viaModule = await api.friend.invokeAll("ns", key);
		if (shape === "plain") {
			expect(viaModule.who).toBe(`ns.${key}.who`);
			expect(viaModule.reads).toBe("a=ERR PERMISSION_DENIED b=vaultB");
		} else {
			expect(viaModule.who).toBe("friend.invokeAll");
			expect(viaModule.reads).toBe("a=ERR PERMISSION_DENIED b=ERR PERMISSION_DENIED");
		}
	});
});

describe.each(setups)(
	"a lifted object with a `then` member stops the build, as a default export does > $mode / $runtime",
	({ mode, runtime }) => {
		it("the ordinary default export is refused as MODULE_THENABLE_EXPORT", async () => {
			const outcome = await slothlet({ base: join(FIX, "layouts", "thenable-ordinary"), mode, runtime, silent: true }).then(
				async (api) => {
					try {
						await api.ns;
						await api.ns.box;
						return "built";
					} catch (error) {
						return error?.code ?? error?.name;
					} finally {
						await api.shutdown();
					}
				},
				(error) => error?.code ?? error?.name
			);
			expect(outcome).toBe("MODULE_THENABLE_EXPORT");
		});

		it("the lifted one is refused as MODULE_THENABLE_EXPORT as well", async () => {
			const outcome = await slothlet({ base: join(FIX, "layouts", "thenable"), mode, runtime, silent: true }).then(
				async (api) => {
					try {
						await api.ns;
						await api.ns.box;
						return "built";
					} catch (error) {
						return error?.code ?? error?.name;
					} finally {
						await api.shutdown();
					}
				},
				(error) => error?.code ?? error?.name
			);
			expect(outcome).toBe("MODULE_THENABLE_EXPORT");
		});
	}
);

describe.each(setups)(
	"a lifted object is not the module's own object, as a default export is not > $mode / $runtime",
	({ mode, runtime }) => {
		it("`api.ns.plain === the exported object` is false for the lifted one and for the ordinary default export", async () => {
			forgetOwn();
			const lifted = await slothlet({ base: join(FIX, "main"), mode, runtime, silent: true });
			const ordinary = await slothlet({ base: join(FIX, "layouts", "ref"), mode, runtime, silent: true });
			try {
				await lifted.ns.plain;
				await ordinary.ns.s_plain;
				// An eager build gives the node of the export, never the export itself; lazy answers as eager does here.
				const own = ownExport("main_plain");
				const ordinaryOwn = ownExport("s_plain");
				expect(own).toBeTypeOf("object");
				expect(ordinaryOwn).toBeTypeOf("object");
				expect(lifted.ns.plain === own).toBe(false);
				expect(ordinary.ns.s_plain === ordinaryOwn).toBe(false);
			} finally {
				await lifted.shutdown();
				await ordinary.shutdown();
			}
		});
	}
);

describe.each(setups)("a lifted getter that reads self answers as lazy does > $mode / $runtime", ({ mode, runtime }) => {
	it("the getter's answer comes through self, in eager as in lazy", async () => {
		const api = await slothlet({ base: join(FIX, "layouts", "self-getter"), mode, runtime, silent: true });
		try {
			await api.h;
			// Awaiting a lazy folder first is the caller's job; the getter reads a member of util.g.
			await api.util.g;
			const lone = await api.h.lone;
			expect(lone.w).toBe("w");
		} finally {
			await api.shutdown();
		}
	});
});

describe.each(setups)(
	"two lifted files exporting one name with a getter keep the first, and the load does not fail > $mode / $runtime",
	({ mode, runtime }) => {
		it("the first file's accessor answers, and its own field is untouched", async () => {
			forgetOwn();
			const api = await slothlet({ base: join(FIX, "layouts", "dup-getter"), mode, runtime, silent: true });
			try {
				const acc = await api.h.acc;
				expect(acc.v).toBe(0);
				expect(ownExport("dup-getter")._v).toBe(0);
			} finally {
				await api.shutdown();
			}
		});
	}
);

/**
 * What a build of the two same-name getter files under the `error` collision mode throws, `null` when it does not.
 * Eager refuses at the build; lazy defers the collision to the load of the folder, so the await is where it surfaces there.
 * @param {{ mode: string, runtime: string, perm: string }} setup - The setup to build with.
 * @returns {Promise<string|null>} The error's code.
 */
const refusedBuild = async ({ mode, runtime, perm }) => {
	let api = null;
	try {
		api = await slothlet({
			base: join(FIX, "layouts", "dup-getter"),
			mode,
			runtime,
			silent: true,
			...permissionsOf(perm),
			api: { collision: "error" }
		});
		await api.h;
		return null;
	} catch (error) {
		return error?.code ?? error?.name ?? "threw";
	} finally {
		await api?.shutdown?.();
	}
};

describe.each(setups)(
	"a getter in a lifted-name collision reads as plain JS answers, with permissions on > $mode / $runtime",
	({ mode, runtime }) => {
		// The first file's `_v` is 0, the second's 1. Plain JS answers with the member the surviving getter
		// reads as its own: the first file keeps the slot under merge, warn and skip (0), the second takes it
		// under replace and merge-replace (1) — written out per collision mode, so a build that is refused
		// cannot pass the row silently.
		it.each([
			["replace", 1],
			["merge", 0],
			["merge-replace", 1],
			["warn", 0],
			["skip", 0]
		])("collision mode %s answers %i", async (collision, expected) => {
			const api = await slothlet({
				base: join(FIX, "layouts", "dup-getter"),
				mode,
				runtime,
				silent: true,
				permissions: { mode: "on", policy: "allow", rules: [] },
				api: { collision }
			});
			try {
				await api.h;
				expect(api.h.acc.v).toBe(expected);
			} finally {
				await api.shutdown();
			}
		});

		it("collision mode error refuses the build as COLLISION_ERROR", async () => {
			expect(await refusedBuild({ mode, runtime, perm: "on" })).toBe("COLLISION_ERROR");
		});
	}
);

describe.each(setups)(
	"a getter in a lifted-name collision reads as plain JS answers, with permissions off > $mode / $runtime",
	({ mode, runtime }) => {
		// The same written-out answers with the permission system off: the first file keeps the slot under
		// merge, warn and skip (0), the second takes it under replace and merge-replace (1).
		it.each([
			["replace", 1],
			["merge", 0],
			["merge-replace", 1],
			["warn", 0],
			["skip", 0]
		])("collision mode %s answers %i", async (collision, expected) => {
			const api = await slothlet({
				base: join(FIX, "layouts", "dup-getter"),
				mode,
				runtime,
				silent: true,
				api: { collision }
			});
			try {
				await api.h;
				expect(api.h.acc.v).toBe(expected);
			} finally {
				await api?.shutdown?.();
			}
		});

		it("collision mode error refuses the build as COLLISION_ERROR", async () => {
			expect(await refusedBuild({ mode, runtime, perm: "off" })).toBe("COLLISION_ERROR");
		});
	}
);

describe.each(setupsByPermissions)(
	"two lifted files exporting one name where the first stays a value answer as the documented rule says > $mode / $runtime / permissions $perm",
	({ mode, runtime, perm }) => {
		// The answers are written out per pair and mode: the first loaded keeps the slot under merge, skip and warn, the
		// second takes it under merge-replace and replace, and `error` refuses the build with COLLISION_ERROR. A value that
		// stays a value (a `Map`, `null`) holds no members to merge, so the first file's export is never written into.
		describe.each([
			["dup-map-obj", "a Map, then an object"],
			["dup-null-obj", "null, then an object"]
		])("%s", (name, _) => {
			it.each([
				["merge", "first"],
				["merge-replace", "second"],
				["replace", "second"],
				["skip", "first"],
				["warn", "first"],
				["error", "refused"]
			])("collision mode %s: %s wins", async (collision, winner) => {
				forgetOwn();
				let api = null;
				let refused = null;
				try {
					api = await slothlet({
						base: join(FIX, "layouts", name),
						mode,
						runtime,
						silent: true,
						...permissionsOf(perm),
						api: { collision }
					});
					await api.ns;
				} catch (error) {
					refused = error?.code ?? error?.name ?? "threw";
				}
				try {
					if (winner === "refused") {
						// Eager refuses at the build; lazy defers the collision to the load of the folder, so the await above is
						// where the refusal surfaces there.
						expect(refused).toBe("COLLISION_ERROR");
						return;
					}
					expect(refused).toBe(null);
					const dup = await api.ns.dup;
					if (winner === "first") {
						if (name === "dup-map-obj") {
							expect(dup).toBeInstanceOf(Map);
							expect(dup.get("k")).toBe("v");
							expect(Object.keys(dup).sort()).toEqual([]);
						} else expect(dup).toBeNull();
					} else expect(Object.keys(dup).sort()).toEqual(["b", "y"]);
					// The first file's own export, as the file evaluated it, is never changed by the second.
					const first = ownExport(name);
					expect(name in globalThis.lifted_own).toBe(true);
					if (name === "dup-map-obj") {
						expect(first).toBeInstanceOf(Map);
						expect([...first.keys()]).toEqual(["k"]);
					} else expect(first).toBeNull();
				} finally {
					await api?.shutdown?.();
				}
			});
		});
	}
);
