// The stock guessing game (Call the Close). Five rounds a day, the same for everyone: the player sees one
// old closing price and guesses the latest one. The server keeps the answer and the price path until the guess
// is locked in. Staging only for now. No Firebase imports, so the rules can be tested on their own.
const { projectId, STAGING_PROJECT, PROD_PROJECT } = require('./instanceLimits');
const { SAMPLE, seeded, sampleSeries } = require('./stockData');
const { makes } = require('./companies');

// Round by round: points available, the error that scores nothing, the window in trading days,
// and the chart's starting price range as multiples of the old price.
const ROUNDS = [
  { max: 100, zeroAt: 0.10, days: [5, 7], range: [0.8, 1.2] },
  { max: 150, zeroAt: 0.15, days: [20, 23], range: [0.65, 1.35] },
  { max: 200, zeroAt: 0.25, days: [63, 126], range: [0.4, 1.7] },
  { max: 250, zeroAt: 0.40, days: [245, 255], range: [0.25, 2.25] },
  { max: 300, zeroAt: 0.60, days: [504, 1260], range: [0, 3] },
];
const EXACT = 0.005; // within half a percent scores full points

const list = (text) => text.split(',').map((pair) => { const [ticker, name] = pair.split(':'); return { ticker, name }; });
// One pool per round: well known, well known, mid-sized, lesser known, obscure or volatile.
const POOLS = [
  list('AAPL:Apple,MSFT:Microsoft,AMZN:Amazon,GOOGL:Alphabet,TSLA:Tesla,META:Meta,NVDA:Nvidia,DIS:Disney,NKE:Nike,KO:Coca-Cola,MCD:McDonald’s,SBUX:Starbucks,WMT:Walmart,NFLX:Netflix'),
  list('COST:Costco,V:Visa,JPM:JPMorgan Chase,HD:Home Depot,PEP:PepsiCo,BA:Boeing,ADBE:Adobe,CRM:Salesforce,PYPL:PayPal,AMD:AMD,INTC:Intel,TGT:Target,F:Ford,XOM:ExxonMobil'),
  list('LULU:Lululemon,CMG:Chipotle,ROKU:Roku,ETSY:Etsy,DECK:Deckers,DPZ:Domino’s,PINS:Pinterest,EBAY:eBay,DAL:Delta Air Lines,MAR:Marriott,YUM:Yum! Brands,EA:Electronic Arts,HSY:Hershey'),
  list('POOL:Pool Corp,WSM:Williams-Sonoma,TPR:Tapestry,FIVE:Five Below,TXRH:Texas Roadhouse,CHDN:Churchill Downs,BOOT:Boot Barn,CROX:Crocs,SAIA:Saia,WING:Wingstop,CELH:Celsius,ELF:e.l.f. Beauty'),
  list('GME:GameStop,AMC:AMC Entertainment,PLTR:Palantir,COIN:Coinbase,RIVN:Rivian,CVNA:Carvana,SOFI:SoFi,HOOD:Robinhood,AFRM:Affirm,UPST:Upstart,MARA:MARA Holdings,SNAP:Snap,ENPH:Enphase,PTON:Peloton'),
];

function stockEnabled(env = process.env) {
  return [STAGING_PROJECT, PROD_PROJECT].includes(projectId(env));
}

// Pools are walked in turn, so a company doesn't come back until the rest of its pool has had a day.
function pickFor(date, tier) {
  const pool = POOLS[tier];
  const day = Math.floor(Date.parse(date + 'T00:00:00Z') / 86400000);
  return pool[(day + tier * 3) % pool.length];
}

function buildDay(date, series = sampleSeries, source = SAMPLE) {
  return {
    date,
    source,
    rounds: ROUNDS.map((round, tier) => {
      const stock = pickFor(date, tier);
      const [lo, hi] = round.days;
      const days = lo + Math.floor(seeded(`${date}|${tier}`)() * (hi - lo + 1));
      const points = series({ ticker: stock.ticker, days, date, tier });
      return { ticker: stock.ticker, name: stock.name, dates: points.map((p) => p.d), closes: points.map((p) => p.c) };
    }),
  };
}

function scoreGuess(tier, guess, actual) {
  const { max, zeroAt } = ROUNDS[tier];
  const error = Math.abs(guess - actual) / actual;
  if (error <= EXACT) return max;
  return Math.max(0, Math.round(max * (1 - (error - EXACT) / (zeroAt - EXACT))));
}

const freshRun = () => ({ guesses: [], recorded: false });
const dayOver = (run) => run.guesses.length >= ROUNDS.length;
const scoreOf = (day, run) => run.guesses.map((g, i) => scoreGuess(i, g, day.rounds[i].closes[day.rounds[i].closes.length - 1]));
const totalScore = (day, run) => scoreOf(day, run).reduce((a, b) => a + b, 0);

function judge(run, round, guess, start) {
  if (dayOver(run)) return { status: 200, run, saved: false };
  if (round !== run.guesses.length) return { status: 409, run, saved: false };
  if (!Number.isFinite(guess) || guess <= 0 || guess > start * 1000) return { status: 400, run, saved: false };
  return { status: 200, run: { ...run, guesses: run.guesses.concat(Math.round(guess * 100) / 100) }, saved: true };
}

// What the browser may see. A company is named only once its round is reached; its answer only after the guess.
function view(day, run) {
  const played = run.guesses.length;
  const scores = scoreOf(day, run);
  return {
    ok: true,
    date: day.date,
    sample: day.source === SAMPLE,
    round: Math.min(played, ROUNDS.length - 1),
    day_over: dayOver(run),
    day_score: scores.reduce((a, b) => a + b, 0),
    max_score: ROUNDS.reduce((a, r) => a + r.max, 0),
    rounds: day.rounds.map((r, i) => {
      if (i > played) return { max: ROUNDS[i].max, done: false };
      const last = r.closes.length - 1;
      const out = {
        max: ROUNDS[i].max, done: i < played, ticker: r.ticker, name: r.name, range: ROUNDS[i].range,
        start_date: r.dates[0], start_close: r.closes[0], end_date: r.dates[last], trading_days: last,
      };
      if (!out.done) return out;
      const actual = r.closes[last];
      return {
        ...out, guess: run.guesses[i], actual, score: scores[i],
        change_pct: ((actual - r.closes[0]) / r.closes[0]) * 100,
        error_pct: (Math.abs(run.guesses[i] - actual) / actual) * 100,
        dates: r.dates, closes: r.closes, makes: makes(r.ticker),
      };
    }),
  };
}

module.exports = {
  ROUNDS, POOLS, stockEnabled, pickFor, buildDay, scoreGuess, freshRun, dayOver, scoreOf, totalScore, judge, view,
};
