/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/inline-self-reference-deny.test.vitest.mjs
 *	@Date: 2026-12-21T18:51:57-08:00 (1797907917)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T01:16:32-08:00 (1798449392)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A deny beneath an added object holds through the object's own reference, as it does for a file's
 * export (#1951).
 *
 * @description
 * Fixture `api_test_1951_self_reference_deny`: `reader` reads every route a self-reference under `syn.x` opens;
 * the test adds the object inline (`api.slothlet.api.add("syn", { exports: { x } })`) and, for the same shapes,
 * from a folder (`api_tests/api_test_1951_self_reference_deny/mods/<shape>/syn.mjs`). A deny rule on `syn.x.**`
 * and one on the member's own path (`syn.x.secret`) both hold through the reference, in eager and lazy mode, in
 * both runtimes, under both values of `permissions.caller.attribution`: a read, a write and a delete through
 * `self.syn.x.self` are refused where the direct read is, the reference answers as the node itself, and the keys
 * and the descriptor a reader lists through it are the ones the file-export shape lists. A reader no rule denies
 * reads plain JavaScript through the reference. An array that holds the object and a class instance that holds
 * itself answer as the node does, as they already do for a file's export. A second pass adds the other shapes
 * a reference comes in — an object that refers to itself, a two-object ring, a value two steps from the
 * object, a function holding it, and a child holding its parent — and reads every route an inline add answers
 * under a deny on `**`, on the member's own path and with no rule: the folder add is the reference, and every
 * cell the inline add answers, the folder add answers the same.
 *
 * @module tests/vitests/suites/permissions/inline-self-reference-deny
 */

import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const READER_BASE = path.resolve("api_tests/api_test_1951_self_reference_deny/api");
const MODS = path.resolve("api_tests/api_test_1951_self_reference_deny/mods");

/** The refusal the denied reads are answered with. */
const DENIED = "throw: PERMISSION_DENIED";

/** The configs the rows run under: eager/lazy, async/live, and both values of `caller.attribution`. */
const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["precise", "fast"].map((attribution) => ({ mode, runtime, attribution })))
);

/** A deny on the node's whole subtree, and a deny on the member's own path. */
const RULES = {
	all: [{ caller: "reader.**", target: "syn.x.**", effect: "deny" }],
	member: [{ caller: "reader.**", target: "syn.x.secret", effect: "deny" }]
};

/** The shapes the added object takes, built inline and mounted from a folder. */
const SHAPES = {
	self: {
		inline: () => {
			const x = { secret: "s" };
			x.self = x;
			return { x };
		},
		folder: path.resolve(MODS, "self")
	},
	array: {
		inline: () => {
			const x = { secret: "s" };
			x.list = [x];
			return { x };
		},
		folder: path.resolve(MODS, "array")
	},
	inst: {
		inline: () => {
			class C {
				constructor() {
					this.me = this;
				}
			}
			const x = { secret: "s", inst: new C() };
			return { x };
		},
		folder: path.resolve(MODS, "inst")
	},
	ring: {
		inline: () => {
			const x = { secret: "x" };
			const y = { secret: "y" };
			x.peer = y;
			y.peer = x;
			return { x };
		},
		folder: path.resolve(MODS, "ring")
	},
	ring2: {
		inline: () => {
			const x = { secret: "x" };
			const y = { secret: "y" };
			x.peer = y;
			y.peer = x;
			return { x, y };
		}
	},
	ring3: {
		inline: () => {
			const x = { secret: "x" };
			const y = { secret: "y" };
			const z = { secret: "z" };
			x.peer = y;
			y.peer = z;
			z.peer = x;
			return { x, y, z };
		}
	},
	two: {
		inline: () => {
			const x = { secret: "s" };
			x.a = { b: { root: x } };
			return { x };
		},
		folder: path.resolve(MODS, "two")
	},
	fn: {
		inline: () => {
			const x = { secret: "s" };
			x.fn = function () {};
			x.fn.owner = x;
			return { x };
		},
		folder: path.resolve(MODS, "fn")
	},
	child: {
		inline: () => {
			const x = { secret: "s" };
			x.a = {};
			x.a.me = x;
			return { x };
		},
		folder: path.resolve(MODS, "child")
	},
	nested: {
		inline: () => {
			const x = { secret: "s", c: { secret: "c" } };
			x.c.self = x.c;
			return { x };
		}
	},
	members: {
		inline: () => {
			const a = { secret: "a" };
			const b = { secret: "b" };
			a.peer = b;
			b.peer = a;
			return { x: { a, b } };
		}
	},
	map: {
		inline: () => {
			const map = { x: { secret: "s" }, y: { secret: "y" } };
			map.x.root = map;
			return map;
		}
	},
	twice: {
		inline: () => {
			const o = { secret: "s" };
			o.self = o;
			return { x: o, y: o };
		}
	},
	paths: {
		inline: () => {
			const o = { secret: "s" };
			o.self = o;
			return { x: { p: o, q: o } };
		}
	}
};

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
});

