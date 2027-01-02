/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2287_own_variable_symbol/api/data/reader.mjs
 *	@Date: 2026-12-27T00:00:00-08:00 (1798358400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:15-08:00 (1798824855)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that calls the data module's symbol-keyed function three ways, so a deny rule on the target
 * is met by a plain call, a call through the descriptor and a free call alike (#2287).
 * @module api_tests/api_test_2287_own_variable_symbol/api/data/reader
 */

import { self } from "@cldmv/slothlet/runtime";

const S = Symbol.for("slothlet.test.2287.symbol");

/**
 * Call the symbol-keyed function the plain way.
 * @returns {string} The function's answer.
 */
export function call() {
	return self.data.o[S]();
}

/**
 * Take the function out and call it free of the object.
 * @returns {string} The function's answer.
 */
export function free() {
	const fn = self.data.o[S];
	return fn();
}

/**
 * Call the function through its property descriptor.
 * @returns {string} The function's answer.
 */
export function desc() {
	const d = Object.getOwnPropertyDescriptor(self.data.o, S);
	return d.value();
}
