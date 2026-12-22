/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/named-exports-fn-print.test.vitest.mjs
 *	@Date: 2026-12-22T05:40:00-08:00 (1797946800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T12:16:23-08:00 (1797970583)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A function member of an instance node prints as plain JS prints it, with named exports beside it (#2070).
 *
 * A module whose file holds named exports beside a default instance composes its members onto a layer over the
 * instance. A function member read through the layer comes back bound to the instance, as a method read is, and
 * the print has shown that bound form — `Proxy([Function …])` — where the plain instance prints the function
 * itself. The plain twin of the fixture's instance, carrying the named exports as members, is the oracle for how
 * the member prints: the host's, a module's, a run's and a module-in-run print of the node shows each function
 * member the way the plain instance shows it, under every util.inspect option the print answers to. What the
 * node's inspect hook hands out is a display stand-in for the original, never the module's own function (#632),
 * and nothing of the member runs for a print. Deny rules pin what the print shows and refuses as it stands: a
 * deny on a composed instance's function member does not hold (#2159) and the member read directly prints the
 * bound form (#2161), while a folder deny hides the member and refuses the read. The rows run in eager/lazy ×
 * async/live × precise/fast, with permissions off (absent and as a real config) and disabled, and under deny
 * rules.
 * @module tests/vitests/suites/unified-wrapper/named-exports-fn-print
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import util from "node:util";
import { resolve } from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { layerUnderlying } from "#helpers/composition";

const FIXTURE = resolve("api_tests/api_test_2070_named_fn_print");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["precise", "fast"].map((attribution) => ({ mode, runtime, attribution })))
);
const OFF_CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, attribution: "off" })));
const MODE_CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "live" }
];

/** The plain twin of the fixture's instance: the same class, the named exports carried as members. */
function makeTwin() {
	class C {
		constructor() {
			this.fn = () => 1;
			this.fn.extra = "E";
		}
	}
	const twin = new C();
	twin.show = function show() {};
	twin.showRun = function showRun() {};
	twin.count = function count() {
		return 0;
	};
	return twin;
}

/** The line a print gives a member, trimmed of its indent and separator: the exact text the member's print is compared by. */
function memberLine(print, member) {
	const line = print.split("\n").find((line) => line.trimStart().startsWith(`${member}:`));
	return line === undefined ? undefined : line.trim().replace(/,$/, "");
}

/** The module's own function behind a composed node's member, read off the value the layer is over. */
function moduleOwnMember(api, member) {
	const impl = resolveWrapper(api.ns).____slothletInternal.impl;
	const underlying = layerUnderlying(impl);
	return underlying[member];
}

describe.each(CONFIGS)(
	"a function member prints as plain JS prints it beside named exports (#2070) — $mode/$runtime/$attribution",
	({ mode, runtime, attribution }) => {
		const options = { base: FIXTURE, mode, runtime, silent: true, permissions: { policy: "allow", caller: { attribution }, rules: [] } };
		const label = attribution;
		let api;

		afterEach(async () => {
			if (api) {
				await api.shutdown();
				api = null;
			}
		});

		it("the host's print shows the member as the plain instance shows it", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			const text = util.inspect(api.ns);
			expect(text, `host print (${label})`).not.toContain("Proxy(");
			expect(memberLine(text, "fn"), `host fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
		});

		it("a module's print shows the member as the plain instance shows it", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			const { mod } = await api.ns.show();
			expect(mod, `module print (${label})`).not.toContain("Proxy(");
			expect(memberLine(mod, "fn"), `module fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
		});

		it("a run's print shows the member as the plain instance shows it", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			const text = await api.slothlet.context.run({}, () => util.inspect(api.ns));
			expect(text, `run print (${label})`).not.toContain("Proxy(");
			expect(memberLine(text, "fn"), `run fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
		});

		it("a module's print in a run shows the member as the plain instance shows it", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			const { mod } = await api.slothlet.context.run({}, () => api.ns.showRun());
			expect(mod, `module print in a run (${label})`).not.toContain("Proxy(");
			expect(memberLine(mod, "fn"), `module fn line in a run (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
		});

		it("the node's inspect hook never hands the module's own function out", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			const hooked = api.ns[util.inspect.custom](2, {}, util.inspect);
			const own = moduleOwnMember(api, "fn");
			expect(hooked.fn, `hook member (${label})`).not.toBe(own);
			expect(hooked.fn.name, `hook member name (${label})`).toBe(twin.fn.name);
			expect(hooked.fn.length, `hook member length (${label})`).toBe(twin.fn.length);
			expect(memberLine(util.inspect(hooked), "fn"), `hook fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
		});

		it("a write through the hook's result does not reach the module's function", async () => {
			api = await slothlet(options);
			const own = moduleOwnMember(api, "fn");
			const hooked = api.ns[util.inspect.custom](2, {}, util.inspect);
			hooked.fn.extra = "X";
			expect(own.extra, `module's own extra (${label})`).toBe("E");
			expect(await api.ns.fn(), `member call (${label})`).toBe(1);
		});

		it("nothing of the member runs for the prints", async () => {
			api = await slothlet(options);
			util.inspect(api.ns);
			await api.ns.show();
			await api.slothlet.context.run({}, () => util.inspect(api.ns));
			api.ns[util.inspect.custom](2, {}, util.inspect);
			expect(await api.ns.count(), `call count (${label})`).toBe(0);
		});

		it("the member still answers as the instance's, read and called", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			expect(typeof api.ns.fn, `member kind (${label})`).toBe(typeof twin.fn);
			expect(await api.ns.fn(), `member call (${label})`).toBe(twin.fn());
			expect(api.ns.fn.extra, `member extra (${label})`).toBe(twin.fn.extra);
		});

		it("the print answers the inspect options as the plain instance does", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			for (const opts of [{ showHidden: true }, { getters: true }, { depth: 0 }, { depth: null }, { showProxy: true }]) {
				const text = util.inspect(api.ns, opts);
				expect(memberLine(text, "fn"), `fn line (${label}, ${Object.keys(opts)[0]})`).toBe(memberLine(util.inspect(twin, opts), "fn"));
			}
		});

		it("a print with customInspect false shows the shell, as it does on next", async () => {
			// Node never calls the hook with customInspect false, so the print is the node's own shell, not the
			// twin's: the same answer next gives (the review's finding 5). Pinned as it stands.
			api = await slothlet(options);
			const text = util.inspect(api.ns, { customInspect: false });
			expect(text, `shell print (${label})`).not.toContain("fn:");
		});
	}
);

