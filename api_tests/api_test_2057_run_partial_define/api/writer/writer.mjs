/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2057_run_partial_define/api/writer/writer.mjs
 *	@Date: 2026-12-22T22:17:32-08:00 (1798006652)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T02:50:02-08:00 (1798023002)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code that assigns a member of `self` in strict mode, so a refused write shows as the error the
 * language throws or the one the rules give.
 * @module api_tests/api_test_2057_run_partial_define/api/writer/writer
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * The object a place names: the run's root, the node `data.obj`, the object a run stored as `data.made`, or the namespace `deep`.
 * @param {"root"|"node"|"made"|"deep"} place - Where the member stands.
 * @returns {Promise<object>} The holder.
 */
async function holderOf(place) {
	if (place === "root") return self;
	if (place === "made") return (await self.data).made;
	if (place === "deep") return self.deep;
	return (await self.data).obj;
}

/**
 * Assign a member at the run's root, at the node `data.obj`, at the object a run stored as `data.made`, or at the namespace `deep`, and report how it went.
 * @param {"root"|"node"|"made"|"deep"} place - Where the member stands.
 * @param {string} name - The member.
 * @param {*} value - What to assign.
 * @returns {Promise<string>} `wrote`, `TypeError`, or the code of the error the write gave.
 */
export async function assign(place, name, value) {
	try {
		(await holderOf(place))[name] = value;
		return "wrote";
	} catch (error) {
		return error instanceof TypeError ? "TypeError" : (error?.code ?? error?.name ?? "threw");
	}
}

/**
 * Define a member at the run's root or at the node `data.obj`, and report how it went.
 * @param {"root"|"node"} place - Where the member stands.
 * @param {string} name - The member.
 * @param {PropertyDescriptor} descriptor - What to define.
 * @returns {Promise<string>} `defined`, `TypeError`, or the code of the error the definition gave.
 */
export async function define(place, name, descriptor) {
	try {
		Object.defineProperty(place === "root" ? self : (await self.data).obj, name, descriptor);
		return "defined";
	} catch (error) {
		return error instanceof TypeError ? "TypeError" : (error?.code ?? error?.name ?? "threw");
	}
}
