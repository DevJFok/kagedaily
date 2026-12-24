// JSON round trip for Firestore documents that keeps timestamps as timestamps.
function encode(value) {
  if (Array.isArray(value)) return value.map(encode);
  if (value === null || typeof value !== 'object') return value;
  if (typeof value.toDate === 'function' && Number.isInteger(value.seconds)) {
    return { __timestamp__: [value.seconds, value.nanoseconds] };
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    throw new Error('unsupported Firestore value type: ' + (value.constructor && value.constructor.name));
  }
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encode(v)]));
}

function decode(value, Timestamp) {
  if (Array.isArray(value)) return value.map((v) => decode(v, Timestamp));
  if (value === null || typeof value !== 'object') return value;
  if (value.__timestamp__) return new Timestamp(value.__timestamp__[0], value.__timestamp__[1]);
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, decode(v, Timestamp)]));
}

module.exports = { encode, decode };
