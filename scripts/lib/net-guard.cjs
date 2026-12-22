// Preloaded into the test server (node --require). Nothing may leave this machine:
// known enrichment lookups get a canned local answer, anything else non-loopback is refused and recorded.
const fs = require('node:fs');
const net = require('node:net');
const dns = require('node:dns');

const REPORT = process.env.TEST_NET_REPORT;
if (!REPORT) throw new Error('net-guard: TEST_NET_REPORT is required');
const record = (entry) => fs.appendFileSync(REPORT, `${JSON.stringify(entry)}\n`);
const isLoopback = (host) => {
  const h = String(host || 'localhost').replace(/^\[|\]$/g, '').toLowerCase();
  return h === 'localhost' || h === '::1' || (net.isIPv4(h) && h.startsWith('127.'));
};
const refuse = (via, host) => {
  record({ type: 'blocked', via, host: String(host) });
  return new Error(`net-guard: refused ${via} to ${host}`);
};

const STUBS = {
  'api.gbif.org': () => Response.json({}),
  'ip-api.com': () => Response.json({ status: 'fail' }),
  // Google's public signing keys: the test's own key pair stands in for them.
  'www.googleapis.com': () => new Response(fs.readFileSync(process.env.TEST_GOOGLE_CERTS_FILE, 'utf8'), { headers: { 'cache-control': 'public, max-age=3600' } })
};
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const { hostname } = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (isLoopback(hostname)) return realFetch(input, init);
  if (Object.hasOwn(STUBS, hostname)) { record({ type: 'stubbed', host: hostname }); return STUBS[hostname](); }
  throw refuse('fetch', hostname);
};

const realConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function connect(...args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const opts = first && typeof first === 'object' ? first : { port: first, host: typeof args[1] === 'string' ? args[1] : undefined };
  if (!opts.path && !isLoopback(opts.host)) throw refuse('socket', opts.host);
  return realConnect.apply(this, args);
};
const realLookup = dns.lookup;
dns.lookup = function lookup(host, ...rest) {
  if (!isLoopback(host)) throw refuse('dns', host);
  return realLookup.call(this, host, ...rest);
};

// After server.js has loaded: the names (never the values) of every variable it ended up with.
setImmediate(() => record({ type: 'env', keys: Object.keys(process.env) }));
