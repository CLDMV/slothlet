/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_cyclic_export/data.mjs
 *	@Date: 2026-12-29T20:26:01-08:00 (1798604761)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T20:27:48-08:00 (1798604868)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module exporting an object that holds itself, for serialization cycle tests (#1519).
 */

const c = { v: 1 };
c.self = c;

// Two objects that hold each other, exporting neither directly at the top.
const a = { v: "a" };
const b = { v: "b" };
a.other = b;
b.other = a;

// A plain object that a caller can point back at its node.
const box = { v: 1 };

export { a, b, box, c };
