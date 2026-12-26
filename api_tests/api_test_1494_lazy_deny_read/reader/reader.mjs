/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1494_lazy_deny_read/reader/reader.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T02:26:05-08:00 (1797589565)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module that reads the denied members and asks for their descriptors through `self`. Every read
 * awaits the whole chain with no load before it, so each one is the first touch of its folder; every descriptor is
 * asked once the folder has loaded. Each probe reports what it gave or the code it was refused with, and no probe
 * reads a member the rules do not deny.
 * @module api_tests/api_test_1494_lazy_deny_read/reader/reader
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Run a read, reporting what it gave or the code it was refused with.
 * @param {Function} read - The read.
 * @returns {{value?: unknown, error?: string}} The outcome.
 */
const attempt = (read) => {
	try {
		return { value: read() };
	} catch (error) {
		return { error: error?.code ?? String(error?.name ?? error) };
	}
};

/**
 * Await a read, reporting what it gave or the code it was refused with.
 * @param {Function} read - The read.
 * @returns {Promise<{value?: unknown, error?: string}>} The outcome.
 */
const attemptAwait = async (read) => {
	try {
		return { value: await read() };
	} catch (error) {
		return { error: error?.code ?? String(error?.name ?? error) };
	}
};

/**
 * Load the container, then run the read, reporting a refused load as its own outcome.
 * @param {Function} load - The load (an await of the container through `self`).
 * @param {Function} read - The read.
 * @returns {Promise<{value?: unknown, error?: string, load?: string}>} The outcome.
 */
const probed = async (load, read) => {
	try {
		await load();
	} catch (error) {
		return { load: error?.code ?? String(error?.name ?? error) };
	}
	return attempt(read);
};

/**
 * What a descriptor's value answers when the reader reaches into it: `open` when the value inside came back, the
 * refusal's code when it did not.
 * @param {*} value - The descriptor's value.
 * @param {Function} reach - The read into the value.
 * @returns {string} The reach's outcome.
 */
const reachState = (value, reach) => {
	const outcome = attempt(() => reach(value));
	return outcome.value !== undefined ? "open" : `gated:${outcome.error}`;
};

/**
 * The descriptor of `name` on the container `folderOf()` hands back, with its value reached into: `undescribed`,
 * `withheld`, `open`, or the code the reach was refused with.
 * @param {Function} folderOf - The read of the container through `self`.
 * @param {string} name - The member's name.
 * @param {Function} reach - The read into the descriptor's value.
 * @returns {string} The descriptor's state.
 */
const describeReach = (folderOf, name, reach) => {
	const outcome = attempt(() => {
		const descriptor = Object.getOwnPropertyDescriptor(folderOf(), name);
		if (descriptor === undefined) return "undescribed";
		if (descriptor.value === undefined) return "withheld";
		return reachState(descriptor.value, reach);
	});
	return outcome.value ?? `refused:${outcome.error}`;
};

/**
 * Every denied member, read with an await of the whole chain and no load before it, each probe in order.
 * @returns {Promise<Record<string, {value?: unknown, error?: string}>>} The outcomes.
 */
export const readAll = async () => ({
	awaitNsStr: await attemptAwait(async () => self.ns.str),
	awaitSibStr: await attemptAwait(async () => self.sib.str),
	awaitFrzStr: await attemptAwait(async () => self.frz.str),
	awaitPxyStr: await attemptAwait(async () => self.pxy.str),
	awaitMtSubStr: await attemptAwait(async () => self.mt.sub.str),
	awaitNsBox: await attemptAwait(async () => self.ns.box.s),
	awaitShapeBox: await attemptAwait(async () => self.shapes.box.s),
	awaitShapeAlone: await attemptAwait(async () => self.shapes.alone.other.s)
});

/**
 * Every denied member's descriptor, asked once its folder has loaded, with the value reached into.
 * @returns {Promise<Record<string, {value?: string, load?: string}>>} The descriptor states.
 */
export const describeAll = async () => ({
	nsBox: await probed(
		() => self.ns,
		() =>
			describeReach(
				() => self.ns,
				"box",
				(value) => value.s
			)
	),
	nsStr: await probed(
		() => self.ns,
		() =>
			describeReach(
				() => self.ns,
				"str",
				(value) => value.s
			)
	),
	sibBox: await probed(
		() => self.sib,
		() =>
			describeReach(
				() => self.sib,
				"box",
				(value) => value.s
			)
	),
	frzBox: await probed(
		() => self.frz,
		() =>
			describeReach(
				() => self.frz,
				"box",
				(value) => value.s
			)
	),
	mtSubBox: await probed(
		() => self.mt.sub,
		() =>
			describeReach(
				() => self.mt.sub,
				"box",
				(value) => value.s
			)
	),
	shapeBox: await probed(
		() => self.shapes,
		() =>
			describeReach(
				() => self.shapes,
				"box",
				(value) => value.s
			)
	),
	shapeAlone: await probed(
		() => self.shapes,
		() =>
			describeReach(
				() => self.shapes,
				"alone",
				(value) => value.other.s
			)
	),
	shapeMapped: await probed(
		() => self.shapes,
		() =>
			describeReach(
				() => self.shapes,
				"mapped",
				(value) => value.get("inst").other.s
			)
	),
	shapeOwned: await probed(
		() => self.shapes,
		() =>
			describeReach(
				() => self.shapes,
				"owned",
				(value) => value.s
			)
	)
});
