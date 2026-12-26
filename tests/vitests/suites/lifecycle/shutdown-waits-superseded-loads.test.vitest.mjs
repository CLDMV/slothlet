/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/shutdown-waits-superseded-loads.test.vitest.mjs
 *	@Date: 2026-12-23T09:33:01-08:00 (1798047181)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T10:03:52-08:00 (1798049032)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `shutdown()` waits for a load a reload started and let go of (#2261).
 *
 * @description
 * A lazy reload builds a fresh node for the file, starts its load as it compares the two, and lets the fresh node go. The
 * import that load opened still ends, and the file's top level still runs. `shutdown()` waits for the loads in flight, that
 * one included, so a file whose load had started doesn't run after `shutdown()` has resolved.
 *
 * The fixture's file waits on its first line for a gate the row opens once the shutdown has either resolved or been given
 * time to, so the order the file and the shutdown finish in is decided by the shutdown alone.
 * @module tests/vitests/suites/lifecycle/shutdown-waits-superseded-loads
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "shutdown-waits-superseded-loads");
const BASE = path.join(ROOT, "api");

const configs = ["async", "live"].flatMap((runtime) =>
	[undefined, "precise", "fast"].map((attribution) => ({
		runtime,
		permissions: attribution ? { mode: "on", caller: { attribution } } : undefined,
		name: `lazy / ${runtime} / ${attribution ?? "permissions off"}`
	}))
);

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "ns"), { recursive: true });
	writeFileSync(
		path.join(BASE, "ns", "m.mjs"),
		[
			"const hold = globalThis.__h2261?.take() ?? null;",
			"if (hold !== null) {",
			"\tawait hold.gate;",
			'\tif (hold.fails) throw new Error("the held file fails");',
			'\thold.ran("file ran");',
			"}",
			"export function value() {",
			"\treturn 2;",
			"}"
		].join("\n") + "\n"
	);
});

afterAll(() => {
	delete globalThis.__h2261;
	rmSync(ROOT, { recursive: true, force: true });
});

describe.each(configs)("shutdown() and a load a reload superseded > $name", ({ runtime, permissions }) => {
	let api = null;

	beforeEach(async () => {
		api = await slothlet({
			base: BASE,
			mode: "lazy",
			runtime,
			silent: true,
			...(permissions ? { permissions } : {})
		});
	});

	afterEach(async () => {
		delete globalThis.__h2261;
		await api.slothlet.shutdown().catch(() => {});
		api = null;
	});

	/**
	 * Suspend the next file of the module to be imported on its first line.
	 * @param {function(): *} start - Starts the load.
	 * @param {boolean} [fails=false] - Whether the file throws once it is let go.
	 * @returns {Promise<{release: function(): void, ran: Promise<void>, order: string[]}>} The hold, once the file is running.
	 */
	async function heldLoad(start, fails = false) {
		const order = [];
		let release;
		let started;
		let ended;
		const gate = new Promise((resolve) => (release = resolve));
		const running = new Promise((resolve) => (started = resolve));
		const ran = new Promise((resolve) => (ended = resolve));
		let next = {
			gate,
			fails,
			ran: (what) => {
				order.push(what);
				ended();
			}
		};
		globalThis.__h2261 = {
			take: () => {
				const held = next;
				next = null;
				if (held !== null) started();
				return held;
			}
		};
		await start();
		await running;
		return { release, ran, order };
	}

	/**
	 * End the instance, let the file go on once the shutdown has resolved or been given time to, and wait for both.
	 * @param {{release: function(): void, ran: Promise<void>, order: string[]}} held - The held load.
	 * @returns {Promise<string[]>} What happened, in order.
	 */
	async function endThenRelease({ release, ran, order }) {
		const ended = api.slothlet.shutdown().then(() => order.push("ended"));
		await Promise.race([ended, new Promise((resolve) => setTimeout(resolve, 250))]);
		release();
		await Promise.all([ended, ran]);
		return order;
	}

	it("the file of a load a reload started and let go of runs before shutdown() resolves", async () => {
		await api.ns.m.value();
		const held = await heldLoad(() => api.slothlet.api.reload("ns.m"));
		expect(await endThenRelease(held)).toEqual(["file ran", "ended"]);
	});

	it("it does after later reloads and a call the live node has answered", async () => {
		await api.ns.m.value();
		const held = await heldLoad(() => api.slothlet.api.reload("ns.m"));
		await api.slothlet.api.reload("ns.m");
		await api.slothlet.api.reload("ns.m");
		expect(await api.ns.m.value()).toBe(2);
		expect(await endThenRelease(held)).toEqual(["file ran", "ended"]);
	});

	it("control: the file of a load the live node waits for runs before shutdown() resolves", async () => {
		const held = await heldLoad(() => {
			Promise.resolve(api.ns.m.value()).catch(() => {});
		});
		expect(await endThenRelease(held)).toEqual(["file ran", "ended"]);
	});

	it("shutdown() resolves when a load a reload let go of fails", async () => {
		await api.ns.m.value();
		const { release } = await heldLoad(() => api.slothlet.api.reload("ns.m"), true);
		await api.slothlet.api.reload("ns.m");
		const ended = api.slothlet.shutdown();
		release();
		await expect(ended).resolves.toBeUndefined();
	});
});
