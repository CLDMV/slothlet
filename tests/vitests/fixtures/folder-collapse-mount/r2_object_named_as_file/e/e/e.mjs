/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/fixtures/folder-collapse-mount/r2_object_named_as_file/e/e/e.mjs
 *	@Date: 2026-11-13T16:59:41-08:00 (1794617981)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:42:55-08:00 (1798825375)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `e/e/e.mjs` of fixture `r2_object_named_as_file`: a same-named folder mounted at its own name (Rule 13 with F09). Each function returns `"<file>:<export>"` so a test can tell which file and export a node is.
 * @module folder-collapse-mount.r2_object_named_as_file
 */

/**
 * The file's only export, named after it.
 * @type {{a: function(): string, b: function(): string}}
 */
export const e = {
	a() {
		return "e/e/e.mjs:e.a";
	},
	b() {
		return "e/e/e.mjs:e.b";
	}
};
