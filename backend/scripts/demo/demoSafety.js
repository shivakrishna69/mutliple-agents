/**
 * The guard rails shared by the demo seed and reset (scripts/seed-demo.js, scripts/reset-demo.js).
 *
 *   assertDemoRunAllowed   refuses NODE_ENV=production unless --allow-demo-seed is passed
 *   assertDedicatedDatabase  refuses a database that holds real employees (anyone whose account is
 *                          not on the demo domain) unless --allow-shared-db is passed: the company is
 *                          single-tenant, so seeding renames it and adds company-wide holidays
 *   registry               the demo_seed_registry collection: every record the seed creates, by
 *                          collection and id, and what it changed in shared settings (company name,
 *                          employee ID counter), so the reset removes exactly that and restores the rest
 *
 * Every demo account is on DEMO_EMAIL_DOMAIN, an IANA-reserved name (RFC 2606) that can never
 * receive mail, so nothing a demo does can reach a real inbox.
 */

export const DEMO_EMAIL_DOMAIN = 'demo-acme.example';
export const DEMO_PASSWORD = 'AcmeDemo@2026';
export const REGISTRY_COLLECTION = 'demo_seed_registry';
export const DEMO_EMAIL_PATTERN = /@demo-acme\.example$/i;

export const DEMO_FLAGS = Object.freeze({
  ALLOW_DEMO_SEED: '--allow-demo-seed',
  ALLOW_SHARED_DB: '--allow-shared-db',
  NO_WAIT: '--no-wait',
});

export class DemoRefusal extends Error {
  constructor(message) {
    super(message);
    this.name = 'DemoRefusal';
  }
}

/** The flags given on the command line; anything else is refused, so a typo never runs a seed. */
export function parseDemoFlags(argumentList, allowedFlags) {
  const flags = new Set();
  for (const argument of argumentList) {
    if (!allowedFlags.includes(argument)) {
      throw new DemoRefusal(`Unknown option ${argument}. Allowed: ${allowedFlags.join(' ')}`);
    }
    flags.add(argument);
  }
  return flags;
}

/** NODE_ENV=production refuses unless --allow-demo-seed was given on purpose. */
export function assertDemoRunAllowed({ nodeEnv, flags }) {
  if (nodeEnv === 'production' && !flags.has(DEMO_FLAGS.ALLOW_DEMO_SEED)) {
    throw new DemoRefusal(
      `NODE_ENV is "production". Demo data is meant for a dedicated demo database; pass ${DEMO_FLAGS.ALLOW_DEMO_SEED} only if this really is one.`,
    );
  }
}

/** The database must not hold real employees, or the demo would rename their company. */
export async function assertDedicatedDatabase(connection, { flags }) {
  if (flags.has(DEMO_FLAGS.ALLOW_SHARED_DB)) return;
  const realAccountIds = await connection.collection('users').distinct('_id', { email: { $not: DEMO_EMAIL_PATTERN } });
  const realEmployees = await connection
    .collection('employeeprofiles')
    .countDocuments({ userId: { $in: realAccountIds } });
  if (realEmployees > 0) {
    throw new DemoRefusal(
      `Database "${connection.name}" already has ${realEmployees} real employee(s). Point MONGO_URI at a dedicated demo database (for example .../nsk_demo), or pass ${DEMO_FLAGS.ALLOW_SHARED_DB} if you accept that the demo renames the company and adds holidays for everyone.`,
    );
  }
}

/** The registry of what the seed created: { kind: 'record', collection, refId } and one { kind: 'snapshot' }. */
export function demoRegistry(connection) {
  const registry = connection.collection(REGISTRY_COLLECTION);
  return {
    async hasDemoData() {
      return (await registry.countDocuments({}, { limit: 1 })) > 0;
    },
    async remember(collectionName, refId) {
      await registry.insertOne({ kind: 'record', collection: collectionName, refId, createdAt: new Date() });
    },
    async saveSnapshot(snapshot) {
      await registry.updateOne({ kind: 'snapshot' }, { $set: { ...snapshot, kind: 'snapshot' } }, { upsert: true });
    },
    async snapshot() {
      return registry.findOne({ kind: 'snapshot' });
    },
    async idsOf(collectionName) {
      const records = await registry.find({ kind: 'record', collection: collectionName }).toArray();
      return records.map((record) => record.refId);
    },
    async clear() {
      await registry.deleteMany({});
    },
  };
}
