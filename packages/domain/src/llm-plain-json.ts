const MAX_DEPTH = 64;

const isPlainObject = (value: object): boolean => {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

const check = (value: unknown, ancestors: readonly object[]): boolean => {
  if (value === null || typeof value === "boolean" || typeof value === "string") {
    return true;
  }
  if (typeof value === "number") {
    return Number.isFinite(value);
  }
  if (typeof value !== "object" || ancestors.length >= MAX_DEPTH || ancestors.includes(value)) {
    return false;
  }
  const path = [...ancestors, value];
  if (Array.isArray(value)) {
    return Array.from(value, (item: unknown) => item).every((item) => check(item, path));
  }
  return isPlainObject(value) && Object.values(value).every((item) => check(item, path));
};

/**
 * True if the value contains only JSON: plain objects, arrays, strings, finite numbers,
 * booleans, `null`. Refuses `undefined`, `Map`, `Set`, `Date`, class instances, `NaN`, `Infinity`,
 * cycles and excessive depth (TK-54a).
 */
export const isPlainJson = (value: unknown): boolean => check(value, []);
