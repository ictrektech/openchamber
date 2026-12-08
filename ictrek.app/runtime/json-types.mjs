export const isString = value => Object(value) !== value && String(value) === value;

export const isNumber = value => Object(value) !== value &&
  (Number.isNaN(value) || Number.isFinite(value) || value === Infinity || value === -Infinity);

export const isBoolean = value => value === true || value === false;

export const isObject = value => value === null ||
  (Object(value) === value && !Function.prototype.isPrototypeOf(value));
