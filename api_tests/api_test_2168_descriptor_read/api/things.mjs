/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2168_descriptor_read/api/things.mjs
 *	@Date: 2026-12-22T08:58:31-08:00 (1797958711)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:11-08:00 (1798824851)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The folder-loaded members the comparisons read: a function member and a data member, each referring
 * back to its own node.
 * @module api_test_2168_descriptor_read.api.things
 */
export const x = { conn: { open: () => "done" } };
x.conn.self = x.conn;

export const d = { conn: { open: 1 } };
d.conn.self = d.conn;

/**
 * A leaf of the file, for the host to reach the file by.
 * @returns {string} A fixed answer.
 */
export const ping = () => "pong";
