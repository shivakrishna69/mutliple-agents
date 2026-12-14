/**
 * The shared command-line runner of `npm run seed:demo` and `npm run reset:demo`: checks the
 * safety rules, connects to MONGO_URI the way the server does, runs the job and always disconnects.
 *
 * Exit codes: 0 done, 1 failed, 2 refused by a safety rule (nothing was changed).
 */

import mongoose from 'mongoose';

import { loadConfig } from '../../config/environment.js';
import { closeCacheStore, initCacheStore } from '../../services/cacheStore.js';
import { DemoRefusal, assertDemoRunAllowed, parseDemoFlags } from './demoSafety.js';

const EXIT_FAILED = 1;
const EXIT_REFUSED = 2;

/**
 * @param {{
 *   allowedFlags: string[],
 *   beforeRun?: (connection: mongoose.Connection, flags: Set<string>) => Promise<void>,
 *   run: (context: { config: object|null, flags: Set<string> }) => Promise<void>,
 * }} job
 */
export async function runDemoCli({ allowedFlags, beforeRun, run }) {
  let connected = false;
  let cacheStarted = false;
  try {
    const flags = parseDemoFlags(process.argv.slice(2), allowedFlags);
    assertDemoRunAllowed({ nodeEnv: process.env.NODE_ENV, flags });
    const mongoUri = process.env.MONGO_URI;
    if (!mongoUri) throw new DemoRefusal('MONGO_URI is not set. Example: mongodb://127.0.0.1:27017/nsk_demo');

    // The full configuration enables the optional parts (knowledge index, payslip storage, cache).
    // Without it the core data is still seeded or removed; those parts are skipped with a message.
    let config = null;
    try {
      config = loadConfig();
    } catch (configError) {
      console.warn(`Backend configuration incomplete (${configError.message}); optional parts are skipped.`);
    }

    mongoose.set('strictQuery', true);
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10_000 });
    connected = true;
    console.log(`Connected to database "${mongoose.connection.name}" on ${mongoose.connection.host}.`);
    // The unique indexes enforce the same rules as in the running app.
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));

    if (beforeRun) await beforeRun(mongoose.connection, flags);
    if (config?.redisUrl) {
      await initCacheStore(config);
      cacheStarted = true;
    }
    await run({ config, flags });
  } catch (error) {
    if (error instanceof DemoRefusal) {
      console.error(`Refused: ${error.message}`);
      process.exitCode = EXIT_REFUSED;
    } else {
      console.error(error);
      process.exitCode = EXIT_FAILED;
    }
  } finally {
    if (cacheStarted) await closeCacheStore().catch(() => {});
    if (connected) await mongoose.disconnect().catch(() => {});
  }
}
