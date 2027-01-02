import { EventEmitter } from "node:events";
export const bus = new EventEmitter();
globalThis.__d2074bus = bus;
globalThis.__d2074heard = {};
