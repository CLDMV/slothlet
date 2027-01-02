/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_cyclic_export/data.mjs
 *	@Date: 2026-12-18T03:45:15+00:00 (1797565515)
 *	@Author: Beehtrix <CLDMV>
 *	@Email: <walkin_danger@hotmail.com>
 *	-----
 *	@Last modified by: Beehtrix <CLDMV> (walkin_danger@hotmail.com)
 *	@Last modified time: 2026-12-18T10:19:55+00:00 (1797589195)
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
