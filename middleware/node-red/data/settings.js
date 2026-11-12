// Node-RED settings for the Smart Checkout middleware (userDir = /data).
// Secrets come only from the container environment (see docker-compose.yml).

const bcrypt = require('bcryptjs');

const adminUser = process.env.NODE_RED_ADMIN_USER;
const adminHash = process.env.NODE_RED_ADMIN_HASH;
const dashboardUser = process.env.DASHBOARD_USER;
const dashboardHash = process.env.DASHBOARD_HASH;
if (!adminUser || !adminHash || !dashboardUser || !dashboardHash) {
  // Refuse to start the editor or the dashboard without a login.
  throw new Error('NODE_RED_ADMIN_USER/HASH and DASHBOARD_USER/HASH must be set');
}

// Dashboard 2.0 attaches socket.io to the raw HTTP server, outside httpNodeAuth,
// so every socket.io namespace connect is checked here against the same login.
// Like Node-RED's own basic auth, the last verified password is cached so
// bcrypt runs once rather than on every connect.
let verifiedDashboardPass = null;
function dashboardLoginValid(header) {
  if (typeof header !== 'string' || !header.startsWith('Basic ')) return false;
  const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
  const separator = decoded.indexOf(':');
  if (separator < 0 || decoded.slice(0, separator) !== dashboardUser) return false;
  const pass = decoded.slice(separator + 1);
  if (verifiedDashboardPass !== null && pass === verifiedDashboardPass) return true;
  if (!bcrypt.compareSync(pass, dashboardHash)) return false;
  verifiedDashboardPass = pass;
  return true;
}

module.exports = {
  uiPort: process.env.PORT || 1880,
  flowFile: 'flows.json',
  flowFilePretty: true,
  // Credentials are env placeholders (${HIVEMQ_NODERED_USER}, ...), so
  // flows_cred.json is stored in plain text and committed without secrets.
  credentialSecret: false,
  adminAuth: {
    type: 'credentials',
    users: [{ username: adminUser, password: adminHash, permissions: '*' }],
  },
  // Page and static assets of /dashboard are served by httpNode.
  httpNodeAuth: { user: dashboardUser, pass: dashboardHash },
  dashboard: {
    // Supplying ioMiddleware replaces Dashboard 2.0's default guard, so its two
    // checks are kept first: no direct websocket handshake and no cross-origin
    // request (a foreign page in the operator's browser must not reach the socket).
    ioMiddleware(socket, next) {
      if (socket.client.conn.request.url.indexOf('transport=websocket') !== -1) {
        socket.client.conn.close();
        return undefined;
      }
      if (socket.handshake.xdomain !== false) return next(new Error('Cross-origin request blocked'));
      if (dashboardLoginValid(socket.handshake.headers.authorization)) return next();
      return next(new Error('Unauthorized'));
    },
  },
  contextStorage: {
    // Flush carts and the order counter every second (default 30 s) so a crash
    // right after a checkout cannot reissue the same order id.
    default: { module: 'localfilesystem', config: { flushInterval: 1 } },
    memory: { module: 'memory' },
  },
  functionGlobalContext: {
    checkoutCore: require('./lib/checkout-core.cjs'),
    // Neon PostgreSQL (Product DB, orders, event log). Without NEON_DATABASE_URL
    // the store is disabled and the flows use products.json and context only.
    neon: require('./lib/neon-store.cjs').createStore({
      url: process.env.NEON_DATABASE_URL,
      outboxPath: '/data/outbox/neon-outbox.jsonl',
    }),
  },
  functionExternalModules: false,
  editorTheme: {
    projects: { enabled: false },
  },
  logging: {
    console: { level: 'info', metrics: false, audit: false },
  },
};
