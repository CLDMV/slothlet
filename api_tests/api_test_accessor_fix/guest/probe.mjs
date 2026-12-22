/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_accessor_fix/guest/probe.mjs
 *	@Date: 2026-12-21T07:42:38-08:00 (1797867758)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T11:26:52-08:00 (1797967612)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that runs the accessor steps through `self` on a node it names, reporting each answer.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Run a step and report its outcome.
 * @param {function(): *} step - The step.
 * @returns {*} What it answered, or the error's constructor name (a refusal that is a TypeError answers `TypeError`).
 */
function attempt(step) {
	try {
		return step();
	} catch (error) {
		return error instanceof TypeError ? "TypeError" : (error?.constructor?.name ?? String(error));
	}
}

/**
 * The accessor steps on one node, as the plain-JS rows run them: define the accessor, fix it, then read, write,
 * list, describe, and try a second definition and a delete.
 * @param {string} nodeName - The node `self` holds.
 * @param {"plain"|"hidden"} fix - The fixing definition: `{ configurable: false }`, or with `enumerable: false`.
 * @returns {object} Each step's answer.
 */
export function steps(nodeName, fix) {
	const node = self[nodeName];
	const answers = {};
	let setSeen = null;
	answers.define = attempt(() => {
		Object.defineProperty(node, "acc", {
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
		Object.defineProperty(node, "acc", fix === "hidden" ? { enumerable: false, configurable: false } : { configurable: false });
		return "ok";
	});
	answers.read = attempt(() => node.acc);
	answers.write = attempt(() => {
		node.acc = "w";
		return setSeen;
	});
	answers.keys = attempt(() => Object.keys(node).includes("acc"));
	answers.desc = attempt(() => {
		const d = Object.getOwnPropertyDescriptor(node, "acc");
		return d === undefined ? "none" : { enumerable: d.enumerable, configurable: d.configurable, hasGet: "get" in d, hasSet: "set" in d };
	});
	answers.redefine = attempt(() => {
		Object.defineProperty(node, "acc", { get: () => "g2", set() {}, configurable: false });
		return "ok";
	});
	answers.delete = attempt(() => {
		delete node.acc;
		return "ok";
	});
	return answers;
}