/**
 * Load an instance and mount one shape at `syn`, inline or from a folder.
 * @param {{mode: string, runtime: string, attribution: string}} config - The config the row runs under.
 * @param {Array<{caller: string, target: string, effect: string}>|null} rules - The deny rules, or null for a reader no rule denies.
 * @param {"inline"|"folder"} mount - How the shape is added.
 * @param {"self"|"array"|"inst"|"ring"|"two"|"fn"|"child"} shape - Which shape to add.
 * @param {boolean} [generic=false] - Read the shape-generic routes (`reader.routes`) instead of the self-and-holders
 *   routes (`reader.probe`), and report what the host's own read of the member answered after the reader ran.
 * @returns {Promise<Object<string, string>>} What the reader's routes answered.
 */
async function probe(config, rules, mount, shape, generic = false) {
	const spec = SHAPES[shape];
	api = await slothlet({
		base: READER_BASE,
		mode: config.mode,
		runtime: config.runtime,
		silent: true,
		permissions: {
			policy: "allow",
			...(rules ? { rules, caller: { attribution: config.attribution } } : {})
		}
	});
	if (mount === "inline") {
		await api.slothlet.api.add("syn", { exports: spec.inline() }, { id: "syn" });
	} else {
		await api.slothlet.api.add("syn", spec.folder, { id: "syn" });
	}
	const read = generic ? await api.reader.routes(shape) : await api.reader.probe();
	if (generic) {
		try {
			read.hostAfter = String(api.syn.x.secret);
		} catch (error) {
			read.hostAfter = `throw: ${error?.code ?? String(error)}`;
		}
	}
	return read;
}

describe.each(CONFIGS)(
	"a deny beneath an added object holds through the object's own reference ($mode, $runtime, $attribution)",
	(config) => {
		it("a deny on ** refuses every read through the reference of an object the host adds inline", async () => {
			const read = await probe(config, RULES.all, "inline", "self");
			expect(read.direct).toBe(DENIED);
			expect(read.selfRead).toBe(DENIED);
			expect(read.selfTwice).toBe(DENIED);
			expect(read.selfThrice).toBe(DENIED);
			expect(read.selfIdentity).toBe("node");
			expect(read.selfWrite).toBe(DENIED);
			expect(read.selfDelete).toBe(DENIED);
			expect(read.selfReadAfter).toBe(DENIED);
		});

		it("a deny on the member's own path refuses the same reads, and lists what the file-export shape lists", async () => {
			const read = await probe(config, RULES.member, "inline", "self");
			expect(read.direct).toBe(DENIED);
			expect(read.selfRead).toBe(DENIED);
			expect(read.selfTwice).toBe(DENIED);
			expect(read.selfThrice).toBe(DENIED);
			expect(read.selfIdentity).toBe("node");
			expect(read.selfHas).toBe("ok: true");
			expect(read.selfKeys).toBe("ok: self");
			expect(read.selfDescriptor).toBe("undefined");
			expect(read.selfWrite).toBe(DENIED);
			expect(read.selfDelete).toBe(DENIED);
			expect(read.selfReadAfter).toBe(DENIED);
		});

		it("a folder add answers the same under a deny on ** and on the member's own path", async () => {
			const all = await probe(config, RULES.all, "folder", "self");
			expect(all.selfRead).toBe(DENIED);
			expect(all.selfTwice).toBe(DENIED);
			expect(all.selfThrice).toBe(DENIED);
			expect(all.selfIdentity).toBe("node");
			expect(all.selfWrite).toBe(DENIED);
			expect(all.selfDelete).toBe(DENIED);
			const member = await probe(config, RULES.member, "folder", "self");
			expect(member.selfRead).toBe(DENIED);
			expect(member.selfKeys).toBe("ok: self");
			expect(member.selfWrite).toBe(DENIED);
			expect(member.selfDelete).toBe(DENIED);
		});

		it("a deny on ** lists no member of the node, for the inline add and the folder add alike", async () => {
			const read = await probe(config, RULES.all, "inline", "self");
			expect(read.listX).toBe("");
			const folder = await probe(config, RULES.all, "folder", "self");
			expect(folder.listX).toBe("");
		});

		it("the reader no rule denies reads plain JavaScript through the reference", async () => {
			const read = await probe(config, null, "inline", "self");
			expect(read.direct).toBe("ok: s");
			expect(read.selfRead).toBe("ok: s");
			expect(read.selfTwice).toBe("ok: s");
			expect(read.selfThrice).toBe("ok: s");
			expect(read.selfIdentity).toBe("node");
			expect(read.selfKeys).toBe("ok: secret,self");
			expect(read.selfDescriptor).toBe("ok: s");
			expect(read.selfWrite).toBe("written");
			expect(read.selfDelete).toBe("deleted");
			expect(read.selfReadAfter).toBe("undefined");
		});
	}
);

