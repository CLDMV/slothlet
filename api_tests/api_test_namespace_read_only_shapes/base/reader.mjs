/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_namespace_read_only_shapes/base/reader.mjs
 *	@Date: 2026-12-22T00:00:00-08:00 (1797926400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T00:00:00-08:00 (1797926400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module side of the shapes suite: the same reads through `self.slothlet`.
 * @module api_tests/api_test_namespace_read_only_shapes/base/reader
 */

import { self } from "@cldmv/slothlet/runtime";
import {
	constructs,
	forms,
	setterCalls,
	inheritsEnv,
	getterWrites,
	prototypeWrites,
	hierarchy,
	ownObjects,
	returnsAndMethods,
	frozenLater
} from "../lib/shapes.mjs";

/**
 * Construct through a class or function of the host's reference.
 * @param {string} name - Its member name.
 * @returns {object} The answers.
 */
export function construct(name) {
	return constructs(self.slothlet.diag.reference[name]);
}

/**
 * Extending a generator, and a frozen array's length.
 * @returns {object} The answers.
 */
export function shapes() {
	return forms(self.slothlet.diag.reference);
}

/**
 * The setter calls.
 * @returns {object} What each gave.
 */
export function setters() {
	return setterCalls(self.slothlet.diag.reference);
}

/**
 * An inheritor of `slothlet.env`.
 * @param {string} held - A variable it holds.
 * @returns {object} The answers.
 */
export function inherit(held) {
	return inheritsEnv(self.slothlet.env, held);
}

/**
 * List the host's reference with its values, after listing it once to warm whatever is kept: which of `trap` and `zz`
 * the entries give, and what `in` and a read answer for `zz` after.
 * @returns {object} The answers.
 */
export function listing() {
	const reference = self.slothlet.diag.reference;
	Object.keys(reference);
	const entries = Object.entries(reference)
		.map(([key]) => key)
		.filter((key) => key === "trap" || key === "zz");
	let read;
	try {
		read = reference.zz;
	} catch (error) {
		read = { threw: error?.code };
	}
	return { entries, has: "zz" in reference, read };
}

/**
 * One of the shapes helpers of `lib/shapes.mjs` on the host's reference, as this module reads it.
 * @param {string} name - `getterWrites`, `prototypeWrites`, `hierarchy`, `ownObjects`, `returnsAndMethods` or `frozenLater`.
 * @returns {object} The answers.
 */
export function hostShapes(name) {
	const helpers = { getterWrites, prototypeWrites, hierarchy, ownObjects, returnsAndMethods, frozenLater };
	return helpers[name](self.slothlet.diag.reference);
}

/**
 * The same, inside a run this module opens, through the run's view.
 * @param {string} name - As for {@link hostShapes}.
 * @returns {object} The answers.
 */
export function hostShapesInRun(name) {
	const helpers = { getterWrites, prototypeWrites, hierarchy, ownObjects, returnsAndMethods, frozenLater };
	return self.slothlet.context.run.self({}, (view) => helpers[name](view.slothlet.diag.reference));
}
