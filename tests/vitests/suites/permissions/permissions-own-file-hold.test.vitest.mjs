/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-own-file-hold.test.vitest.mjs
 *	@Date: 2027-01-02T00:47:23-08:00 (1798879643)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T05:55:08-08:00 (1798898108)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a module's own answers are in the live runtime's hold, and for work no call waits for
 * (#2738, #2744): a module is asked by its rules, but a call to its own file is refused only where a matching
 * deny names the module — the default policy and a deny for everyone (`**`, `!x.**`) do not refuse a module its
 * own file. Work held to every loaded node (a detached job, a timer callback) is decided by the same rules: the
 * hold's nodes are the modules their code belongs to, and a node whose code is on the stack as the running code's
 * is not asked as the hold's.
 *
 * @description
 * Each row runs its case in eager/lazy × async/live and asserts the answer per config. Background work is a
 * detached async a module starts; the timer rows run `px`'s `setInterval` over jobs `q` hands it; the handed-over
 * rows run code one module made in a call of another. Every row waits on the write the module itself makes
 * (`globalThis.w`, signalled through `globalThis.done`), never on a fixed sleep; the fixtures' timers retire
 * themselves once the row's generation has moved on. The `#1726` rows and the rows whose title says a refusal stays
 * are guards: they hold the refusals a deny by name keeps, beside the calls the other rows allow.
 *
 * @module tests/vitests/suites/permissions/permissions-own-file-hold
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

/** A rule. @param {string} caller - The caller pattern. @param {string} target - The target pattern. @param {string} [effect] - allow or deny. @returns {object} The rule. */
const rule = (caller, target, effect = "deny") => ({ caller, target, effect });

const DENY_SELF = [rule("px.**", "px.**")];
const DEFAULT_DENY_ALLOW_Q = [rule("q.**", "px.**", "allow")];
const DENY_ALL_ALLOW_Q = [rule("**", "px.**"), rule("q.**", "px.**", "allow")];
const DENY_ALL_ALLOW_X = [rule("**", "w.**"), rule("x.**", "w.**", "allow")];
const DENY_ALL_ALLOW_X_AND_W = [rule("**", "w.**"), rule("w.**", "w.**"), rule("x.**", "w.**", "allow")];
const DENY_PATH_ALLOW_X = [rule("**", "w.other"), rule("w.**", "w.**"), rule("x.**", "w.other", "allow")];
const DENY_NOT_X = [rule("!x.**", "w.**")];

/**
 * The module files, keyed by path under the api base. Timers read `globalThis.timerGen` when their module loads
 * and retire on the first tick whose generation has moved on, so a closed instance's timer never outlives its row.
 * @param {string} source - The px source, sync or awaiting first.
 * @param {string} pxPath - Where px lives ("px.mjs", or "px/px.mjs" for the folder form).
 * @returns {Record<string, string>} The files.
 */
const PX_FILES = (source, pxPath = "px.mjs") => {
	const files = {
		[pxPath]: source,
		"q.mjs": `import { self } from "@cldmv/slothlet/runtime";
const h = () => self.px.helper();
export const direct = async () => await h();
export const fixed = async () => await self.px.each(h);
export const dyn = async () => await self.px.dyn(h);
export const obj = async () => await self.px.obj.each(h);
export const go = () => self.px.later(() => {
	try {
		globalThis.w = h();
	} catch (e) {
		globalThis.w = e.code;
	}
	globalThis.done?.();
});
export const leaf = () => self.px.later(() => {
	try {
		globalThis.w = globalThis.cb();
	} catch (e) {
		globalThis.w = e.code ?? String(e);
	}
	globalThis.done?.();
});
export const relayed = () => self.px.later(() => {
	try {
		globalThis.w = self.px.relay();
	} catch (e) {
		globalThis.w = e.code;
	}
	globalThis.done?.();
});
export const viaM = () => self.px.later(() => {
	try {
		globalThis.w = self.m.act();
	} catch (e) {
		globalThis.w = e.code;
	}
	globalThis.done?.();
});
export const viaZ = () => self.z.later(() => {
	try {
		globalThis.w = self.px.helper();
	} catch (e) {
		globalThis.w = e.code;
	}
	globalThis.done?.();
});
export const toV = () => self.px.later(() => {
	try {
		globalThis.w = self.v.read();
	} catch (e) {
		globalThis.w = e.code;
	}
	globalThis.done?.();
});
export const runs = (f) => f();
export const back = () => self.px.helper();
`,
		"m.mjs": `import { self } from "@cldmv/slothlet/runtime";
export const act = () => self.px.helper();
export const go = () => self.px.later(() => {
	try {
		globalThis.w = self.px.helper();
	} catch (e) {
		globalThis.w = e.code;
	}
	globalThis.done?.();
});
export const box = () => ({
	run: async () => {
		await new Promise((r) => setTimeout(r, 1));
		await null;
		try {
			globalThis.w = await self.w.other();
		} catch (e) {
			globalThis.w = e.code ?? String(e);
		}
		globalThis.done?.();
	}
});
`,
		"z.mjs": `const jobs = [];
const timer = setInterval(() => {
	if (globalThis.timerGen !== gen) {
		clearInterval(timer);
		return;
	}
	for (const job of jobs.splice(0)) job();
}, 2);
timer.unref();
const gen = globalThis.timerGen;
export const later = (job) => {
	jobs.push(job);
};
`,
		"v.mjs": `export const read = () => "v";
`
	};
	return files;
};

/** px's own source: a 2 ms timer over handed jobs, the runtime-assigned callables, and its own members. */
const PX = `import { self } from "@cldmv/slothlet/runtime";
const jobs = [];
const timer = setInterval(() => {
	if (globalThis.timerGen !== gen) {
		clearInterval(timer);
		return;
	}
	for (const job of jobs.splice(0)) job();
}, 2);
timer.unref();
const gen = globalThis.timerGen;
export const later = (cb) => {
	jobs.push(cb);
};
export const init = () => {
	self.px.dyn = async (cb) => await cb();
	self.px.obj = { each: async (cb) => await cb() };
};
export const helper = () => "h";
export const relay = () => self.px.helper();
export const own = () => self.q.runs(() => {
	try {
		globalThis.w = self.px.helper();
	} catch (e) {
		globalThis.w = e.code ?? String(e);
	}
	globalThis.done?.();
});
export async function each(cb) {
	return await cb();
}
`;

/** px's source whose timer awaits before draining, for the hold after an await. */
const PX_AWAITING = PX.replace("setInterval(() => {", "setInterval(async () => {").replace(
	"for (const job of jobs.splice(0)) job();",
	"await null;\n\tfor (const job of jobs.splice(0)) job();"
);

/** w: a member of its own and background work that calls it. @param {string} path - The member to call. @returns {string} The source. */
const BG_MODULE = (path) => `import { self } from "@cldmv/slothlet/runtime";
export const other = () => "ok";
export const start = () => {
	(async () => {
		await new Promise((r) => setTimeout(r, 1));
		await null;
		try {
			globalThis.w = await self.${path}();
		} catch (e) {
			globalThis.w = e.code ?? String(e);
		}
		globalThis.done?.();
	})();
	return 1;
};
`;

/** x: background work onto w, and a runner a third module can hand a function to. */
const X = `import { self } from "@cldmv/slothlet/runtime";
export const start = () => {
	(async () => {
		await new Promise((r) => setTimeout(r, 1));
		await null;
		try {
			globalThis.w = await self.w.other();
		} catch (e) {
			globalThis.w = e.code ?? String(e);
		}
		globalThis.done?.();
	})();
	return 1;
};
export const runs = (fn) => {
	fn();
	return 1;
};
`;

/** y: starts x's work and hands another module's function to it. */
const Y = `import { self } from "@cldmv/slothlet/runtime";
export const one = () => 1;
export const go = () => self.x.start();
export const hand = async () => {
	const f = (await self.m.box()).run;
	return await self.x.runs(f);
};
`;

/** The #1726 fixtures: a folder module and a caller folder, plus the top-level file the host adds. */
const MARKER_FILES = {
	"px/px.mjs": `export const marker = () => "px";
export const box = {
	get v() {
		return "px";
	}
};
`,
	"a.mjs": `export const each = (cb) => cb();
export const wait = async (cb) => {
	await null;
	return await cb();
};
`
};

/** The top-level rows' fixtures: only the target module and the top-level file the host adds — a third module's
 * node would refuse the read its own rules allow, and the hold asks every loaded node. */
const MARKER_PX_ONLY = {
	"px/px.mjs": `export const marker = () => "px";
export const box = {
	get v() {
		return "px";
	}
};
`
};

/** The top-level file the host adds for the #1726 rows, waiting on the row's gate.
 * @param {string} what - The access it makes once the gate opens.
 * @returns {string} The source.
 */
const LATE = (what, { trailingDone = true } = {}) => `import { self } from "@cldmv/slothlet/runtime";
(async () => {
	await globalThis.gate;
	try {
		${what}
	} catch (e) {
		globalThis.w = e.code ?? String(e);
	}
	${trailingDone ? "globalThis.done?.();" : ""}
})();
export const one = () => 1;
`;

/** The #1726 accesses. @returns {Record<string, {what: string, base: Record<string, string>}|{what: string, base: Record<string, string>, ceiling: string}>} The shapes. */
const LATE_SHAPES = () => ({
	direct: { what: "globalThis.w = await self.px.marker();", base: MARKER_FILES },
	"through a.each": { what: "globalThis.w = await self.a.each(() => self.px.marker());", base: MARKER_FILES },
	"through a.each, chain": {
		what: "globalThis.w = await self.a.each(() => self.px.marker());",
		base: MARKER_FILES,
		ceiling: "chain"
	},
	"through a.wait": { what: "globalThis.w = await self.a.wait(() => self.px.marker());", base: MARKER_FILES },
	"through a.wait, chain": {
		what: "globalThis.w = await self.a.wait(() => self.px.marker());",
		base: MARKER_FILES,
		ceiling: "chain"
	},
	"node kept, read on": {
		what: "const n = self.px;\n\t\tawait null;\n\t\tglobalThis.w = await n.marker();",
		base: MARKER_FILES
	},
	"callback calls a kept reference": {
		what: "const f = self.px.marker;\n\t\tawait null;\n\t\tglobalThis.w = await self.a.each(() => f());",
		base: MARKER_FILES
	},
	"callback calls a kept reference, chain": {
		what: "const f = self.px.marker;\n\t\tawait null;\n\t\tglobalThis.w = await self.a.each(() => f());",
		base: MARKER_FILES,
		ceiling: "chain"
	},
	"callback reads on a kept node": {
		what: "const n = self.px;\n\t\tawait null;\n\t\tglobalThis.w = await self.a.each(() => n.marker());",
		base: MARKER_FILES
	},
	"callback reads on a kept node, chain": {
		what: "const n = self.px;\n\t\tawait null;\n\t\tglobalThis.w = await self.a.each(() => n.marker());",
		base: MARKER_FILES,
		ceiling: "chain"
	},
	"kept run()": {
		what: "const run = self.slothlet.context.run;\n\t\tawait null;\n\t\tglobalThis.w = await run({}, () => self.px.marker());",
		base: MARKER_FILES
	},
	"getter half taken": {
		what: "const d = Object.getOwnPropertyDescriptor(self.px.box, 'v');\n\t\tawait null;\n\t\tglobalThis.w = String(d.get ? d.get.call(self.px.box) : d.value);",
		base: MARKER_FILES
	},
	"kept reference": {
		what: "const f = self.px.marker;\n\t\tawait null;\n\t\tglobalThis.w = await f();",
		base: MARKER_FILES
	},
	"own timer": {
		what: `setTimeout(() => {
	try {
		globalThis.w = self.px.marker();
	} catch (e) {
		globalThis.w = e.code;
	}
	globalThis.done?.();
}, 1);`,
		base: MARKER_FILES,
		trailingDone: false
	},
	reaction: {
		what: `await Promise.resolve().then(() => {
	try {
		globalThis.w = self.px.marker();
	} catch (e) {
		globalThis.w = e.code;
	}
	globalThis.done?.();
});`,
		base: MARKER_FILES
	}
});

/** The configs every row runs in. @type {Array<[string, string]>} */
const CONFIGS = [
	["eager", "async"],
	["eager", "live"],
	["lazy", "async"],
	["lazy", "live"]
];

/** The holder the describe's afterEach clears: the instance under test and its scratch root. @type {{api: object|null, root: string|null}} */
const holder = { api: null, root: null };

/** Answer a call makes, as the value or the code it failed with. @param {Function} fn - The call. @returns {Promise<*>} What it answered. */
const tell = async (fn) => {
	try {
		return await fn();
	} catch (error) {
		return error.code ?? String(error);
	}
};

/**
 * Run one row's case in one config and answer what the module wrote, or the call returned.
 * @param {string} mode - The loading mode.
 * @param {string} runtime - The runtime.
 * @param {object} spec - The row.
 * @param {Record<string, string>} spec.files - The module files.
 * @param {string} [spec.policy] - The permission policy; "allow" unless the row says otherwise.
 * @param {Array<object>} [spec.rules] - The rules.
 * @param {{ceiling: string}} [spec.caller] - Extra caller options (the ceiling).
 * @param {string[]} [spec.load] - Members to materialize before the action, dotted paths.
 * @param {Array<[string, Function, string]>} spec.acts - `[key, action, read]`; read is "global" (what the module wrote, awaited on the gate) or "return" (what the call answered).
 * @returns {Promise<Record<string, string>>} The answers by key.
 */
async function runConfig(mode, runtime, spec) {
	globalThis.timerGen = (globalThis.timerGen ?? 0) + 1;
	globalThis.w = undefined;
	globalThis.cb = undefined;
	globalThis.done = null;
	holder.root = makeTestTmpDirSync("permissions-own-file-hold");
	const put = (rel, text) => {
		const file = path.join(holder.root, rel);
		mkdirSync(path.dirname(file), { recursive: true });
		writeFileSync(file, text);
	};
	for (const [rel, text] of Object.entries(spec.files)) put(rel, text);
	let lateGateOpen = null;
	let lateGate;
	if (spec.late) {
		put("late/late.mjs", LATE(spec.late.what, spec.late));
		lateGate = new Promise((resolve) => {
			lateGateOpen = resolve;
		});
		globalThis.gate = lateGate;
	}
	const config = {
		base: holder.root,
		mode,
		runtime,
		silent: true,
		permissions: { mode: "on", policy: spec.policy ?? "allow", rules: spec.rules ?? [] }
	};
	if (spec.caller) config.permissions.caller = spec.caller;
	holder.api = await slothlet(config);
	try {
		if (spec.late) await holder.api.slothlet.api.add("late", path.join(holder.root, "late"));
		// A no-op argument, as the design's probes pass: a `later`-style member would queue `undefined` otherwise,
		// and its timer would drain the placeholder before the row's own job.
		for (const member of spec.load ?? []) await tell(() => member.split(".").reduce((o, key) => o[key], holder.api)(() => 1));
		const answers = {};
		for (const [key, act, read] of spec.acts) {
			let open = null;
			const gate = new Promise((resolve) => {
				open = resolve;
			});
			globalThis.w = undefined;
			globalThis.done = read === "global" ? open : null;
			if (key === "leaf") globalThis.cb = holder.api.q?.back;
			let direct;
			let refusedAtCall = false;
			try {
				direct = await act(holder.api);
			} catch (error) {
				// A call the rules refuse before its work ran never reaches the module's write: its own answer decides.
				direct = error.code ?? String(error);
				refusedAtCall = globalThis.w === undefined;
			}
			if (read === "global") {
				if (!refusedAtCall) {
					await gate;
					await new Promise((resolve) => setImmediate(resolve));
				}
				answers[key] = globalThis.w ?? direct;
			} else answers[key] = direct;
		}
		if (spec.late) {
			globalThis.done = null;
			let open = null;
			const gate = new Promise((resolve) => {
				open = resolve;
			});
			globalThis.w = undefined;
			globalThis.done = open;
			lateGateOpen();
			await gate;
			await new Promise((resolve) => setImmediate(resolve));
			answers.late = globalThis.w;
		}
		return answers;
	} finally {
		globalThis.done = null;
		globalThis.cb = undefined;
		globalThis.gate = undefined;
		globalThis.timerGen = (globalThis.timerGen ?? 0) + 1;
		try {
			await holder.api?.slothlet.shutdown();
		} catch {
			// A shutdown that fails after the answer was read says nothing about the row.
		}
		holder.api = null;
		if (holder.root !== null) {
			rmSync(holder.root, { recursive: true, force: true });
			holder.root = null;
		}
	}
}

/**
 * Run one row over every config and assert each expected answer.
 * @param {object} spec - The row (see {@link runConfig}), plus `expect`: the answer per config, `"*"` for the rest.
 * @param {Record<string, string>} spec.expect - The expected answers, keyed `mode-runtime`.
 * @returns {Promise<void>} Throws on the first answer that differs.
 */
async function verify(spec) {
	const answers = {};
	for (const [mode, runtime] of CONFIGS) answers[`${mode}-${runtime}`] = await runConfig(mode, runtime, spec);
	for (const [mode, runtime] of CONFIGS) {
		const key = `${mode}-${runtime}`;
		const expected = spec.expect[key] ?? spec.expect["*"];
		expect(expected !== undefined, `${spec.name} [${key}] has no expected answer`).toBe(true);
		for (const [act, actExpected] of Object.entries(expected)) {
			expect(answers[key][act], `${spec.name} [${key}] ${act} answered ${JSON.stringify(answers[key][act])}`).toBe(actExpected);
		}
	}
}

afterEach(() => {
	holder.api = null;
	if (holder.root !== null) {
		rmSync(holder.root, { recursive: true, force: true });
		holder.root = null;
	}
});

describe("permissions-own-file-hold", () => {
	it("a module's own background work calls its own file, default deny", async () => {
		await verify({
			name: "own work, default deny",
			files: { "w.mjs": BG_MODULE("w.other") },
			policy: "deny",
			load: ["w.other"],
			acts: [["start", (api) => api.w.start(), "global"]],
			expect: { "*": { start: "ok" } }
		});
	});

	it("a module's own background work calls its own file, deny ** -> w.**", async () => {
		await verify({
			name: "own work, deny all",
			files: { "w.mjs": BG_MODULE("w.other") },
			rules: [rule("**", "w.**")],
			load: ["w.other"],
			acts: [["start", (api) => api.w.start(), "global"]],
			expect: { "*": { start: "ok" } }
		});
	});

	it("a module's own background work calls its own file, deny w.** -> w.**", async () => {
		await verify({
			name: "own work, deny by name",
			files: { "w.mjs": BG_MODULE("w.other") },
			rules: [rule("w.**", "w.**")],
			load: ["w.other"],
			acts: [["start", (api) => api.w.start(), "global"]],
			expect: { "*": { start: "ok" } }
		});
	});

	it("another module's background work, denied by name only, stays refused", async () => {
		await verify({
			name: "x's work, deny by name",
			files: { "w.mjs": BG_MODULE("w.other"), "x.mjs": X },
			rules: [rule("w.**", "w.**")],
			load: ["w.other"],
			acts: [["start", (api) => api.x.start(), "global"]],
			expect: { "*": { start: "ok" }, "eager-live": { start: "PERMISSION_DENIED" }, "lazy-live": { start: "PERMISSION_DENIED" } }
		});
	});

	it("a caller allowed by name runs its work, default deny", async () => {
		await verify({
			name: "x allowed, default deny, w starts",
			files: { "w.mjs": BG_MODULE("w.other"), "x.mjs": X },
			policy: "deny",
			rules: [rule("x.**", "w.**", "allow")],
			load: ["w.other"],
			acts: [
				["w", (api) => api.w.start(), "global"],
				["x", (api) => api.x.start(), "global"]
			],
			expect: { "*": { w: "ok", x: "ok" } }
		});
	});

	it("a caller not allowed stays refused in the hold", async () => {
		await verify({
			name: "x not allowed, w starts",
			files: { "w.mjs": BG_MODULE("w.other"), "x.mjs": X },
			policy: "deny",
			load: ["w.other"],
			acts: [["start", (api) => api.w.start(), "global"]],
			expect: { "*": { start: "ok" }, "eager-live": { start: "PERMISSION_DENIED" }, "lazy-live": { start: "PERMISSION_DENIED" } }
		});
	});

	it("#2744: a caller allowed by name runs its work under a deny for everyone, outside and inside runs", async () => {
		await verify({
			name: "#2744 outside a run",
			files: { "w.mjs": BG_MODULE("w.other"), "x.mjs": X },
			rules: DENY_ALL_ALLOW_X,
			load: ["w.other"],
			acts: [["start", (api) => api.x.start(), "global"]],
			expect: { "*": { start: "ok" } }
		});
		await verify({
			name: "#2744 in a partial run",
			files: { "w.mjs": BG_MODULE("w.other"), "x.mjs": X },
			rules: DENY_ALL_ALLOW_X,
			load: ["w.other"],
			acts: [["start", (api) => api.slothlet.context.run({ a: 1 }, () => api.x.start()), "global"]],
			expect: { "*": { start: "ok" } }
		});
		await verify({
			name: "#2744 in a full run",
			files: { "w.mjs": BG_MODULE("w.other"), "x.mjs": X },
			rules: DENY_ALL_ALLOW_X,
			load: ["w.other"],
			acts: [["start", (api) => api.slothlet.context.scope({ context: { a: 1 }, isolation: "full", fn: () => api.x.start() }), "global"]],
			expect: { "*": { start: "ok" } }
		});
	});

	it("#2744: a caller allowed by name runs its work with w in a folder", async () => {
		await verify({
			name: "#2744, folder w/w.mjs",
			files: { "w/w.mjs": BG_MODULE("w.other"), "x.mjs": X },
			rules: DENY_ALL_ALLOW_X,
			load: ["w.other"],
			acts: [["start", (api) => api.x.start(), "global"]],
			expect: { "*": { start: "ok" }, "lazy-live": { start: "PERMISSION_DENIED" } }
		});
	});

	it("#2744: a deny that does not name anyone passes the caller, written !x.**", async () => {
		await verify({
			name: "#2744 written !x.**",
			files: { "w.mjs": BG_MODULE("w.other"), "x.mjs": X },
			rules: DENY_NOT_X,
			load: ["w.other"],
			acts: [["start", (api) => api.x.start(), "global"]],
			expect: { "*": { start: "ok" } }
		});
	});

	it("#2744: a brace group counts by the alternative that matches the module", async () => {
		for (const everyone of ["{**,y.**}", "{!x.**,!y.**}"])
			await verify({
				name: `#2744 written ${everyone}`,
				files: { "w.mjs": BG_MODULE("w.other"), "x.mjs": X },
				rules: [rule(everyone, "w.**"), rule("x.**", "w.**", "allow"), rule("x.start", "w.other", "allow")],
				load: ["w.other"],
				acts: [["start", (api) => api.x.start(), "global"]],
				expect: { "*": { start: "ok" } }
			});
		await verify({
			name: "#2744 written {w,y}.**",
			files: { "w.mjs": BG_MODULE("w.other"), "x.mjs": X },
			rules: [rule("{w,y}.**", "w.**")],
			load: ["w.other"],
			acts: [["start", (api) => api.x.start(), "global"]],
			expect: { "*": { start: "ok" }, "eager-live": { start: "PERMISSION_DENIED" }, "lazy-live": { start: "PERMISSION_DENIED" } }
		});
	});

	it("#2744 plus a deny by name on w stays refused in live", async () => {
		await verify({
			name: "#2744 plus deny w -> w",
			files: { "w.mjs": BG_MODULE("w.other"), "x.mjs": X },
			rules: DENY_ALL_ALLOW_X_AND_W,
			load: ["w.other"],
			acts: [["start", (api) => api.x.start(), "global"]],
			expect: { "*": { start: "ok" }, "eager-live": { start: "PERMISSION_DENIED" }, "lazy-live": { start: "PERMISSION_DENIED" } }
		});
	});

	it("#2744 plus a deny on the member's path stays refused in live", async () => {
		await verify({
			name: "deny ** -> w.other, w -> w; allow x -> w.other",
			files: { "w.mjs": BG_MODULE("w.other"), "x.mjs": X },
			rules: DENY_PATH_ALLOW_X,
			load: ["w.other"],
			acts: [["start", (api) => api.x.start(), "global"]],
			expect: { "*": { start: "ok" }, "eager-live": { start: "PERMISSION_DENIED" }, "lazy-live": { start: "PERMISSION_DENIED" } }
		});
	});

	it("only a deny for everyone refuses a caller with no allow of its own", async () => {
		await verify({
			name: "only deny ** -> w.**",
			files: { "w.mjs": BG_MODULE("w.other"), "x.mjs": X },
			rules: [rule("**", "w.**")],
			load: ["w.other"],
			acts: [["start", (api) => api.x.start(), "global"]],
			expect: { "*": { start: "PERMISSION_DENIED" } }
		});
	});

	it("code a third module handed over is refused by that module's rules", async () => {
		await verify({
			name: "y hands m's function to x",
			files: {
				"w.mjs": BG_MODULE("w.other"),
				"x.mjs": X,
				"y.mjs": Y,
				"m.mjs": `import { self } from "@cldmv/slothlet/runtime";
export const box = () => ({
	run: async () => {
		await new Promise((r) => setTimeout(r, 1));
		await null;
		try {
			globalThis.w = await self.w.other();
		} catch (e) {
			globalThis.w = e.code ?? String(e);
		}
		globalThis.done?.();
	}
});
`
			},
			rules: [rule("y.**", "w.**")],
			load: ["w.other", "y.one", "m.box"],
			acts: [["hand", (api) => api.y.hand(), "global"]],
			expect: { "*": { hand: "PERMISSION_DENIED" } }
		});
	});

	it("a third module denied by name does not refuse the allowed caller's own work", async () => {
		await verify({
			name: "unrelated y denied w by name, x starts",
			files: {
				"w.mjs": BG_MODULE("w.other"),
				"x.mjs": X,
				"y.mjs": Y,
				"m.mjs": `import { self } from "@cldmv/slothlet/runtime";
export const box = () => ({
	run: async () => {
		await new Promise((r) => setTimeout(r, 1));
		await null;
		try {
			globalThis.w = await self.w.other();
		} catch (e) {
			globalThis.w = e.code ?? String(e);
		}
		globalThis.done?.();
	}
});
`
			},
			rules: [rule("y.**", "w.**")],
			load: ["w.other", "y.one", "m.box"],
			acts: [["start", (api) => api.x.start(), "global"]],
			expect: { "*": { start: "ok" }, "eager-live": { start: "PERMISSION_DENIED" }, "lazy-live": { start: "PERMISSION_DENIED" } }
		});
	});

	it("a third module denied by name stays refused when it starts the work itself", async () => {
		await verify({
			name: "y denied w, y calls x.start",
			files: {
				"w.mjs": BG_MODULE("w.other"),
				"x.mjs": X,
				"y.mjs": Y,
				"m.mjs": `import { self } from "@cldmv/slothlet/runtime";
export const box = () => ({
	run: async () => {
		await new Promise((r) => setTimeout(r, 1));
		await null;
		try {
			globalThis.w = await self.w.other();
		} catch (e) {
			globalThis.w = e.code ?? String(e);
		}
		globalThis.done?.();
	}
});
`
			},
			rules: [rule("y.**", "w.**")],
			load: ["w.other", "y.one", "m.box"],
			acts: [["go", (api) => api.y.go(), "global"]],
			expect: { "*": { go: "ok" }, "eager-live": { go: "PERMISSION_DENIED" }, "lazy-live": { go: "PERMISSION_DENIED" } }
		});
	});

	it("the handed-over form is refused when the running module is denied w", async () => {
		await verify({
			name: "x denied w, y hands m's function to x",
			files: {
				"w.mjs": BG_MODULE("w.other"),
				"x.mjs": X,
				"y.mjs": Y,
				"m.mjs": `import { self } from "@cldmv/slothlet/runtime";
export const box = () => ({
	run: async () => {
		await new Promise((r) => setTimeout(r, 1));
		await null;
		try {
			globalThis.w = await self.w.other();
		} catch (e) {
			globalThis.w = e.code ?? String(e);
		}
		globalThis.done?.();
	}
});
`
			},
			rules: [rule("x.**", "w.**")],
			load: ["w.other", "y.one", "m.box"],
			acts: [["hand", (api) => api.y.hand(), "global"]],
			expect: { "*": { hand: "PERMISSION_DENIED" } }
		});
	});

	it("the handed-over form is refused when the maker is denied w", async () => {
		await verify({
			name: "m denied w, y hands m's function to x",
			files: {
				"w.mjs": BG_MODULE("w.other"),
				"x.mjs": X,
				"y.mjs": Y,
				"m.mjs": `import { self } from "@cldmv/slothlet/runtime";
export const box = () => ({
	run: async () => {
		await new Promise((r) => setTimeout(r, 1));
		await null;
		try {
			globalThis.w = await self.w.other();
		} catch (e) {
			globalThis.w = e.code ?? String(e);
		}
		globalThis.done?.();
	}
});
`
			},
			rules: [rule("m.**", "w.**")],
			load: ["w.other", "y.one", "m.box"],
			acts: [["hand", (api) => api.y.hand(), "global"]],
			expect: { "*": { hand: "PERMISSION_DENIED" } }
		});
	});

	it("px's timer runs q's closure, deny px.** -> px.**", async () => {
		await verify({
			name: "timer runs q's closure, deny px->px",
			files: PX_FILES(PX),
			rules: DENY_SELF,
			load: ["px.helper", "q.runs"],
			acts: [["go", (api) => api.q.go(), "global"]],
			expect: { "*": { go: "h" } }
		});
	});

	it("px's timer runs q's closure with px in a folder", async () => {
		await verify({
			name: "timer runs q's closure, folder px/px.mjs",
			files: PX_FILES(PX, "px/px.mjs"),
			rules: DENY_SELF,
			load: ["px.helper", "q.runs"],
			acts: [["go", (api) => api.q.go(), "global"]],
			expect: { "*": { go: "h" }, "lazy-async": { go: "PERMISSION_DENIED" }, "lazy-live": { go: "PERMISSION_DENIED" } }
		});
	});

	it("px's timer awaits before it runs q's closure", async () => {
		await verify({
			name: "timer awaits first",
			files: PX_FILES(PX_AWAITING),
			rules: DENY_SELF,
			load: ["px.helper", "q.runs"],
			acts: [["go", (api) => api.q.go(), "global"]],
			expect: { "*": { go: "h" } }
		});
	});

	it("px's timer runs q's closure in a full run", async () => {
		await verify({
			name: "timer in a full run",
			files: PX_FILES(PX),
			rules: DENY_SELF,
			load: ["px.helper", "q.runs"],
			acts: [["go", (api) => api.slothlet.context.scope({ context: { a: 1 }, isolation: "full", fn: () => api.q.go() }), "global"]],
			expect: { "*": { go: "h" } }
		});
	});

	it("px's timer runs q's leaf", async () => {
		await verify({
			name: "timer runs q's leaf",
			files: PX_FILES(PX),
			rules: DENY_SELF,
			load: ["px.helper", "q.runs"],
			acts: [["leaf", (api) => api.q.leaf(), "global"]],
			expect: { "*": { leaf: "h" } }
		});
	});

	it("px's timer runs q's closure, deny q.** -> px.**", async () => {
		await verify({
			name: "timer, deny q->px",
			files: PX_FILES(PX),
			rules: [rule("q.**", "px.**")],
			load: ["px.helper", "q.runs"],
			acts: [["go", (api) => api.q.go(), "global"]],
			expect: { "*": { go: "PERMISSION_DENIED" } }
		});
	});

	it("q's closure calling px's relayed helper runs as px's own", async () => {
		await verify({
			name: "q's closure calls px.relay -> px.helper",
			files: PX_FILES(PX),
			rules: DENY_SELF,
			load: ["px.helper", "q.runs"],
			acts: [["relayed", (api) => api.q.relayed(), "global"]],
			expect: { "*": { relayed: "h" } }
		});
	});

	it("px's own closure run by q calls its own file, deny px.** -> px.**", async () => {
		await verify({
			name: "px's own closure run by q, deny px->px",
			files: PX_FILES(PX),
			rules: DENY_SELF,
			load: ["px.helper", "q.runs"],
			acts: [["own", (api) => api.px.own(), "global"]],
			expect: { "*": { own: "h" } }
		});
	});

	it("px's own closure run by q is refused by q's deny", async () => {
		await verify({
			name: "px's own closure run by q, deny q->px",
			files: PX_FILES(PX),
			rules: [rule("q.**", "px.**")],
			load: ["px.helper", "q.runs"],
			acts: [["own", (api) => api.px.own(), "global"]],
			expect: { "*": { own: "PERMISSION_DENIED" } }
		});
	});

	it("px's timer runs m's closure, deny m.** -> px.**", async () => {
		await verify({
			name: "timer runs m's closure, deny m->px",
			files: PX_FILES(PX),
			rules: [rule("m.**", "px.**")],
			load: ["px.helper", "q.runs", "m.act"],
			acts: [["go", (api) => api.m.go(), "global"]],
			expect: { "*": { go: "PERMISSION_DENIED" } }
		});
	});

	it("q's closure calling m's act is refused by m's deny", async () => {
		await verify({
			name: "q's closure calls m.act, deny m->px",
			files: PX_FILES(PX),
			rules: [rule("m.**", "px.**")],
			load: ["px.helper", "q.runs", "m.act"],
			acts: [["viaM", (api) => api.q.viaM(), "global"]],
			expect: { "*": { viaM: "PERMISSION_DENIED" } }
		});
	});

	it("z's timer running q's closure is refused by z's deny", async () => {
		await verify({
			name: "z's timer runs q's closure, deny z->px",
			files: PX_FILES(PX),
			rules: [rule("z.**", "px.**")],
			load: ["px.helper", "q.runs", "z.later"],
			acts: [["viaZ", (api) => api.q.viaZ(), "global"]],
			expect: { "*": { viaZ: "PERMISSION_DENIED" } }
		});
	});

	it("px's timer running q's closure to v is refused by px's deny on v", async () => {
		await verify({
			name: "px's timer runs q's closure to v, deny px->v",
			files: PX_FILES(PX),
			rules: [rule("px.**", "v.**")],
			load: ["px.helper", "q.runs", "v.read"],
			acts: [["toV", (api) => api.q.toV(), "global"]],
			expect: { "*": { toV: "PERMISSION_DENIED" } }
		});
	});

	it("q reads px by path under default deny", async () => {
		await verify({
			name: "q reads px by path, default deny",
			files: PX_FILES(PX),
			policy: "deny",
			rules: DEFAULT_DENY_ALLOW_Q,
			load: ["px.init"],
			acts: [["direct", (api) => api.q.direct(), "return"]],
			expect: { "*": { direct: "h" } }
		});
	});

	it("q reads px through a callable the run assigned, default deny", async () => {
		await verify({
			name: "q through px.each, default deny",
			files: PX_FILES(PX),
			policy: "deny",
			rules: DEFAULT_DENY_ALLOW_Q,
			load: ["px.init"],
			acts: [["fixed", (api) => api.q.fixed(), "return"]],
			expect: { "*": { fixed: "h" } }
		});
	});

	it("q reads px through px.dyn, default deny", async () => {
		await verify({
			name: "q through px.dyn, default deny",
			files: PX_FILES(PX),
			policy: "deny",
			rules: DEFAULT_DENY_ALLOW_Q,
			load: ["px.init"],
			acts: [["dyn", (api) => api.q.dyn(), "return"]],
			expect: { "*": { dyn: "h" } }
		});
	});

	it("q reads px through px.obj.each, default deny", async () => {
		await verify({
			name: "q through px.obj.each, default deny",
			files: PX_FILES(PX),
			policy: "deny",
			rules: DEFAULT_DENY_ALLOW_Q,
			load: ["px.init"],
			acts: [["obj", (api) => api.q.obj(), "return"]],
			expect: { "*": { obj: "h" } }
		});
	});

	it("q reads px through px.dyn in a partial run, default deny", async () => {
		await verify({
			name: "q through px.dyn in a partial run",
			files: PX_FILES(PX),
			policy: "deny",
			rules: DEFAULT_DENY_ALLOW_Q,
			load: ["px.init"],
			acts: [["dyn", (api) => api.slothlet.context.run({ a: 1 }, () => api.q.dyn()), "return"]],
			expect: { "*": { dyn: "h" } }
		});
	});

	it("q reads px through px.dyn in a full run, default deny", async () => {
		await verify({
			name: "q through px.dyn in a full run",
			files: PX_FILES(PX),
			policy: "deny",
			rules: DEFAULT_DENY_ALLOW_Q,
			load: ["px.init"],
			acts: [["dyn", (api) => api.slothlet.context.scope({ context: { a: 1 }, isolation: "full", fn: () => api.q.dyn() }), "return"]],
			expect: { "*": { dyn: "h" } }
		});
	});

	it("q reads px through px.each under a deny for everyone", async () => {
		await verify({
			name: "q through px.each, deny ** -> px.**",
			files: PX_FILES(PX),
			rules: DENY_ALL_ALLOW_Q,
			load: ["px.init"],
			acts: [["fixed", (api) => api.q.fixed(), "return"]],
			expect: { "*": { fixed: "h" } }
		});
	});

	it("q reads px through px.dyn under a deny for everyone", async () => {
		await verify({
			name: "q through px.dyn, deny ** -> px.**",
			files: PX_FILES(PX),
			rules: DENY_ALL_ALLOW_Q,
			load: ["px.init"],
			acts: [["dyn", (api) => api.q.dyn(), "return"]],
			expect: { "*": { dyn: "h" } }
		});
	});

	it("px's timer runs q's closure under a deny for everyone", async () => {
		await verify({
			name: "timer, deny ** -> px.**, allow q -> px",
			files: PX_FILES(PX),
			rules: DENY_ALL_ALLOW_Q,
			load: ["px.helper", "q.runs"],
			acts: [["go", (api) => api.q.go(), "global"]],
			expect: { "*": { go: "h" } }
		});
	});

	it("px's timer runs q's closure with an unrelated module loaded", async () => {
		await verify({
			name: "timer with unrelated module y",
			files: { ...PX_FILES(PX), "y.mjs": `export const one = () => 1;\n` },
			rules: DENY_ALL_ALLOW_Q,
			load: ["px.helper", "q.runs", "y.one"],
			acts: [["go", (api) => api.q.go(), "global"]],
			expect: { "*": { go: "h" } }
		});
	});

	it("#1726: a module's top-level work reads a folder it keeps, deny px.** -> px.**", async () => {
		await verify({
			name: "#1726, direct",
			files: MARKER_FILES,
			rules: DENY_SELF,
			late: LATE_SHAPES().direct,
			load: ["px.marker", "a.each"],
			acts: [],
			expect: { "*": { late: "px" }, "eager-live": { late: "PERMISSION_DENIED" }, "lazy-live": { late: "PERMISSION_DENIED" } }
		});
	});

	it("#1726: a callback a caller runs reads the folder, default ceiling", async () => {
		await verify({
			name: "#1726, callback through a.each",
			files: MARKER_FILES,
			rules: DENY_SELF,
			late: LATE_SHAPES()["through a.each"],
			load: ["px.marker", "a.each"],
			acts: [],
			expect: { "*": { late: "px" } }
		});
	});

	it("#1726: a callback a caller runs reads the folder, chain ceiling", async () => {
		await verify({
			name: "#1726, callback through a.each, chain",
			files: MARKER_FILES,
			rules: DENY_SELF,
			caller: { ceiling: "chain" },
			late: LATE_SHAPES()["through a.each, chain"],
			load: ["px.marker", "a.each"],
			acts: [],
			expect: { "*": { late: "px" }, "eager-live": { late: "PERMISSION_DENIED" }, "lazy-live": { late: "PERMISSION_DENIED" } }
		});
	});

	it("#1726: a callback that awaits first reads the folder, default ceiling", async () => {
		await verify({
			name: "#1726, callback through a.wait",
			files: MARKER_FILES,
			rules: DENY_SELF,
			late: LATE_SHAPES()["through a.wait"],
			load: ["px.marker", "a.each"],
			acts: [],
			expect: { "*": { late: "px" } }
		});
	});

	it("#1726: a callback that awaits first reads the folder, chain ceiling", async () => {
		await verify({
			name: "#1726, callback through a.wait, chain",
			files: MARKER_FILES,
			rules: DENY_SELF,
			caller: { ceiling: "chain" },
			late: LATE_SHAPES()["through a.wait, chain"],
			load: ["px.marker", "a.each"],
			acts: [],
			expect: { "*": { late: "px" }, "eager-live": { late: "PERMISSION_DENIED" }, "lazy-live": { late: "PERMISSION_DENIED" } }
		});
	});

	it("#1726: a node kept over an await reads on as the maker's", async () => {
		await verify({
			name: "#1726, node kept, read on",
			files: MARKER_FILES,
			rules: DENY_SELF,
			late: LATE_SHAPES()["node kept, read on"],
			load: ["px.marker", "a.each"],
			acts: [],
			expect: { "*": { late: "px" }, "eager-live": { late: "PERMISSION_DENIED" }, "lazy-live": { late: "PERMISSION_DENIED" } }
		});
	});

	it("#1726: a callback calling a kept reference reads the folder", async () => {
		await verify({
			name: "#1726, callback calls a kept reference",
			files: MARKER_FILES,
			rules: DENY_SELF,
			late: LATE_SHAPES()["callback calls a kept reference"],
			load: ["px.marker", "a.each"],
			acts: [],
			expect: { "*": { late: "px" } }
		});
	});

	it("#1726: a callback calling a kept reference reads the folder, chain ceiling", async () => {
		await verify({
			name: "#1726, callback calls a kept reference, chain",
			files: MARKER_FILES,
			rules: DENY_SELF,
			caller: { ceiling: "chain" },
			late: LATE_SHAPES()["callback calls a kept reference, chain"],
			load: ["px.marker", "a.each"],
			acts: [],
			expect: { "*": { late: "px" }, "eager-live": { late: "PERMISSION_DENIED" }, "lazy-live": { late: "PERMISSION_DENIED" } }
		});
	});

	it("#1726: a callback reading on a kept node reads the folder", async () => {
		await verify({
			name: "#1726, callback reads on a kept node",
			files: MARKER_FILES,
			rules: DENY_SELF,
			late: LATE_SHAPES()["callback reads on a kept node"],
			load: ["px.marker", "a.each"],
			acts: [],
			expect: { "*": { late: "px" } }
		});
	});

	it("#1726: a callback reading on a kept node reads the folder, chain ceiling", async () => {
		await verify({
			name: "#1726, callback reads on a kept node, chain",
			files: MARKER_FILES,
			rules: DENY_SELF,
			caller: { ceiling: "chain" },
			late: LATE_SHAPES()["callback reads on a kept node, chain"],
			load: ["px.marker", "a.each"],
			acts: [],
			expect: { "*": { late: "px" }, "eager-live": { late: "PERMISSION_DENIED" }, "lazy-live": { late: "PERMISSION_DENIED" } }
		});
	});

	it("#1726: a kept run() reads the folder", async () => {
		await verify({
			name: "#1726, kept run()",
			files: MARKER_FILES,
			rules: DENY_SELF,
			late: LATE_SHAPES()["kept run()"],
			load: ["px.marker", "a.each"],
			acts: [],
			expect: { "*": { late: "px" } }
		});
	});

	it("#1726: a getter half taken from a description reads its value", async () => {
		await verify({
			name: "#1726, getter half taken",
			files: MARKER_FILES,
			rules: DENY_SELF,
			late: LATE_SHAPES()["getter half taken"],
			load: ["px.marker", "a.each"],
			acts: [],
			expect: { "*": { late: "px" }, "eager-live": { late: "PERMISSION_DENIED" }, "lazy-live": { late: "PERMISSION_DENIED" } }
		});
	});

	it("#1726: a kept reference reads the folder over an await", async () => {
		await verify({
			name: "#1726, kept reference",
			files: MARKER_FILES,
			rules: DENY_SELF,
			late: LATE_SHAPES()["kept reference"],
			load: ["px.marker", "a.each"],
			acts: [],
			expect: { "*": { late: "px" }, "eager-live": { late: "PERMISSION_DENIED" }, "lazy-live": { late: "PERMISSION_DENIED" } }
		});
	});

	it("#1726: the module's own timer reads the folder", async () => {
		await verify({
			name: "#1726, own timer",
			files: MARKER_FILES,
			rules: DENY_SELF,
			late: LATE_SHAPES()["own timer"],
			load: ["px.marker", "a.each"],
			acts: [],
			expect: { "*": { late: "px" } }
		});
	});

	it("#1726: a promise reaction reads the folder", async () => {
		await verify({
			name: "#1726, reaction",
			files: MARKER_FILES,
			rules: DENY_SELF,
			late: LATE_SHAPES().reaction,
			load: ["px.marker", "a.each"],
			acts: [],
			expect: { "*": { late: "px" } }
		});
	});

	it("a top-level file is allowed its read under a deny for everyone and an allow for it", async () => {
		await verify({
			name: "top level, deny ** -> px, allow late -> px",
			files: MARKER_PX_ONLY,
			rules: [rule("**", "px.**"), rule("late.**", "px.**", "allow")],
			late: LATE_SHAPES().direct,
			load: ["px.marker"],
			acts: [],
			expect: { "*": { late: "px" }, "lazy-live": { late: "PERMISSION_DENIED" } }
		});
	});

	it("a top-level file is allowed its read under default deny and an allow for it", async () => {
		await verify({
			name: "top level, default deny, allow late -> px",
			files: MARKER_PX_ONLY,
			policy: "deny",
			rules: [rule("late.**", "px.**", "allow")],
			late: LATE_SHAPES().direct,
			load: ["px.marker"],
			acts: [],
			expect: { "*": { late: "px" }, "lazy-live": { late: "PERMISSION_DENIED" } }
		});
	});

	it("a top-level file is refused under a deny by name", async () => {
		await verify({
			name: "top level, deny p* -> px",
			files: MARKER_PX_ONLY,
			rules: [rule("p*.**", "px.**")],
			late: LATE_SHAPES().direct,
			load: ["px.marker"],
			acts: [],
			expect: { "*": { late: "px" }, "eager-live": { late: "PERMISSION_DENIED" }, "lazy-live": { late: "PERMISSION_DENIED" } }
		});
	});
});
