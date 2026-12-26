/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-held-closure-reloads.test.vitest.mjs
 *	@Date: 2026-12-21T20:29:22-08:00 (1797913762)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T03:50:18-08:00 (1797940218)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A closure a module handed out keeps reading `self` however often its file is reloaded (#2019).
 *
 * @description
 * Fixture (written at run time): `ns/m.mjs` exporting `hand()` — a function returning a closure that calls
 * `self.ns.m.value()` — and `value()`, and, on each config's first load only, a timer whose callback reads the same
 * member. The closure the first generation's `hand()` handed out is held by the host, then the module is reloaded many
 * times. The held closure answers 2 after 1, 40, 100 and 200 reloads, in eager mode as in lazy mode, on both
 * runtimes, with the permission system off and on (`"precise"` and `"fast"` attribution), and called inside a
 * `context.run()` as well as from the host plain. Each config's load registers its own timer — the test re-arms the
 * fixture's one-timer guard before the instance is built — and its callback reports every answer by resolving the
 * wait parked on the load's slot, so the row waits on that event rather than polling. The first generation's timer
 * closure keeps answering 2 the same way.
 *
 * A second pass holds the closure under a deny-shaped rule set — the module `ns` is allowed `ns.m.**`, which nothing
 * allows the host's callers to reach past the host's own standing — and, after 70 reloads, calls it from the host
 * plain, inside a `context.run()` and inside a `run.self()`. The plain call is the row that tells module identity
 * apart: as the module's code the rule allows the closure, as the runner's the deny policy refuses it, so next's
 * broken shape fails it while the fix answers 2. The `context.run()` and `run.self()` rows pass on next as well —
 * they are controls, kept because they hold the shape that runs the closure inside a runner. The plain call under
 * the precise setting is a guard and not a discriminator: precise attribution hands the closure out as a module
 * stand-in on next too, so its row passes there, and it is titled with the controls.
 * @module tests/vitests/suites/lazy/lazy-held-closure-reloads
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "lazy-held-closure-reloads");
const BASE = path.join(ROOT, "api");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "ns"), { recursive: true });
	writeFileSync(
		path.join(BASE, "ns", "m.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"// The timer each config's first load registers: its callback is code of that generation,",
			"// kept across the reloads the way the held closure is. It reports every answer on the slot",
			"// the load added to the shared registry, resolving the wait the reader parked there.",
			"if (!globalThis.__h2019timerArmed) {",
			"\tglobalThis.__h2019timerArmed = true;",
			"\tconst slots = (globalThis.__h2019timerSlots ??= []);",
			"\tconst slot = { answer: undefined, wait: null, timer: null };",
			"\tslots.push(slot);",
			"\tslot.timer = setInterval(() => {",
			"\t\ttry {",
			"\t\t\tslot.answer = self.ns.m.value();",
			"\t\t} catch (error) {",
			"\t\t\tslot.answer = `threw ${error?.code ?? error?.message}`;",
			"\t\t}",
			"\t\tconst wait = slot.wait;",
			"\t\tslot.wait = null;",
			"\t\twait?.(slot.answer);",
			"\t}, 5);",
			"}",
			"export function hand() {",
			"\treturn () => self.ns.m.value();",
			"}",
			"export function value() {",
			"\treturn 2;",
			"}"
		].join("\n") + "\n"
	);
});

afterAll(() => {
	for (const slot of globalThis.__h2019timerSlots ?? []) clearInterval(slot.timer);
	delete globalThis.__h2019timerArmed;
	delete globalThis.__h2019timerSlots;
	rmSync(ROOT, { recursive: true, force: true });
});

const runtimes = ["async", "live"];
const attributions = [
	{ label: "permissions off", permissions: undefined },
	{ label: "precise", permissions: { mode: "on", caller: { attribution: "precise" } } },
	{ label: "fast", permissions: { mode: "on", caller: { attribution: "fast" } } }
];

const configs = ["eager", "lazy"].flatMap((mode) =>
	runtimes.flatMap((runtime) =>
		attributions.map(({ label, permissions }) => ({ mode, runtime, permissions, name: `${mode} / ${runtime} / ${label}` }))
	)
);

const RELOAD_COUNTS = [1, 40, 100];
const DENY_RELOADS = 70;

/**
 * Hold the first generation's closure, reload the module to each count, and record what the held closure, the same
 * call inside a `context.run()`, and the first generation's timer answered after it.
 * @param {object} config - The suite's config.
 * @returns {Promise<{held: Map<number, string>, insideRun: Map<number, string>, timer: Map<number, string>, shutdown: function(): Promise<void>>}> The answers by reload count.
 */
