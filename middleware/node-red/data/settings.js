const bcrypt = require('bcryptjs');

const adminUser = process.env.NODE_RED_ADMIN_USER;
const adminHash = process.env.NODE_RED_ADMIN_HASH;
const dashboardUser = process.env.DASHBOARD_USER;
const dashboardHash = process.env.DASHBOARD_HASH;
if (!adminUser || !adminHash || !dashboardUser || !dashboardHash) {
  throw new Error('NODE_RED_ADMIN_USER/HASH and DASHBOARD_USER/HASH must be set');
}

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
  credentialSecret: false,
  adminAuth: {
    type: 'credentials',
    users: [{ username: adminUser, password: adminHash, permissions: '*' }],
  },
  httpNodeAuth: { user: dashboardUser, pass: dashboardHash },
  dashboard: {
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
    default: { module: 'localfilesystem', config: { flushInterval: 1 } },
    memory: { module: 'memory' },
  },
  functionGlobalContext: {
    checkoutCore: require('./lib/checkout-core.cjs'),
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
