// The shared company list, so games can point at each other.
const { companies } = require('../data/companies.json');
const products = require('../data/madehere-products.json').products;

const names = new Map(products.map((p) => [p.id, p.name]));
const makes = (ticker) => {
  const c = companies.find((x) => x.ticker === ticker);
  return c ? c.products.map((id) => names.get(id)).filter(Boolean) : [];
};

module.exports = { companies, makes };
