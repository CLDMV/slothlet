/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_listing_stack_reads/big/big.mjs
 *	@Date: 2026-12-08T00:00:00-08:00 (1796716800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T00:00:00-08:00 (1796716800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A plain data leaf holding a flat object of scalar members, for a test that counts the
 * stacks a listing of it reads.
 *
 * @module api_test_listing_stack_reads.big
 */

/** The members the listing walks: few enough to keep the test quick, more than one gate's worth. */
export const flat = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`key${i}`, i]));
