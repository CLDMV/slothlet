/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/accessor-fix-descriptor.test.vitest.mjs
 *	@Date: 2026-12-12T00:00:00-08:00 (1797062400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T00:00:00-08:00 (1797062400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A definition that fixes an accessor keeps the member as the node holds it, as the same steps on a
 * plain object answer (#1379).
 *
 * @description
 * Fixture `api_test_accessor_fix`: data nodes holding an exported object, a function, a class, an instance and an
 * array, and a module that runs the same steps through `self`. Each row defines an accessor on the node
 * (`{ get, set, enumerable: true, configurable: true }`), fixes it with a definition that leaves the halves out
 * (`{ configurable: false }`, or with `enumerable: false` as well), then reads, writes, lists and describes the
 * member, and tries a second, different definition and a delete. Every row runs the same steps on a plain object
 * beside the node and compares the answers: both halves and the enumerability stay, the second definition and the
 * delete are refused. Arrays take their own path (see `definePropertyTrap`); their rows hold the same comparison.
 *
 * @module tests/vitests/suites/unified-wrapper/accessor-fix-descriptor
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_accessor_fix");

/** The data nodes the rows fix an accessor on. */
const NODES = ["obj", "fn", "cls", "inst"];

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
 * The accessor steps on one target, as the plain-JS answer has them: define the accessor, fix it, then read,
 * write, list, describe, and try a second definition and a delete.
 * @param {object} target - The node view, or the plain object.
 * @param {"plain"|"hidden"} fix - The fixing definition: `{ configurable: false }`, or with `enumerable: false`.
 * @returns {object} Each step's answer.
 */
function stepsOn(target, fix) {
	const answers = {};
	let setSeen = null;
	answers.define = attempt(() => {
		Object.defineProperty(target, "acc", {
			get: () => "g1",
			set(value) {
				setSeen = value;
			},
			enumerable: true,
			configurable: true
		});
		return "ok";
	});
	answers.fix = attempt(() => {
		Object.defineProperty(target, "acc", fix === "hidden" ? { enumerable: false, configurable: false } : { configurable: false });
		return "ok";
	});
	answers.read = attempt(() => target.acc);
	answers.write = attempt(() => {
		target.acc = "w";
		return setSeen;
	});
	answers.keys = attempt(() => Object.keys(target).includes("acc"));
	answers.desc = attempt(() => {
		const d = Object.getOwnPropertyDescriptor(target, "acc");
		return d === undefined ? "none" : { enumerable: d.enumerable, configurable: d.configurable, hasGet: "get" in d, hasSet: "set" in d };
	});
	answers.redefine = attempt(() => {
		Object.defineProperty(target, "acc", { get: () => "g2", set() {}, configurable: false });
		return "ok";
	});
	answers.delete = attempt(() => {
		delete target.acc;
		return "ok";
	});
	return answers;
}

describe.each(getMatrixConfigs({}))("fixing an accessor keeps what the member holds (#1379) > $name", ({ config }) => {
	/** @type {object|undefined} The composed api. */
	let api;
	/** @type {object|undefined} The plain object the same steps run on. */
	let plain;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Load the base with the data nodes and mount the guest module; every node is touched, so a lazy load has
	 * happened before the steps.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load() {
		api = await slothlet({ ...config, base: path.join(FIXTURE, "base"), silent: true });
		await api.slothlet.api.add("guest", path.join(FIXTURE, "guest"), { id: "guest" });
		void api.obj;
		void api.fn;
		void api.cls;
		void api.inst;
		void api.arr;
		plain = {};
		return api;
	}

	describe("by the host", () => {
		it.each(NODES)(
			"fixing the %s node's accessor with { configurable: false } keeps both halves, as the plain object answers",
			async (node) => {
				await load();
				expect(stepsOn(api[node], "plain")).toEqual(stepsOn(plain, "plain"));
			}
		);

		it.each(NODES)(
			"fixing the %s node's accessor with { enumerable: false, configurable: false } keeps both halves, as the plain object answers",
			async (node) => {
				await load();
				expect(stepsOn(api[node], "hidden")).toEqual(stepsOn(plain, "hidden"));
			}
		);
	});

	describe("by a module through self", () => {
		it.each(NODES)(
			"fixing the %s node's accessor with { configurable: false } keeps both halves, as the plain object answers",
			async (node) => {
				await load();
				const answers = await api.guest.probe.steps(node, "plain");
				expect(answers).toEqual(stepsOn(plain, "plain"));
			}
		);

		it.each(NODES)(
			"fixing the %s node's accessor with { enumerable: false, configurable: false } keeps both halves, as the plain object answers",
			async (node) => {
				await load();
				const answers = await api.guest.probe.steps(node, "hidden");
				expect(answers).toEqual(stepsOn(plain, "hidden"));
			}
		);
	});

	describe("inside a run", () => {
		it.each(NODES)(
			"fixing the %s node's accessor with { configurable: false } keeps both halves, as the plain object answers",
			async (node) => {
				await load();
				await api.slothlet.context.run.self({}, async (view) => {
					expect(stepsOn(view[node], "plain")).toEqual(stepsOn(plain, "plain"));
				});
			}
		);

		it.each(NODES)(
			"fixing the %s node's accessor with { enumerable: false, configurable: false } keeps both halves, as the plain object answers",
			async (node) => {
				await load();
				await api.slothlet.context.run.self({}, async (view) => {
					expect(stepsOn(view[node], "hidden")).toEqual(stepsOn(plain, "hidden"));
				});
			}
		);
	});

	describe("on an array node", () => {
		it("fixing the array's accessor with { configurable: false } keeps both halves, as the plain object answers", async () => {
			await load();
			expect(stepsOn(api.arr, "plain")).toEqual(stepsOn(plain, "plain"));
		});

		it("fixing the array's accessor with { enumerable: false, configurable: false } keeps both halves, as the plain object answers", async () => {
			await load();
			expect(stepsOn(api.arr, "hidden")).toEqual(stepsOn(plain, "hidden"));
		});

		it("a module fixing the array's accessor with { configurable: false } keeps both halves, as the plain object answers", async () => {
			await load();
			const answers = await api.guest.probe.steps("arr", "plain");
			expect(answers).toEqual(stepsOn(plain, "plain"));
		});
	});
});
