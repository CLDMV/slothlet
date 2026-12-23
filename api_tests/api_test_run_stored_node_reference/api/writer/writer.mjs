/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_stored_node_reference/api/writer/writer.mjs
 *	@Date: 2026-12-21T20:56:47-08:00 (1797915407)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T18:47:27-08:00 (1797994047)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that writes below a node it is handed, and that stores a node in a run of its own.
 * @module api_tests/api_test_run_stored_node_reference/api/writer
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Answer, so a caller can load the module before it uses it.
 * @returns {boolean} True.
 */
export function ready() {
	return true;
}

/**
 * Run a step and report whether it threw, with the error code.
 * @param {Function} step - The step.
 * @returns {Promise<{ok: boolean, value?: *, code?: string}>} The outcome.
 */
async function attempt(step) {
	try {
		return { ok: true, value: await step() };
	} catch (error) {
		return { ok: false, code: error?.code ?? String(error) };
	}
}

/**
 * Write a member below the node handed in.
 * @param {{inner: {n: number}}} node - The node.
 * @returns {number} The member read back.
 */
export function put(node) {
	node.inner.n = 5;
	return node.inner.n;
}

/**
 * In a run of its own, write `top` on the data node directly and through a key it stored the node under.
 * @returns {Promise<{direct: object, stored: object}>} The outcome of each write.
 */
export async function store() {
	return self.slothlet.context.run.self({}, async (v) => ({
		direct: await attempt(() => {
			v.data.box.top = 3;
			return v.data.box.top;
		}),
		stored: await attempt(() => {
			v.x = v.data.box;
			v.x.top = 3;
			return v.x.top;
		})
	}));
}

/**
 * In a run of its own, read the data node directly and through a key it stored the node under.
 * @returns {Promise<{direct: object, stored: object}>} The outcome of each read.
 */
export async function read() {
	return self.slothlet.context.run.self({}, async (v) => ({
		direct: await attempt(() => v.data.box.inner.n),
		stored: await attempt(() => {
			v.x = v.data.box;
			return v.x.inner.n;
		})
	}));
}

/**
 * In a run of its own, store the twin node it reads and write through the stored key.
 * @returns {Promise<{direct: object, stored: object, removed: object, called: object}>} The outcome of each step.
 */
export async function twin() {
	return self.slothlet.context.run.self({}, async (v) => {
		const direct = await attempt(() => {
			v.twin.a.store = 5;
			return v.twin.a.store;
		});
		v.saved = await self.twin.a;
		return {
			direct,
			stored: await attempt(() => {
				v.saved.store = 5;
				return v.saved.store;
			}),
			removed: await attempt(() => delete v.saved.store),
			called: await attempt(() => v.saved.who() !== undefined)
		};
	});
}

/**
 * In a run of its own, store the twin node's view under a key of an object the run made and call its method there.
 * @returns {Promise<{ok: boolean, value?: *, code?: string}>} The outcome of the call, awaited.
 */
export async function boxed() {
	return self.slothlet.context.run.self({}, async (v) =>
		attempt(() => {
			v.box = {};
			v.box.saved = v.twin.a;
			return v.box.saved.who();
		})
	);
}

/**
 * Write `top` on the data node directly and through the key `x` a run stored the node under, through the run's view
 * it is handed.
 * @param {object} v - The run's view.
 * @returns {Promise<{direct: object, stored: object}>} The outcome of each write.
 */
export async function poke(v) {
	return {
		direct: await attempt(() => {
			v.data.box.top = 3;
			return v.data.box.top;
		}),
		stored: await attempt(() => {
			v.x.top = 3;
			return v.x.top;
		})
	};
}

/**
 * Read the data node directly and through the key `x` a run stored the node under, through the run's view it is handed.
 * @param {object} v - The run's view.
 * @returns {Promise<{direct: object, stored: object}>} The outcome of each read.
 */
export async function peek(v) {
	return {
		direct: await attempt(() => v.data.box.inner.n),
		stored: await attempt(() => v.x.inner.n)
	};
}

/**
 * In a run of its own, or of one opened inside another, store the data node under a key, give the node's path another
 * value, and write `top` below the stored node through the key.
 * @param {boolean} [nested] - Whether the run is opened inside another.
 * @returns {Promise<{swap: object, written: object}>} The outcome of the replacement and of the write.
 */
export async function replaced(nested = false) {
	const steps = async (v) => {
		v.x = v.data.box;
		const swap = await attempt(() => {
			v.data.box = { inner: { n: 1 } };
			return true;
		});
		const written = await attempt(() => {
			v.x.top = 3;
			return v.x.top;
		});
		return { swap, written };
	};
	if (nested) return self.slothlet.context.run.self({}, () => self.slothlet.context.run.self({}, steps));
	return self.slothlet.context.run.self({}, steps);
}