describe.each(CONFIGS)(
	"an added object held through an array or a class instance answers as the node ($mode, $runtime, $attribution)",
	(config) => {
		it("an array that holds the object is refused under a deny on ** and on the member's own path, inline and from a folder", async () => {
			const denied = await probe(config, RULES.all, "inline", "array");
			expect(denied.arrayCycle).toBe(DENIED);
			const member = await probe(config, RULES.member, "inline", "array");
			expect(member.arrayCycle).toBe(DENIED);
			const folder = await probe(config, RULES.all, "folder", "array");
			expect(folder.arrayCycle).toBe(DENIED);
		});

		it("an array that holds the object reads plain JavaScript for a reader no rule denies", async () => {
			const read = await probe(config, null, "inline", "array");
			expect(read.arrayCycle).toBe("ok: s");
		});

		it("a class instance that holds itself refuses through its reference, as the array does", async () => {
			const denied = await probe(config, RULES.all, "inline", "inst");
			expect(denied.instIdentity).toBe(DENIED);
			expect(denied.instTwice).toBe(DENIED);
			const folder = await probe(config, RULES.all, "folder", "inst");
			expect(folder.instIdentity).toBe(DENIED);
			expect(folder.instTwice).toBe(DENIED);
		});
	}
);

describe.each(CONFIGS)("an inline add answers as the folder add, shape by shape ($mode, $runtime, $attribution)", (config) => {
	// The shapes a reference route is defined for; the array and the class instance are the rows above.
	it.each(["self", "ring", "two", "fn", "child"])(
		"%s: every route the inline add answers, the folder add answers the same",
		async (shape) => {
			// Under a deny on ** and on the member's own path, and for a reader no rule denies: the folder add is the
			// reference, so its answer is the expected value of every cell, and the reads, the identity, the change and
			// the removal are pinned to the same values for every shape and config.
			for (const rules of [RULES.all, RULES.member, null]) {
				const inline = await probe(config, rules, "inline", shape, true);
				const folder = await probe(config, rules, "folder", shape, true);
				if (rules) {
					expect(inline.read).toBe(DENIED);
					expect(inline.read2).toBe(DENIED);
					expect(inline.identity).toBe("node");
					expect(inline.write).toBe(DENIED);
					expect(inline.del).toBe(DENIED);
					expect(inline.readAfter).toBe(DENIED);
					expect(inline.hostAfter).toBe(shape === "ring" ? "x" : "s");
				} else {
					expect(inline.read).toBe(shape === "ring" ? "ok: x" : "ok: s");
					expect(inline.identity).toBe("node");
					expect(inline.write).toBe("written");
					expect(inline.del).toBe("deleted");
					expect(inline.readAfter).toBe("undefined");
					expect(inline.hostAfter).toBe("undefined");
				}
				expect(inline).toStrictEqual(folder);
			}
		}
	);
});

/** The shapes a run holds across the host's change, and the plain-JavaScript answer for each. */
const HELD = {
	array: { inline: () => ["a", { v: 1 }, [3]], read: '["a",1,3]' },
	fn: { inline: () => Object.assign(function f() {}, { k: 1, n: 2, inner: { v: 1 } }), read: "[1,2,1]" },
	plain: { inline: () => ({ k: 1, n: 2, inner: { v: 1 } }), read: "[1,2,1]" },
	inst: {
		inline: () =>
			new (class C {
				constructor() {
					this.k = 1;
					this.n = 2;
					this.inner = { v: 1 };
				}
			})(),
		read: "[1,2,1]"
	}
};

/**
 * Describe the values an object the host passed in holds, at the places a row writes.
 * @param {object|Function|null} given - The object passed in, or null for a folder add.
 * @returns {string} The values, as JSON.
 */
const own = (given) => JSON.stringify(given && [given[0], given[1]?.v, given.k, given.inner?.v]);

