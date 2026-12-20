/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_answer_twin/lib/state.mjs
 *	@Date: 2026-12-19T19:09:56-08:00 (1797736196)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T01:31:19-08:00 (1797759079)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview State shared by the getter-answer-twin fixture's modules: what each getter answers, how often the
 * counted getter ran and the error the throwing getter throws.
 * @module api_tests/api_test_getter_answer_twin/lib/state
 */

/**
 * What the getters answer, how often the counted one ran, and the error the throwing one throws, the objects the
 * shared twins hold (one for every instance), the traps the module's Proxy ran and the answers the kept-node rows keep.
 * Kept on the global object, so every module of the fixture, in every instance, reads the same record however its files
 * were loaded.
 */
export const state = (globalThis[Symbol.for("slothlet.test.getterAnswerTwin")] ??= {
	calls: 0,
	failure: new RangeError("the getter failed"),
	counted: { s: "value", inner: { t: "deep" } },
	stable: { s: "value", inner: { t: "deep" } },
	swing: { s: "value" },
	dswing: { s: "value" },
	sharedN: {
		fn() {
			return "called";
		}
	},
	sharedD: {
		fn() {
			return "called";
		}
	},
	traps: {},
	keptN: null,
	keptD: null,
	keptModule: null,
	held: null,
	ref: null
});

/**
 * Run a full collection with the collector the test hands the fixture.
 * @returns {void}
 */
export const collect = () => globalThis[Symbol.for("slothlet.test.getterAnswerTwin.collect")]();
