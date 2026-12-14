/**
 * npm run seed:demo — fills a dedicated demo database with Acme Digital & Tech Pvt Ltd: 28 employees,
 * leave, attendance, payroll, task boards, support conversations and the HR handbook for Ask NSK.
 *
 *   MONGO_URI=mongodb://127.0.0.1:27017/nsk_demo npm run seed:demo
 *
 * Options:
 *   --allow-demo-seed   run even though NODE_ENV is production (a dedicated demo deployment)
 *   --allow-shared-db   run on a database that already has real employees (renames their company)
 *   --no-wait           do not wait for the running backend to index the HR handbook
 *
 * See backend/README.md, "Demo data". Nothing here sends email.
 */

// The app's routine info lines (cache invalidations, one per saved profile) would bury the summary;
// the logger reads LOG_LEVEL when first imported, so it is set (over .env) before the app modules load.
process.env.LOG_LEVEL = 'warn';

const { DEMO_FLAGS, DEMO_PASSWORD, assertDedicatedDatabase } = await import('./demo/demoSafety.js');
const { runDemoCli } = await import('./demo/runDemoCli.js');
const { seedDemo } = await import('./demo/seedDemo.js');

await runDemoCli({
  allowedFlags: [DEMO_FLAGS.ALLOW_DEMO_SEED, DEMO_FLAGS.ALLOW_SHARED_DB, DEMO_FLAGS.NO_WAIT],
  beforeRun: (connection, flags) => assertDedicatedDatabase(connection, { flags }),
  run: async ({ config, flags }) => {
    const { accounts, ...summary } = await seedDemo({ config, waitForIndex: !flags.has(DEMO_FLAGS.NO_WAIT) });
    console.log('\nDemo data seeded:');
    console.log(JSON.stringify(summary, null, 2));
    console.log(`\nDemo logins (password for every account: ${DEMO_PASSWORD})`);
    console.table(accounts.map(({ email, role, name, designation }) => ({ email, role, name, designation })));
  },
});