/**
 * Open a run, read the members in it, let the host change the instance while the run is open, and read again.
 * @param {{mode: string, runtime: string, permissions: boolean}} config - The config the row runs under.
 * @param {"inline"|"folder"} mount - How the shape is added.
 * @param {"array"|"fn"|"plain"|"inst"} shape - Which shape to add.
 * @param {"host"|"module"} opener - Who opens the run.
 * @param {Function} change - The host's change, made outside the run.
 * @param {boolean} [writes=false] - Whether the run writes to the members after the host's change.
 * @returns {Promise<{before: string, after: string, outside: string, given: string, givenAfter: string}>} The run's two
 *   reads, the read made outside it afterwards, and the passed object's values after the host's change and after the run.
 */
async function held(config, mount, shape, opener, change, writes = false) {
	await api?.shutdown?.();
	api = await slothlet({
		base: READER_BASE,
		mode: config.mode,
		runtime: config.runtime,
		silent: true,
		...(config.permissions ? { permissions: { policy: "allow" } } : {})
	});
	const passed = mount === "inline" ? HELD[shape].inline() : null;
	const content = passed ? { exports: { x: passed } } : path.resolve(MODS, `held-${shape}`);
	await api.slothlet.api.add("syn", content, { id: "synid" });
	let reached;
	let release;
	const read = new Promise((resolve) => (reached = resolve));
	const changed = new Promise((resolve) => (release = resolve));
	const between = async () => {
		reached();
		await changed;
	};
	const run =
		opener === "module"
			? api.reader.held(shape, between, writes)
			: api.slothlet.context.run({}, async () => {
					const before = await api.reader.members(shape);
					await between();
					if (writes) await api.reader.write(shape);
					return { before, after: await api.reader.members(shape) };
				});
	// A run that fails before its first read ends the wait with its own error.
	await Promise.race([read, run]);
	await change(api);
	const given = own(passed);
	release();
	const answers = await run;
	return { ...answers, outside: await api.reader.members(shape), given, givenAfter: own(passed) };
}

/** The host removes the add. */
const remove = (instance) => instance.slothlet.api.remove("synid");

const HELD_ROWS = Object.keys(HELD).flatMap((shape) => ["host", "module"].map((opener) => [shape, opener]));

describe.each(
	["eager", "lazy"].flatMap((mode) =>
		["async", "live"].flatMap((runtime) => [false, true].map((permissions) => ({ mode, runtime, permissions })))
	)
)("an open run keeps an inline add's members across the host's change ($mode, $runtime, permissions $permissions)", (config) => {
	it.each(HELD_ROWS)("%s, a run the %s opens: after a remove it reads what it read at its start", async (shape, opener) => {
		for (const mount of ["folder", "inline"]) {
			const read = await held(config, mount, shape, opener, remove);
			expect([mount, read.before, read.after, read.outside]).toStrictEqual([mount, HELD[shape].read, HELD[shape].read, "absent"]);
		}
	});

	it.runIf(!config.permissions).each(HELD_ROWS)(
		"%s, a run the %s opens: a write after a remove stays in the run",
		async (shape, opener) => {
			const inline = await held(config, "inline", shape, opener, remove, true);
			expect(inline.givenAfter).toBe(inline.given);
			// The nested write is the run's own to read back.
			if (shape !== "fn") expect(JSON.parse(inline.after)[shape === "array" ? 1 : 2]).toBe("RUN");
		}
	);

	it.runIf(config.permissions).each(HELD_ROWS.filter(([shape]) => shape === "inst" || shape === "plain"))(
		"%s, a run the %s opens: what the host writes after a reload is not the run's",
		async (shape, opener) => {
			for (const mount of ["folder", "inline"]) {
				const read = await held(config, mount, shape, opener, async (instance) => {
					await instance.slothlet.api.reload("synid");
					instance.syn.x.k = "OUTTOP";
					instance.syn.x.inner.v = "OUT";
				});
				const [k, n, v] = JSON.parse(read.after);
				// A plain object's nested member is not checked at all.
				expect([mount, k, n, shape === "inst" ? v : 1]).toStrictEqual([mount, 1, 2, 1]);
			}
		}
	);
});

/**
 * The ways an object is given to an inline add as its default export: the path it is mounted at, the export map, and the
 * shapes each way takes. Under `syn` the members sit at `syn.x`, where the reader reads them; mounted at `syn.x`, or
 * read as `top`, the object itself is what the reader reads. A way that reads the object itself takes the reload rows.
 */
