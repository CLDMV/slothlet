/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2059_tostringtag/reader.mjs
 *	@Date: 2026-12-22T03:37:36-08:00 (1797939456)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T05:56:01-08:00 (1797947761)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

export function readTags() {
	return {
		boxTag: self.box[Symbol.toStringTag],
		boxToString: Object.prototype.toString.call(self.box),
		boxString: String(self.box),
		namedTag: self.named[Symbol.toStringTag],
		namedToString: Object.prototype.toString.call(self.named),
		namedString: String(self.named),
		instTag: self.inst[Symbol.toStringTag],
		instToString: Object.prototype.toString.call(self.inst),
		instString: String(self.inst),
		thingTag: self.thing.thing[Symbol.toStringTag],
		thingToString: Object.prototype.toString.call(self.thing.thing),
		thingString: String(self.thing.thing)
	};
}

export function readProxyTag() {
	const log = self.px.log;
	const start = log.length;
	const tag = self.px[Symbol.toStringTag];
	return { tag, traps: log.slice(start) };
}

// The tag read and a member read of the same node, each answered as its refusal answers, for the deny rows.
export function readDeniedPair(name = "box") {
	const outcome = (read) => {
		try {
			return read();
		} catch (error) {
			return `refused:${error?.code ?? ""}`;
		}
	};
	const node = name === "thing" ? self.thing.thing : self[name];
	return {
		tag: outcome(() => node[Symbol.toStringTag]),
		member: outcome(() => (name === "inst" ? node.c : node.a))
	};
}
