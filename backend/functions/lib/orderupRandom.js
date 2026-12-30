// Repeatable random numbers, for games the server rebuilds on every request.
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const seedOf = (text) => [...String(text)].reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) | 0, 7);

module.exports = { seeded, seedOf };