const DEFAULT_MOUNTS = {
	"a default object at syn": { at: "syn", exports: (x) => ({ default: { x } }), shapes: ["array", "plain"] },
	"a default object beside a named export": {
		at: "syn",
		exports: (x) => ({ default: { x }, named: { v: 7 } }),
		shapes: ["array", "plain"]
	},
	"a default object at syn.x": { at: "syn.x", exports: (x) => ({ default: x, named: { v: 7 } }), shapes: ["plain"] },
	"a default object at syn.x without a named export": { at: "syn.x", exports: (x) => ({ default: x }), shapes: ["plain"] },
	"the default object itself at syn": { at: "syn", exports: (x) => ({ default: x, named: { v: 7 } }), shapes: ["plain"], read: "top" }
};

const DEFAULT_ROWS = Object.entries(DEFAULT_MOUNTS).flatMap(([name, spec]) =>
	spec.shapes.flatMap((shape) => ["host", "module"].map((opener) => [name, shape, opener]))
);

/**
 * Open a run over an object given as an inline add's default export, let the host change the instance while the run is
 * open, and read again.
 * @param {{mode: string, runtime: string, permissions: boolean}} config - The config the row runs under.
 * @param {string} name - The way it is given, a key of {@link DEFAULT_MOUNTS}.
 * @param {"array"|"plain"} shape - Which shape to add.
 * @param {"host"|"module"} opener - Who opens the run.
 * @param {Function} change - The host's change, made outside the run.
 * @param {boolean} [writes=false] - Whether the run writes to the members after the host's change.
 * @returns {Promise<{before: string, after: string, given: string, givenAfter: string}>} The run's two reads, and the
 *   passed object's values after the host's change and after the run.
 */
async function heldDefault(config, name, shape, opener, change, writes = false) {
	const spec = DEFAULT_MOUNTS[name];
	await api?.shutdown?.();
	api = await slothlet({
		base: READER_BASE,
		mode: config.mode,
		runtime: config.runtime,
		silent: true,
		...(config.permissions ? { permissions: { policy: "allow" } } : {})
	});
	const passed = HELD[shape].inline();
	await api.slothlet.api.add(spec.at, { exports: spec.exports(passed) }, { id: "synid" });
	let reached;
	let release;
	const read = new Promise((resolve) => (reached = resolve));
	const changed = new Promise((resolve) => (release = resolve));
	const between = async () => {
		reached();
		await changed;
	};
	const reads = spec.read ?? shape;
	const run =
		opener === "module"
			? api.reader.held(reads, between, writes)
			: api.slothlet.context.run({}, async () => {
					const before = await api.reader.members(reads);
					await between();
					if (writes) await api.reader.write(reads);
					return { before, after: await api.reader.members(reads) };
				});
	// A run that fails before its first read ends the wait with its own error.
	await Promise.race([read, run]);
	await change(api);
	const given = own(passed);
	release();
	const answers = await run;
	return { ...answers, given, givenAfter: own(passed) };
}

describe.each(
	["eager", "lazy"].flatMap((mode) =>
		["async", "live"].flatMap((runtime) => [false, true].map((permissions) => ({ mode, runtime, permissions })))
	)
)("an open run keeps the members of a default object ($mode, $runtime, permissions $permissions)", (config) => {
	it.each(DEFAULT_ROWS)("%s, %s, a run the %s opens: after a remove it reads what it read at its start", async (name, shape, opener) => {
		const read = await heldDefault(config, name, shape, opener, remove);
		expect([read.before, read.after]).toStrictEqual([HELD[shape].read, HELD[shape].read]);
	});

	it.runIf(!config.permissions).each(DEFAULT_ROWS)(
		"%s, %s, a run the %s opens: a write after a remove leaves the passed object as it was",
		async (name, shape, opener) => {
			const read = await heldDefault(config, name, shape, opener, remove, true);
			expect(read.givenAfter).toBe(read.given);
		}
	);

	it
		.runIf(config.permissions)
		.each(DEFAULT_ROWS.filter(([name]) => DEFAULT_MOUNTS[name].at === "syn.x" || DEFAULT_MOUNTS[name].read === "top"))(
		"%s, %s, a run the %s opens: what the host writes after a reload is not the run's",
		async (name, shape, opener) => {
			const read = await heldDefault(config, name, shape, opener, async (instance) => {
				await instance.slothlet.api.reload("synid");
				const node = DEFAULT_MOUNTS[name].read === "top" ? instance.syn : instance.syn.x;
				node.k = "OUTTOP";
				node.inner.v = "OUT";
			});
			expect(read.after).toBe(HELD[shape].read);
		}
	);
});

