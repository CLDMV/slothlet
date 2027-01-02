/** An array one of whose elements leads back to it. */
export const loop = ["L0", "L1", { a: 1 }];
loop[2].up = loop;
