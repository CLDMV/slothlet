/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_then_data/user.mjs
 *	@Date: 2026-10-11T12:53:56-07:00 (1791748436)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:41:07-08:00 (1798825267)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture (#580 review): a JSON Schema conditional, whose `then` holds data.
 * @module api_test_then_data.user
 */

export const schema = { if: { properties: { kind: { const: "a" } } }, then: { required: ["b"] }, else: { required: ["c"] } };