describe.each(CONFIGS)("a deny holds beneath an object given as a default export ($mode, $runtime, $attribution)", (config) => {
	it.each(["self", "ring", "two", "fn", "child"])("%s: the direct read and the read through the reference are refused", async (shape) => {
		for (const rules of [RULES.all, RULES.member]) {
			await api?.shutdown?.();
			api = await slothlet({
				base: READER_BASE,
				mode: config.mode,
				runtime: config.runtime,
				silent: true,
				permissions: { policy: "allow", rules, caller: { attribution: config.attribution } }
			});
			await api.slothlet.api.add("syn", { exports: { default: SHAPES[shape].inline() } }, { id: "syn" });
			const read = await api.reader.routes(shape);
			expect([read.read, read.read2, read.identity, read.write, read.del]).toStrictEqual([DENIED, DENIED, "node", DENIED, DENIED]);
		}
	});

	it("an object given as the default export at the denied path is refused through its own reference", async () => {
		api = await slothlet({
			base: READER_BASE,
			mode: config.mode,
			runtime: config.runtime,
			silent: true,
			permissions: { policy: "allow", rules: RULES.all, caller: { attribution: config.attribution } }
		});
		const x = SHAPES.self.inline().x;
		await api.slothlet.api.add("syn.x", { exports: { default: x } }, { id: "syn" });
		const read = await api.reader.probe();
		expect([read.direct, read.selfRead, read.selfTwice, read.selfWrite, read.selfDelete]).toStrictEqual(Array(5).fill(DENIED));
	});
});

/**
 * The ways the host re-applies an inline add mounted under an id its path does not share: by id, by path, a reload
 * of the instance, removing it and adding it again, and a full reload after the reload by id.
 */
const REMOUNTS = {
	"api.reload(id)": (instance) => instance.slothlet.api.reload("ringmod"),
	"api.reload(path)": (instance) => instance.slothlet.api.reload("syn"),
	"api.slothlet.reload()": (instance) => instance.slothlet.reload(),
	"remove and add": async (instance, shape) => {
		await instance.slothlet.api.remove("syn");
		await instance.slothlet.api.add("syn", { exports: SHAPES[shape].inline() }, { id: "ringmod" });
	},
	"api.reload(id), then api.slothlet.reload()": async (instance) => {
		await instance.slothlet.api.reload("ringmod");
		await instance.slothlet.reload();
	}
};

/** The ways the host re-applies a cyclic inline add: a reload of the add, a reload of the instance, and removing it and adding it again. */
const REAPPLIES = {
	"api.reload(id)": async (instance) => instance.slothlet.api.reload("syn"),
	"api.slothlet.reload()": (instance) => instance.slothlet.reload(),
	"remove and add": async (instance, shape) => {
		await instance.slothlet.api.remove("syn");
		await instance.slothlet.api.add("syn", { exports: SHAPES[shape].inline() }, { id: "syn" });
	}
};

describe.each(CONFIGS)("a cyclic inline add re-applied keeps its deny ($mode, $runtime, $attribution)", (config) => {
	it.each(["self", "ring", "two"].flatMap((shape) => Object.keys(REAPPLIES).map((change) => [shape, change])))(
		"%s: %s answers the deny beneath the reference as the add did",
		async (shape, change) => {
			await api?.shutdown?.();
			api = await slothlet({
				base: READER_BASE,
				mode: config.mode,
				runtime: config.runtime,
				silent: true,
				permissions: { policy: "allow", rules: RULES.all, caller: { attribution: config.attribution } }
			});
			await api.slothlet.api.add("syn", { exports: SHAPES[shape].inline() }, { id: "syn" });
			const before = await api.reader.routes(shape);
			await REAPPLIES[change](api, shape);
			const after = await api.reader.routes(shape);
			const held = [DENIED, DENIED, DENIED, DENIED];
			expect([before.read, before.read2, before.write, before.del]).toStrictEqual(held);
			expect([after.read, after.read2, after.write, after.del]).toStrictEqual(held);
		}
	);
});

/** The objects each ring mounted with every object exported holds, in ring order: each names the next object as its peer. */
const RINGS = {
	ring2: ["x", "y"],
	ring3: ["x", "y", "z"]
};

/** The secret each ring object holds. */
const RING_SECRETS = { x: "x", y: "y", z: "z" };

/** What a refused read is answered with. */
const RING_REFUSED = "throw: PERMISSION_DENIED";

/**
 * What a ring's two reads per export answer under a deny on one export's subtree: a read beneath the denied export's
 * path is refused, and the rest answer the value they read. A read that reaches the denied export's own value
 * through a neighbour's reference is left out: the deny names a path, and that read runs under the neighbour's.
 * @param {"ring2"|"ring3"} shape - Which ring is mounted.
 * @param {string} denied - The export whose subtree the deny names.
 * @returns {Object<string, string>} The reads asserted, with the answers they take.
 */
