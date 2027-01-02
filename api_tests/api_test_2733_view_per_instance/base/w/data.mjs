/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2733_view_per_instance/base/w/data.mjs
 *	@Date: 2027-01-01T23:29:58-08:00 (1798874998)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T00:36:09-08:00 (1798878969)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The shared values the rows read and write, at the `w` path: each export takes what the test set on `globalThis.__s` for the
 * instance being booted, so two instances hold the same objects (the #2733 shape). The test sets `__s` before each
 * boot, and the module loads at the boot, so every instance's exports are the objects of its round.
 * @module api_test_2733_view_per_instance/base/w/data
 */
export const buf = globalThis.__s.buf;
export const date = globalThis.__s.date;
export const map = globalThis.__s.map;
export const ta = globalThis.__s.ta;
export const inst = globalThis.__s.inst;
export const plain = globalThis.__s.plain;
export const fn = globalThis.__s.fn;
export const cls = globalThis.__s.cls;
export const mine = () => 1;
