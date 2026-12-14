/**
 * npm run reset:demo — removes everything the demo seed created (and anything demo accounts created
 * during a demo), restores the company settings it changed, and leaves every other record alone.
 *
 *   MONGO_URI=mongodb://127.0.0.1:27017/nsk_demo npm run reset:demo
 *
 * Options:
 *   --allow-demo-seed   run even though NODE_ENV is production (a dedicated demo deployment)
 *
 * See backend/README.md, "Demo data".
 */

// The app's routine info lines (cache invalidations, one per saved profile) would bury the summary;
// the logger reads LOG_LEVEL when first imported, so it is set (over .env) before the app modules load.
process.env.LOG_LEVEL = 'warn';

const { DEMO_FLAGS } = await import('./demo/demoSafety.js');
const { resetDemo } = await import('./demo/resetDemo.js');
const { runDemoCli } = await import('./demo/runDemoCli.js');

await runDemoCli({
  allowedFlags: [DEMO_FLAGS.ALLOW_DEMO_SEED],
  run: async ({ config }) => {
    const { removed, warnings } = await resetDemo({ config });
    for (const warning of warnings) console.warn(`Warning: ${warning}`);
    console.log(`Demo data removed (${removed} records).`);
  },
});