const ringAnswers = (shape, denied) => {
	const sides = RINGS[shape];
	const answers = {};
	for (const name of sides) {
		const at = sides.indexOf(name);
		const one = sides[(at + 1) % sides.length];
		const two = sides[(at + 2) % sides.length];
		const answer = (reached) => (name === denied ? RING_REFUSED : reached === denied ? null : `ok: ${RING_SECRETS[reached]}`);
		const first = answer(one);
		if (first !== null) answers[name] = first;
		const second = answer(two);
		if (second !== null) answers[`${name}2`] = second;
	}
	return answers;
};

/**
 * Load an instance with a deny on one path's subtree and add one shape inline at `syn`, under the id `ringmod`.
 * @param {{mode: string, runtime: string, attribution: string}} config - The config the row runs under.
 * @param {string} target - The export whose subtree the deny names, as the rule's target prefix (`syn.x`).
 * @param {string} shape - Which shape is added, a key of {@link SHAPES}.
 * @returns {Promise<void>}
 */
async function mountRing(config, target, shape) {
	await api?.shutdown?.();
	api = await slothlet({
		base: READER_BASE,
		mode: config.mode,
		runtime: config.runtime,
		silent: true,
		permissions: {
			policy: "allow",
			rules: [{ caller: "reader.**", target: `${target}.**`, effect: "deny" }],
			caller: { attribution: config.attribution }
		}
	});
	await api.slothlet.api.add("syn", { exports: SHAPES[shape].inline() }, { id: "ringmod" });
}

/**
 * Add one shape through {@link mountRing} and read its reference routes.
 * @param {{mode: string, runtime: string, attribution: string}} config - The config the row runs under.
 * @param {string} target - The export whose subtree the deny names.
 * @param {"self"|"ring"|"two"|"ring2"|"ring3"} shape - Which shape is added.
 * @returns {Promise<Object>} The reader's answers.
 */
async function remountProbe(config, target, shape) {
	await mountRing(config, target, shape);
	return shape in RINGS ? await api.reader.ringSides(shape) : await api.reader.routes(shape);
}

describe.each(CONFIGS)(
	"a ring mounted with every object exported keeps its deny through every re-apply ($mode, $runtime, $attribution)",
	(config) => {
		it.each(
			["self", "ring", "two", "ring2", "ring3"].flatMap((shape) =>
				Object.keys(REMOUNTS).flatMap((change) =>
					(shape in RINGS ? ["syn.x", "syn.y"] : ["syn.x"]).map((target) => [shape, change, target])
				)
			)
		)("%s denied at %s: %s answers the deny beneath the reference as the add did", async (shape, change, target) => {
			const before = await remountProbe(config, target, shape);
			await REMOUNTS[change](api, shape);
			const after = shape in RINGS ? await api.reader.ringSides(shape) : await api.reader.routes(shape);
			const held = shape in RINGS ? ringAnswers(shape, target.split(".")[1]) : [DENIED, DENIED, DENIED, DENIED];
			if (shape in RINGS) {
				const asserted = (answers) => Object.fromEntries(Object.keys(held).map((key) => [key, answers[key]]));
				expect(asserted(before)).toStrictEqual(held);
				expect(asserted(after)).toStrictEqual(held);
			} else {
				const reads = (read) => [read.read, read.read2, read.write, read.del];
				expect(reads(before)).toStrictEqual(held);
				expect(reads(after)).toStrictEqual(held);
			}
		});
	}
);

describe.each(["eager", "lazy"])("#2005's own example, as written ($mode)", (mode) => {
	it("add, read, reload by id, read, full reload, read, remove + add, read", async () => {
		await api?.shutdown?.();
		api = await slothlet({
			base: READER_BASE,
			mode,
			runtime: "async",
			silent: true,
			permissions: { policy: "allow", rules: RULES.all }
		});
		const x = { secret: "x" };
		const y = { secret: "y" };
		x.peer = y;
		y.peer = x;
		await api.slothlet.api.add("syn", { exports: { x, y } }, { id: "syn" });
		const refused = "PERMISSION_DENIED";
		expect(await api.reader.read("syn.x.peer.peer.secret")).toBe(refused);
		await api.slothlet.api.reload("syn");
		expect(await api.reader.read("syn.x.peer.peer.secret")).toBe(refused);
		await api.slothlet.reload();
		// A full reload builds the ring afresh, and the read stays refused.
		expect(await api.reader.read("syn.x.peer.peer.secret")).toBe(refused);
		await api.slothlet.api.remove("syn");
		await api.slothlet.api.add("syn", { exports: { x, y } }, { id: "syn" });
		expect(await api.reader.read("syn.x.peer.peer.secret")).toBe(refused);
	});
});