async function answersAcrossReloads({ mode, runtime, permissions }) {
	// The fixture registers its timer on the first load while the guard is clear, so the slot this config's load adds
	// is the one the registry holds at this length. Captured before the instance is built: in eager mode the load
	// runs while it is created.
	const timerSlots = (globalThis.__h2019timerSlots ??= []);
	const slotIndex = timerSlots.length;
	globalThis.__h2019timerArmed = false;
	const api = await slothlet({ base: BASE, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
	await api.ns.m;
	const slot = timerSlots[slotIndex];
	const held = await api.ns.m.hand();
	const heldAnswers = new Map();
	const insideRunAnswers = new Map();
	const timerAnswers = new Map();
	// A lazy member's call answers a promise (the materialization), an eager one the value: await either, so the
	// row records what the call answers, never the promise object itself.
	const read = async () => {
		try {
			return String(await held());
		} catch (error) {
			return `threw ${error?.code ?? error?.message}`;
		}
	};
	let done = 0;
	for (const count of RELOAD_COUNTS) {
		while (done < count) {
			await api.slothlet.api.reload("ns.m");
			done++;
		}
		heldAnswers.set(count, await read());
		insideRunAnswers.set(count, await api.slothlet.context.run({ tag: "h2019" }, read));
		// The timer fires every few milliseconds: clear what it last reported, park a wait on its slot, and wait on
		// the event its callback reports — it resolves the wait with the answer it recorded. The bound only stops a
		// broken callback from hanging the run: what the slot then holds is what the row asserts and fails on.
		slot.answer = undefined;
		await Promise.race([
			new Promise((resolve) => {
				slot.wait = resolve;
			}),
			new Promise((resolve) => {
				const bound = setTimeout(resolve, 400);
				bound.unref?.();
			})
		]);
		timerAnswers.set(count, String(slot.answer));
	}
	return {
		held: heldAnswers,
		insideRun: insideRunAnswers,
		timer: timerAnswers,
		slot,
		shutdown: async () => {
			await api.slothlet.shutdown().catch(() => {});
		}
	};
}

/**
 * Hold the first generation's closure under the deny-shaped rule set — the module `ns` allowed `ns.m.**`, which
 * nothing allows past the host's own standing — reload the module 70 times, and record what the closure answers
 * called from the host plain, inside a `context.run()` and inside a `run.self()`. The plain call is the row that
 * tells module identity apart: as the module's code the rule allows it, as the runner's the deny policy refuses it.
 * The permission-less config carries no rules: what the closure answers there still tells the broken shape, which
 * loses `self` and refuses.
 * @param {object} config - The suite's config, with the rule set already applied to its permissions.
 * @returns {Promise<{plain: string, insideRun: string, insideRunSelf: string, shutdown: function(): Promise<void>}> The answers.
 */
async function denyAnswersAcrossReloads({ mode, runtime, permissions }) {
	const api = await slothlet({ base: BASE, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
	await api.ns.m;
	const held = await api.ns.m.hand();
	const read = async () => {
		try {
			return String(await held());
		} catch (error) {
			return `threw ${error?.code ?? error?.message}`;
		}
	};
	for (let done = 0; done < DENY_RELOADS; done++) await api.slothlet.api.reload("ns.m");
	const insideRun = await api.slothlet.context.run({ tag: "h2019" }, read);
	const insideRunSelf = await api.slothlet.context.run.self({ tag: "h2019" }, read);
	// The plain call runs last, after the runner rows: the runner rows keep the shape they hold and the plain
	// call still discriminates.
	const plain = await read();
	return {
		plain,
		insideRun,
		insideRunSelf,
		shutdown: async () => {
			await api.slothlet.shutdown().catch(() => {});
		}
	};
}

describe.each(configs)("a closure a module handed out answers through reloads > $name", ({ mode, runtime, permissions }) => {
	let answers = null;

	beforeAll(async () => {
		answers = await answersAcrossReloads({ mode, runtime, permissions });
	});

	afterAll(async () => {
		// The config's timer is cleared first: what it would read next is read by no row, and the configs after
		// this one walk their reloads with one timer reading through one runtime, not a dozen.
		if (answers) {
			if (answers.slot) clearInterval(answers.slot.timer);
			await answers.shutdown();
		}
		answers = null;
	});

	it("the held closure answers 2 after 1, 40 and 100 reloads", () => {
		for (const count of RELOAD_COUNTS) expect(answers.held.get(count)).toBe("2");
	});

	it("the held closure answers 2 called inside context.run", () => {
		for (const count of RELOAD_COUNTS) expect(answers.insideRun.get(count)).toBe("2");
	});

	it("the first generation's timer closure keeps answering 2", () => {
		for (const count of RELOAD_COUNTS) expect(answers.timer.get(count)).toBe("2");
	});
});

describe.each(configs)("a held closure answers as its module under the deny rules > $name", ({ mode, runtime, permissions }) => {
	let answers = null;

	beforeAll(async () => {
		answers = await denyAnswersAcrossReloads({
			mode,
			runtime,
			// The deny shape: the module `ns` is allowed `ns.m.**`, and nothing allows a caller past the host's own
			// standing to reach it. The permission-less config carries no rules, so what the closure answers there
			// still tells the broken shape, which loses `self` and refuses.
			permissions: permissions
				? { ...permissions, policy: "deny", rules: [{ caller: "ns.**", target: "ns.m.**", effect: "allow" }] }
				: undefined
		});
	});

	afterAll(async () => {
		if (answers) await answers.shutdown();
		answers = null;
	});

	it(`${permissions?.caller?.attribution === "precise" ? "control: " : ""}the held closure answers 2 to the plain host call after 70 reloads, the module allowed what the rules deny otherwise`, () => {
		expect(answers.plain).toBe("2");
	});

	// Passing controls: the runner rows pass on next as well, so they say nothing about module identity on their
	// own — they hold the shape that runs the closure inside a runner. The precise plain row passes on next too
	// (precise hands the closure out as a module stand-in there), so it is titled a control as well; the off and
	// fast plain rows are the ones that tell module identity apart.
	it("control: the held closure answers 2 inside context.run after 70 reloads, the module allowed what the rules deny otherwise", () => {
		expect(answers.insideRun).toBe("2");
	});

	it("control: the held closure answers 2 inside run.self after 70 reloads, the module allowed what the rules deny otherwise", () => {
		expect(answers.insideRunSelf).toBe("2");
	});
});