describe.each(OFF_CONFIGS)(
	"a function member prints as plain JS prints it beside named exports (#2070) — $mode/$runtime, permissions off",
	({ mode, runtime }) => {
		const options = { base: FIXTURE, mode, runtime, silent: true };
		const label = "off";
		let api;

		afterEach(async () => {
			if (api) {
				await api.shutdown();
				api = null;
			}
		});

		it("the host's print shows the member as the plain instance shows it", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			const text = util.inspect(api.ns);
			expect(text, `host print (${label})`).not.toContain("Proxy(");
			expect(memberLine(text, "fn"), `host fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
		});

		it("a module's print shows the member as the plain instance shows it", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			const { mod } = await api.ns.show();
			expect(mod, `module print (${label})`).not.toContain("Proxy(");
			expect(memberLine(mod, "fn"), `module fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
		});

		it("the node's inspect hook never hands the module's own function out", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			const hooked = api.ns[util.inspect.custom](2, {}, util.inspect);
			expect(hooked.fn, `hook member (${label})`).not.toBe(moduleOwnMember(api, "fn"));
			expect(memberLine(util.inspect(hooked), "fn"), `hook fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
		});

		it("the member still answers as the instance's, read and called", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			expect(typeof api.ns.fn, `member kind (${label})`).toBe(typeof twin.fn);
			expect(await api.ns.fn(), `member call (${label})`).toBe(twin.fn());
		});
	}
);

describe.each(MODE_CONFIGS)(
	"a function member prints as plain JS prints it (#2070) — $mode/$runtime, permissions off as a real config",
	({ mode, runtime }) => {
		const label = "mode off";
		let api;

		afterEach(async () => {
			if (api) {
				await api.shutdown();
				api = null;
			}
		});

		it("the host's print shows the member as the plain instance shows it, and the hook hands no original out", async () => {
			api = await slothlet({
				base: FIXTURE,
				mode,
				runtime,
				silent: true,
				permissions: { mode: "off", caller: { attribution: "precise" } }
			});
			const twin = makeTwin();
			const text = util.inspect(api.ns);
			expect(memberLine(text, "fn"), `host fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
			const hooked = api.ns[util.inspect.custom](2, {}, util.inspect);
			expect(hooked.fn, `hook member (${label})`).not.toBe(moduleOwnMember(api, "fn"));
			expect(memberLine(util.inspect(hooked), "fn"), `hook fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
		});
	}
);

describe.each(MODE_CONFIGS)(
	"a function member prints as plain JS prints it (#2070) — $mode/$runtime, permissions disabled",
	({ mode, runtime }) => {
		const label = "disabled";
		let api;

		afterEach(async () => {
			if (api) {
				await api.shutdown();
				api = null;
			}
		});

		it("the host's print shows the member as the plain instance shows it, and the hook hands no original out", async () => {
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: { mode: "disabled" } });
			const twin = makeTwin();
			const text = util.inspect(api.ns);
			expect(memberLine(text, "fn"), `host fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
			const hooked = api.ns[util.inspect.custom](2, {}, util.inspect);
			expect(hooked.fn, `hook member (${label})`).not.toBe(moduleOwnMember(api, "fn"));
			expect(memberLine(util.inspect(hooked), "fn"), `hook fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
		});
	}
);

describe.each(MODE_CONFIGS)("a deny on the member pins what the print shows (#2159, #2161) — $mode/$runtime", ({ mode, runtime }) => {
	const label = "member deny";
	let api;

	afterEach(async () => {
		if (api) {
			await api.shutdown();
			api = null;
		}
	});

	it("the print shows the member as it does with no deny, and the call is not refused", async () => {
		// A deny on a composed instance's function member does not hold (#2159), and the member read directly
		// prints the bound form (#2161). Pinned as they stand: the print is what no deny shows, and the call
		// answers.
		api = await slothlet({
			base: FIXTURE,
			mode,
			runtime,
			silent: true,
			permissions: { policy: "allow", caller: { attribution: "precise" }, rules: [{ caller: "other.**", target: "ns.fn", effect: "deny" }] }
		});
		const twin = makeTwin();
		const out = await api.other.probe();
		expect(memberLine(out.node, "fn"), `other fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
		expect(out.member, `other member print (${label})`).toBe("Proxy([Function: shadow])");
		expect(out.call, `other call (${label})`).toBe(1);
		expect(memberLine(util.inspect(api.ns), "fn"), `host fn line (${label})`).toBe(memberLine(util.inspect(makeTwin()), "fn"));
	});
});

describe.each(MODE_CONFIGS)(
	"a deny on the member's read and call pins what the print shows (#2159, #2161) — $mode/$runtime",
	({ mode, runtime }) => {
		const label = ":read/:call deny";
		let api;

		afterEach(async () => {
			if (api) {
				await api.shutdown();
				api = null;
			}
		});

		it("a :read deny and a :call deny leave the print and the call as they are without the deny", async () => {
			// Same pinned shapes as the member deny (#2159, #2161).
			for (const suffix of [":read", ":call"]) {
				api = await slothlet({
					base: FIXTURE,
					mode,
					runtime,
					silent: true,
					permissions: {
						policy: "allow",
						caller: { attribution: "precise" },
						rules: [{ caller: "other.**", target: `ns.fn${suffix}`, effect: "deny" }]
					}
				});
				const twin = makeTwin();
				const out = await api.other.probe();
				expect(memberLine(out.node, "fn"), `other fn line (${label} ${suffix})`).toBe(memberLine(util.inspect(twin), "fn"));
				expect(out.member, `other member print (${label} ${suffix})`).toBe("Proxy([Function: shadow])");
				expect(out.call, `other call (${label} ${suffix})`).toBe(1);
				await api.shutdown();
				api = null;
			}
		});
	}
);

describe.each(MODE_CONFIGS)("a deny on the node's read pins what the print shows (#2159, #2161) — $mode/$runtime", ({ mode, runtime }) => {
	const label = "node :read deny";
	let api;

	afterEach(async () => {
		if (api) {
			await api.shutdown();
			api = null;
		}
	});

	it("a :read deny on the node leaves the print and the call as they are without the deny", async () => {
		api = await slothlet({
			base: FIXTURE,
			mode,
			runtime,
			silent: true,
			permissions: {
				policy: "allow",
				caller: { attribution: "precise" },
				rules: [{ caller: "other.**", target: "ns:read", effect: "deny" }]
			}
		});
		const twin = makeTwin();
		const out = await api.other.probe();
		expect(memberLine(out.node, "fn"), `other fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
		expect(out.member, `other member print (${label})`).toBe("Proxy([Function: shadow])");
		expect(out.call, `other call (${label})`).toBe(1);
	});
});

describe.each(MODE_CONFIGS)("a deny on the folder hides the member and refuses the read — $mode/$runtime", ({ mode, runtime }) => {
	const label = "folder deny";
	let api;

	afterEach(async () => {
		if (api) {
			await api.shutdown();
			api = null;
		}
	});

	it("a folder deny hides fn from the reader's print and refuses the read and the call", async () => {
		api = await slothlet({
			base: FIXTURE,
			mode,
			runtime,
			silent: true,
			permissions: { policy: "allow", caller: { attribution: "precise" }, rules: [{ caller: "other.**", target: "ns.**", effect: "deny" }] }
		});
		const out = await api.other.probe();
		expect(out.node, `other node print (${label})`).not.toContain("fn:");
		expect(out.member, `other member read (${label})`).toBe("THREW PERMISSION_DENIED");
		expect(out.call, `other call (${label})`).toBe("THREW PERMISSION_DENIED");
	});
});

describe.each(MODE_CONFIGS)(
	"a deny on the folder for a second caller hides the member and refuses the read — $mode/$runtime",
	({ mode, runtime }) => {
		const label = "second caller folder deny";
		let api;

		afterEach(async () => {
			if (api) {
				await api.shutdown();
				api = null;
			}
		});

		it("a folder deny for third.** hides fn from its print and refuses its read and call", async () => {
			api = await slothlet({
				base: FIXTURE,
				mode,
				runtime,
				silent: true,
				permissions: {
					policy: "allow",
					caller: { attribution: "precise" },
					rules: [{ caller: "third.**", target: "ns.**", effect: "deny" }]
				}
			});
			const out = await api.third.probe();
			expect(out.node, `third node print (${label})`).not.toContain("fn:");
			expect(out.member, `third member read (${label})`).toBe("THREW PERMISSION_DENIED");
			expect(out.call, `third call (${label})`).toBe("THREW PERMISSION_DENIED");
		});
	}
);
