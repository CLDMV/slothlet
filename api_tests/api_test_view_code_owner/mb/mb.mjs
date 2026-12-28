/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_view_code_owner/mb/mb.mjs
 *	@Date: 2026-12-28T03:19:03-08:00 (1798456743)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T05:32:51-08:00 (1798464771)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The reader: serializes and calls what the owner holds.
 */

import { self } from "@cldmv/slothlet/runtime";
export const json = (name) => JSON.stringify(self.ow[name]);
export const give = () => self.ow.keep({ toJSON: () => self.vault.forReader });
export const giveDeep = () => self.ow.keep({ d: { toJSON: () => self.vault.forReader } });
export const write = () => self.ow.write();
export const handed = (list) => JSON.stringify(list);
export const namespace = () => JSON.stringify(self.ow);
export const top = () => JSON.stringify(self.top);
export const run = (op) => {
	if (op === "read-got") return self.ow.got.arr[0].s;
	if (op === "read-gm") return self.ow.gm.m.s;
	if (op === "read-prox") return self.ow.prox.arr[0].s;
	if (op === "read-proxM") return self.ow.proxM.m.s;
	if (op === "call-meth") return self.ow.meth.arr[0].read();
	if (op === "call-methM") return self.ow.methM.m.read();
	if (op === "call-toJSON") return self.ow.eltIn.arr[0].toJSON();
	if (op === "call-mapGet") return self.ow.held.toJSON().map.get("a");
	if (op === "call-setHas") return self.ow.held.toJSON().set.has(1);
	if (op === "keys-trap") return Object.keys(self.ow.held.toJSON().keys).join();
	if (op === "has-trap") return "s" in self.ow.held.toJSON().has;
	if (op === "desc-trap") return Object.getOwnPropertyDescriptor(self.ow.held.toJSON().desc, "s")?.value;
};
