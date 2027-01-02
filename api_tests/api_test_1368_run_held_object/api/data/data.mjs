/**
 * @fileoverview Keeps an object handed in, and holds one of its own.
 * @module api_test_1368_run_held_object.data
 */

import { self } from "@cldmv/slothlet/runtime";

let kept;
const own = { n: 1 };
const state = { own };

export const keep = (v) => void (kept = v);
export const keepInner = ({ req }) => void (kept = req);
export const getKept = () => kept;
export const getOwn = () => own;
export const getOwnLater = async () => own;
export const getState = () => state;
export const readOwn = () => own.n;
export const handOwn = () => self.math.take(own);
