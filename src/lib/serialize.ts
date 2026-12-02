/** Type of a value after JSON round-trip (Dates become strings). Used for server → client props. */
export type Serialized<T> = T extends Date
  ? string
  : T extends (infer U)[]
    ? Serialized<U>[]
    : T extends object
      ? { [K in keyof T]: Serialized<T[K]> }
      : T;

export const serialize = <T,>(v: T): Serialized<T> => JSON.parse(JSON.stringify(v));