/** The reads beneath `syn.x` that each further shape's references open. */
const BENEATH = {
	nested: ["syn.x.c.secret", "syn.x.c.self.secret", "syn.x.c.self.self.secret"],
	members: ["syn.x.a.secret", "syn.x.a.peer.secret", "syn.x.a.peer.peer.secret", "syn.x.b.peer.peer.secret"],
	map: ["syn.x.secret", "syn.x.root.x.secret", "syn.x.root.y.secret", "syn.x.root.x.root.x.secret"],
	twice: ["syn.x.secret", "syn.x.self.secret", "syn.x.self.self.secret"],
	paths: ["syn.x.p.secret", "syn.x.p.self.secret", "syn.x.q.secret", "syn.x.q.self.secret"]
};

/** The ways each further shape is re-applied after its add. */
const BENEATH_CHANGES = {
	"api.reload(id)": REMOUNTS["api.reload(id)"],
	"api.reload(path)": REMOUNTS["api.reload(path)"],
	"api.slothlet.reload()": REMOUNTS["api.slothlet.reload()"],
	"remove, add and reload": async (instance, shape) => {
		await REMOUNTS["remove and add"](instance, shape);
		await REMOUNTS["api.reload(id)"](instance);
	}
};

describe.each(CONFIGS)("every read beneath a denied member stays refused, further shapes ($mode, $runtime, $attribution)", (config) => {
	it.each(Object.keys(BENEATH).flatMap((shape) => Object.keys(BENEATH_CHANGES).map((change) => [shape, change])))(
		"%s: refused after the add and after %s",
		async (shape, change) => {
			await mountRing(config, "syn.x", shape);
			const reads = async () => {
				const answers = [];
				for (const route of BENEATH[shape]) answers.push([route, await api.reader.read(route)]);
				return answers;
			};
			const refused = BENEATH[shape].map((route) => [route, "PERMISSION_DENIED"]);
			expect(await reads()).toStrictEqual(refused);
			await BENEATH_CHANGES[change](api, shape);
			expect(await reads()).toStrictEqual(refused);
		}
	);
});

/** The fixture whose files export `null`, `undefined` and a number as their default. */
const NULL_DEFAULTS = path.resolve("api_tests/api_test_null_default");

/** The ways the host re-reads a mounted add: by its path, by its module id, and by a reload of the instance. */
const RELOADS = {
	"api.reload(path)": (instance) => instance.slothlet.api.reload("zz"),
	"api.reload(id)": (instance) => instance.slothlet.api.reload("holds"),
	"api.slothlet.reload()": (instance) => instance.slothlet.reload()
};

/** What is added at `zz` under the id `holds`, and what each of its members reads as. */
const NO_OBJECT = {
	"files with a null, an undefined and a number as their default": {
		content: () => NULL_DEFAULTS,
		reads: [
			["pnull", null],
			["pundef", undefined],
			["pnum", 7]
		]
	},
	"a cyclic inline add holding a null, an undefined and a number": {
		content: () => {
			const x = { none: null, missing: undefined, count: 5 };
			x.self = x;
			return { exports: { x } };
		},
		reads: [
			["x.none", null],
			["x.missing", undefined],
			["x.count", 5],
			["x.self.none", null]
		]
	}
};

describe.each(CONFIGS)("a reused node holding no object is read again after a reload ($mode, $runtime, $attribution)", (config) => {
	it.each(Object.keys(NO_OBJECT).flatMap((name) => Object.keys(RELOADS).map((change) => [name, change])))(
		"%s: %s",
		async (name, change) => {
			const { content, reads } = NO_OBJECT[name];
			api = await slothlet({
				base: READER_BASE,
				mode: config.mode,
				runtime: config.runtime,
				silent: true,
				permissions: { policy: "allow", rules: [], caller: { attribution: config.attribution } }
			});
			await api.slothlet.api.add("zz", content(), { id: "holds" });
			const read = async () => {
				const answers = [];
				for (const [route] of reads) {
					const segments = route.split(".");
					// A lazy node loads on the await, and every read from then on is the value.
					await segments.reduce((node, key) => node[key], api.zz);
					answers.push([route, segments.reduce((node, key) => node[key], api.zz)]);
				}
				return answers;
			};
			expect(await read()).toStrictEqual(reads);
			await RELOADS[change](api);
			expect(await read()).toStrictEqual(reads);
		}
	);
});
