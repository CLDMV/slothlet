/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_view_r4b/api/agenta/agenta.mjs
 *	@Date: 2026-12-10T02:00:00-08:00 (1796896800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T06:26:16-08:00 (1796912776)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture for #1277, caller identity through a run's view: a target that reports who called it, and a module leaf that uses a view it is handed, now and from a timer and a promise callback, and inside a resource a host adopted.
 */

import { self } from "@cldmv/slothlet/runtime";

const codeOf = (error) => error?.code ?? String(error);

/**
 * What the target answers for the code using `view`.
 * @param {object} view - A run's view.
 * @returns {Promise<object>} The answer, or the error code.
 */
async function use(view) {
	try {
		return await view.target.ping();
	} catch (error) {
		return { code: codeOf(error) };
	}
}

/**
 * Use the view's getter, generator and symbol-keyed method.
 * @param {object} view - A run's view.
 * @returns {Promise<object>} What each answered.
 */
export async function members(view) {
	try {
		await view.target.ping();
		const read = view.target.acc.who;
		const steps = [...view.target.gen()];
		const text = JSON.parse(`${view.target.prim}`);
		return { accessor: read, generator: steps, symbol: text };
	} catch (error) {
		return { code: codeOf(error) };
	}
}

/**
 * Use the view now.
 * @param {object} view - A run's view.
 * @returns {Promise<object>} What the target answered.
 */
export async function call(view) {
	return use(view);
}

/**
 * Use the view from a promise callback and a timer this leaf starts.
 * @param {object} view - A run's view.
 * @returns {Promise<object>} What the target answered each.
 */
export function later(view) {
	const promise = Promise.resolve().then(() => use(view));
	const timer = new Promise((resolve) => setTimeout(() => resolve(use(view)), 5));
	return Promise.all([promise, timer]).then(([first, second]) => ({ promise: first, timer: second }));
}

/**
 * Enter a resource the host adopted, and use the view from a promise callback and a timer started inside it.
 * @param {object} resource - An `AsyncResource` the host made.
 * @param {object} view - A run's view.
 * @returns {Promise<object>} What the target answered each.
 */
export function enter(resource, view) {
	let promise;
	let timer;
	resource.runInAsyncScope(() => {
		promise = Promise.resolve().then(() => use(view));
		timer = new Promise((resolve) => setTimeout(() => resolve(use(view)), 5));
	});
	return Promise.all([promise, timer]).then(([first, second]) => ({ promise: first, timer: second }));
}

/**
 * What the view answers for this leaf: the target's report and the run's world.
 * @param {object} view - A run's view.
 * @returns {Promise<object>} The report (or the error code), and `x` from the view.
 */
async function observe(view) {
	const x = view.x;
	return { answer: await use(view), x };
}

/**
 * Enter a resource the host adopted, and use the view in it now, from a promise callback and from a timer.
 * @param {object} resource - An `AsyncResource` the host made.
 * @param {object} view - A run's view.
 * @returns {Promise<object>} What the view answered each way.
 */
export function adopted(resource, view) {
	let sync;
	let promise;
	let timer;
	resource.runInAsyncScope(() => {
		sync = observe(view);
		promise = Promise.resolve().then(() => observe(view));
		timer = new Promise((resolve) => setTimeout(() => resolve(observe(view)), 5));
	});
	return Promise.all([sync, promise, timer]).then(([now, later, timed]) => ({ sync: now, promise: later, timer: timed }));
}

/**
 * Who this leaf is.
 * @returns {string} Its path.
 */
export function me() {
	return self.slothlet.metadata.self().path.join(".");
}
