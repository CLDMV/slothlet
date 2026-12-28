/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-held-node-define.test.vitest.mjs
 *	@Date: 2026-12-28T00:56:59-08:00 (1798448219)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T00:56:59-08:00 (1798448219)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node a run read before it mounted a module, and so before it had a tree of its own, is defined on as a
 * plain object is: the run reads what the two definitions leave, and the instance holds no member (#2284).
 *
 * Fixture (written at run time): `data/data.mjs` holds an empty `obj`, so a member the run defines on it is the run's
 * own; `api_tests/api_test_run_write_copies_extra` is the module the run mounts to get a tree of its own.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-held-node-define");
const BASE = path.join(ROOT, "api");
const EXTRA = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_write_copies_extra/api");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "data"), { recursive: true });
	writeFileSync(path.join(BASE, "data", "data.mjs"), "export const obj = {};\n");
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const PERMISSION_MODES = [
	["none", null],
	["off", { mode: "off" }],
	["on", { policy: "allow", caller: { attribution: "precise" }, rules: [] }],
	["disabled", { mode: "disabled" }]
];

const configs = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		PERMISSION_MODES.map(([permission, settings]) => ({
			mode,
			runtime,
			settings,
			name: `${mode} / ${runtime} / permissions ${permission}`
		}))
	)
);

describe.each(configs)("a node a run held from before it got a tree of its own is defined on as a plain object is — $name", (config) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	/**
	 * The member's two definitions on a node read before the run mounts a module, and what each answered.
	 * @param {object} first - The first definition, made before the mount.
	 * @param {object} second - The second, made after it.
	 * @returns {Promise<{answer: string, read: *, instance: (PropertyDescriptor|undefined)}>} How the second definition went, what the held node reads, and what the instance holds.
	 */
	const heldAcrossMount = async (first, second) => {
		api = await slothlet({
			base: BASE,
			mode: config.mode,
			runtime: config.runtime,
			silent: true,
			...(config.settings ? { permissions: config.settings } : {})
		});
		const seen = await api.slothlet.context.run.self({}, async (view) => {
			const node = (await view.data).obj;
			Object.defineProperty(node, "ax", first);
			await api.slothlet.api.add("extra2057", EXTRA, { id: "extra2057" });
			let answer = "defined";
			try {
				Object.defineProperty(node, "ax", second);
			} catch (error) {
				answer = error instanceof TypeError ? "TypeError" : "threw";
			}
			let read;
			try {
				read = node.ax;
			} catch {
				read = "threw";
			}
			return { answer, read };
		});
		return { ...seen, instance: Object.getOwnPropertyDescriptor((await api.data).obj, "ax") };
	};

	/**
	 * The same two definitions on a plain object.
	 * @param {object} first - The first definition.
	 * @param {object} second - The second definition.
	 * @returns {{answer: string, read: *}} How the second went and what the object reads.
	 */
	const plainTwin = (first, second) => {
		const holder = {};
		Object.defineProperty(holder, "ax", first);
		let answer = "defined";
		try {
			Object.defineProperty(holder, "ax", second);
		} catch (error) {
			answer = error instanceof TypeError ? "TypeError" : "threw";
		}
		return { answer, read: holder.ax };
	};

	const shapes = [
		["a data member fixed", { value: 1, writable: true, enumerable: true, configurable: true }, { configurable: false }],
		[
			"a data member fixed read-only",
			{ value: 1, writable: true, enumerable: true, configurable: true },
			{ writable: false, configurable: false }
		],
		["a read-only member fixed", { value: 1, writable: false, enumerable: true, configurable: true }, { configurable: false }],
		[
			"a writable member fixed non-enumerable",
			{ value: 1, writable: true, enumerable: true, configurable: true },
			{ enumerable: false, configurable: false }
		]
	];

	it.each(shapes)(
		"a definition of %s through the held node reads as on a plain object and leaves the instance alone (#2284)",
		async (_name, first, second) => {
			const seen = await heldAcrossMount(first, second);
			expect(seen.read).toBe(plainTwin(first, second).read);
			expect(seen.instance).toBe(undefined);
		}
	);
});

describe.each(["eager", "lazy"].flatMap((mode) => ["full", "partial"].map((isolation) => ({ mode, isolation }))))(
	"JSON of a node a run held from before it got a tree of its own — $mode / $isolation",
	({ mode, isolation }) => {
		it("shows what was written after the tree, as a plain object's does (#2284)", async () => {
			const api = await slothlet({ base: BASE, mode, silent: true, scope: { isolation } });
			await api.slothlet.context.run.self({}, async (view) => {
				const node = (await view.data).obj;
				node.a = 2;
				await api.slothlet.api.add("extra2057", EXTRA, { id: "extra2057" });
				node.a = 3;
				expect(JSON.parse(JSON.stringify(node)).a).toBe(3);
			});
			await api.slothlet.shutdown();
		});
	}
);
