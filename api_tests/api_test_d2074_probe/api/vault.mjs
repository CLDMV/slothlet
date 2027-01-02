import { self } from "@cldmv/slothlet/runtime";
export const get = () => "SECRET";
export const who = () => self.slothlet.metadata.caller()?.path ?? null;
