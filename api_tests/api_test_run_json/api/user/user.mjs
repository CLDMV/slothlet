/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_json/api/user/user.mjs
 *	@Date: 2026-12-12T23:29:21-08:00 (1797146961)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T05:06:45-08:00 (1797772005)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Make the write `kind` names through `self` and return the `JSON.stringify` of the node it names, as #1367 asks.
 * The node is awaited first, so a lazy build has loaded the module the write touches (a self read of an unloaded
 * lazy module answers its stand-in, not its members).
 * @param {string} kind - The write to make: `add`, `change`, `remove`, `deep`, `push`, `element`, `list`, `deepOnly`.
 * @returns {Promise<string>} The serialization.
 */
export const write = async (kind) => {
	const data = (await self.data).obj;
	if (kind === "add") data.z = 1;
	else if (kind === "change") data.x = 9;
	else if (kind === "remove") delete data.x;
	else if (kind === "deep") data.deep.b = 2;
	else if (kind === "push") data.list.push(3);
	else if (kind === "element") data.list[0] = 9;
	if (kind === "list") return JSON.stringify(data.list);
	if (kind === "deepOnly") {
		data.deep.b = 2;
		return JSON.stringify(data.deep);
	}
	return JSON.stringify(data);
};

/**
 * Serialize the node whose own `toJSON` decides the answer, inside whatever context calls it: the module's own
 * serializer is the module's code and is handed out as it is, a run's view included (#1367).
 * @returns {Promise<string>} What the module's own `toJSON` gives.
 */
export const mark = async () => JSON.stringify((await self.data).marked);
