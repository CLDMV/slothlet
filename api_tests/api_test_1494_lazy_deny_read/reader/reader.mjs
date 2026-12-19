/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1494_lazy_deny_read/reader/reader.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Shinrai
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
 * reads a member the rules do not deny. Beside the reads and the descriptors, the probes read the module's Proxy's
 * four denied routes — the awaited read, the descriptor's value reached into, and the container as JSON.stringify
 * and util.inspect show it — on the Proxy and on the plain folder alike, and the Proxy's trap log around a denied
 * read of it.
 * @module api_tests/api_test_1494_lazy_deny_read/reader/reader
 */
import util from "node:util";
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

/**
 * The secret text the module's proxy holds, which no denied route may show.
 * @type {string}
 */
const SECRET = "PX-SECRET";

/**
 * Whether a text outcome of a probe shows the secret: `true` or `false` when it gave a text, the code it was refused
 * with when it did not.
 * @param {{value?: unknown, error?: string}} outcome - The probe's outcome.
 * @returns {{text?: boolean, error?: string}} Whether the secret shows.
 */
const shownIn = (outcome) => (outcome.value === undefined ? { error: outcome.error } : { text: String(outcome.value).includes(SECRET) });

/**
 * The four routes a denied member can leak through, on one container: the awaited read of it, its descriptor's value
 * reached into, and the container as JSON.stringify and util.inspect show it. Each route reports what it gave, the
 * code it was refused with, or whether the secret shows in its text.
 * @param {string} name - The container's member on `self`.
 * @param {Function} read - The awaited read of the denied member.
 * @param {Function} describe - The descriptor probe for the member (see describeReach).
 * @returns {Promise<{read: {value?: unknown, error?: string}, describe: string, stringify: {text?: boolean, error?: string}, inspect: {text?: boolean, error?: string}}>} The outcomes.
 */
const deniedRoutes = async (name, read, describe) => ({
	read: await attemptAwait(read),
	describe: await probed(() => self[name], describe),
	stringify: shownIn(attempt(() => JSON.stringify(self[name]))),
	inspect: shownIn(attempt(() => util.inspect(self[name])))
});

/**
 * The four routes for the module's own Proxy and the two members the rules deny it, once the folder has loaded.
 * @returns {Promise<{str: object, box: object}>} The outcomes per member.
 */
export const deniedProxyRoutes = async () => ({
	str: await deniedRoutes(
		"pxy",
		async () => self.pxy.str,
		() =>
			describeReach(
				() => self.pxy,
				"str",
				(value) => value
			)
	),
	box: await deniedRoutes(
		"pxy",
		async () => self.pxy.box.s,
		() =>
			describeReach(
				() => self.pxy,
				"box",
				(value) => value.s
			)
	)
});

/**
 * The four routes for the plain-folder twin of the Proxy's members and the two members the rules deny it, once the
 * folder has loaded.
 * @returns {Promise<{str: object, box: object}>} The outcomes per member.
 */
export const deniedFolderRoutes = async () => ({
	str: await deniedRoutes(
		"ns",
		async () => self.ns.str,
		() =>
			describeReach(
				() => self.ns,
				"str",
				(value) => value
			)
	),
	box: await deniedRoutes(
		"ns",
		async () => self.ns.box.s,
		() =>
			describeReach(
				() => self.ns,
				"box",
				(value) => value.s
			)
	)
});

/**
 * The Proxy's trap log around a denied read of it: the log cleared, then the read, then the log as it then reads —
 * an entry per `get` and `getOwnPropertyDescriptor` trap the Proxy ran since the clearing.
 * @returns {Promise<{read: {value?: unknown, error?: string}, log: string[]}>} The read's outcome and the log.
 */
export const pxyDeniedTrapLog = async () => {
	await attemptAwait(async () => self.pxy.log);
	attempt(() => self.pxy.log.splice(0));
	const read = await attemptAwait(async () => self.pxy.str);
	const log = attempt(() => Array.from(self.pxy.log));
	return { read, log: log.value ?? `refused:${log.error}` };
};
