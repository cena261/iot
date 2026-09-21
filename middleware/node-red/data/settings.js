// Node-RED settings for the Smart Checkout middleware (userDir = /data).
// Secrets come only from the container environment (see docker-compose.yml).

const adminUser = process.env.NODE_RED_ADMIN_USER;
const adminHash = process.env.NODE_RED_ADMIN_HASH;
if (!adminUser || !adminHash) {
  // Refuse to start an editor without a login.
  throw new Error('NODE_RED_ADMIN_USER and NODE_RED_ADMIN_HASH must be set');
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
  contextStorage: {
    // Flush carts and the order counter every second (default 30 s) so a crash
    // right after a checkout cannot reissue the same order id.
    default: { module: 'localfilesystem', config: { flushInterval: 1 } },
    memory: { module: 'memory' },
  },
  functionGlobalContext: {
    checkoutCore: require('./lib/checkout-core.cjs'),
  },
  functionExternalModules: false,
  editorTheme: {
    projects: { enabled: false },
  },
  logging: {
    console: { level: 'info', metrics: false, audit: false },
  },
};
