import { self } from "@cldmv/slothlet/runtime";
import { makeObj } from "../../lib/model.mjs";
export const obj = makeObj();
export const x = 7;
const priv = { n: 1, in: { m: 1 } };
let keptValue = null;
export const state = { v: null };
export function giveRaw() { return obj; }
export function giveSelf() { return self.data.obj; }
export function getPriv() { return priv; }
export function touchPriv() { return self.two.look(priv); }
export function echo(v) { return v; }
export function box(v) { return { x: v }; }
export function keep(v) { keptValue = v; }
export function keepIn(v) { keptValue = v.i; }
export function kept() { return keptValue; }
export function ping() { return "pong"; }
export function moduleState() { return JSON.stringify({ v: state.v, priv, kept: keptValue && typeof keptValue === "object" ? { ...keptValue } : keptValue }); }
export const plain = { x: 1, deep: { x: 1, er: { x: 1 } } };
