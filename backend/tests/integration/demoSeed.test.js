/**
 * The demo dataset (scripts/demo): the safety rules refuse a production run and a database with real
 * employees; a seed fills a database through the app's services; a reset removes every demo record,
 * restores the company settings and leaves a real employee and the startup migrations untouched.
 */

import { randomBytes } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import { resetDemo } from '../../scripts/demo/resetDemo.js';
import { seedDemo } from '../../scripts/demo/seedDemo.js';
import {
  DEMO_EMAIL_PATTERN,
  DEMO_FLAGS,
  DemoRefusal,
  REGISTRY_COLLECTION,
  assertDedicatedDatabase,
  assertDemoRunAllowed,
} from '../../scripts/demo/demoSafety.js';
import { closeCacheStore, initCacheStore } from '../../services/cacheStore.js';
import { MONGO_BASE_URL, mongoUnavailableReason } from './testServer.js';

const skipReason = await mongoUnavailableReason();
const quiet = () => {};

describe('demo seed and reset', { skip: skipReason ?? false }, () => {
  let db;
  let realUserId;
  let realProfileId;

  before(async () => {
    await mongoose.connect(`${MONGO_BASE_URL}/nsk_test_demo_seed_${process.pid}_${randomBytes(4).toString('hex')}`);
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
    await initCacheStore({ redisUrl: null });
    db = mongoose.connection.db;
    // A real customer's employee, written as stored; the demo must never touch it.
    realUserId = (
      await db.collection('users').insertOne({
        email: 'real.person@customer.test',
        name: 'Real Person',
        role: 'employee',
        status: 'active',
      })
    ).insertedId;
    realProfileId = (
      await db.collection('employeeprofiles').insertOne({
        userId: realUserId,
        employeeCode: 'REAL0001',
        organizationData: {
          reportingManagerId: null,
          dateOfJoining: new Date('2024-06-03T00:00:00Z'),
          employmentStatus: 'Active',
        },
      })
    ).insertedId;
  });

  after(async () => {
    await closeCacheStore();
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it('refuses NODE_ENV=production without --allow-demo-seed', () => {
    assert.throws(() => assertDemoRunAllowed({ nodeEnv: 'production', flags: new Set() }), DemoRefusal);
    assert.doesNotThrow(() =>
      assertDemoRunAllowed({ nodeEnv: 'production', flags: new Set([DEMO_FLAGS.ALLOW_DEMO_SEED]) }),
    );
    assert.doesNotThrow(() => assertDemoRunAllowed({ nodeEnv: 'development', flags: new Set() }));
  });

  it('refuses a database with real employees unless --allow-shared-db', async () => {
    await assert.rejects(assertDedicatedDatabase(mongoose.connection, { flags: new Set() }), DemoRefusal);
    await assertDedicatedDatabase(mongoose.connection, { flags: new Set([DEMO_FLAGS.ALLOW_SHARED_DB]) });
  });

  it('seeds the demo company, refuses a second seed, and resets back to the real data only', async () => {
    await seedDemo({ waitForIndex: false, log: quiet });

    const demoUserIds = await db.collection('users').distinct('_id', { email: DEMO_EMAIL_PATTERN });
    assert.equal(demoUserIds.length, 29, '28 employees and the CA');
    assert.equal(await db.collection('employeeprofiles').countDocuments({ userId: { $in: demoUserIds } }), 28);
    const settings = await db.collection('companysettings').findOne({});
    assert.equal(settings.name, 'Acme Digital & Tech Pvt Ltd');
    assert.equal(await db.collection('departments').countDocuments(), 7);
    assert.equal(await db.collection('leaverequests').countDocuments({ status: 'PENDING' }), 4);
    assert.equal(await db.collection('leaverequests').countDocuments({ status: 'APPROVED' }), 7);
    assert.equal(await db.collection('tasks').countDocuments(), 19);
    assert.equal(await db.collection('conversations').countDocuments(), 6);
    assert.ok((await db.collection('notifications').countDocuments({ readAt: null })) > 0, 'unread notifications');
    assert.ok((await db.collection('attendances').countDocuments()) > 0, 'attendance history');
    assert.equal(await db.collection('agentdocuments').countDocuments({ status: 'UPLOADED' }), 1);
    const leaveTypesAfterSeed = await db.collection('leavetypes').countDocuments();
    assert.ok(leaveTypesAfterSeed > 0, 'startup migrations created the leave types');

    await assert.rejects(seedDemo({ waitForIndex: false, log: quiet }), DemoRefusal);

    // As if the running backend had indexed it: without the AI service its chunks cannot be evicted,
    // so the reset removes the file and record and says the chunks stayed.
    await db.collection('agentdocuments').updateMany({}, { $set: { status: 'READY', chunkCount: 13 } });
    const { removed, warnings } = await resetDemo({ log: quiet });
    assert.ok(removed > 0);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /chunks stay in the index/);
    assert.equal(await db.collection('knowledgeFiles.files').countDocuments(), 0);

    assert.equal(await db.collection('users').countDocuments({ email: DEMO_EMAIL_PATTERN }), 0);
    for (const collectionName of [
      'departments',
      'leaverequests',
      'attendances',
      'tasks',
      'sprints',
      'conversations',
      'messages',
      'notifications',
      'agentdocuments',
      'holidays',
      'officelocations',
      'objectives',
      REGISTRY_COLLECTION,
    ]) {
      assert.equal(await db.collection(collectionName).countDocuments(), 0, `${collectionName} emptied`);
    }
    // The real employee, the startup migrations and the company settings' other fields stay.
    assert.ok(await db.collection('users').findOne({ _id: realUserId }));
    assert.ok(await db.collection('employeeprofiles').findOne({ _id: realProfileId }));
    assert.equal(await db.collection('employeeprofiles').countDocuments(), 1);
    // The accrual run is the app's own monthly job: the real employee keeps what it credited.
    assert.equal(await db.collection('leaveledgerentries').countDocuments({ employeeId: { $ne: realProfileId } }), 0);
    assert.ok((await db.collection('leaveledgerentries').countDocuments({ employeeId: realProfileId })) > 0);
    assert.equal(await db.collection('leavetypes').countDocuments(), leaveTypesAfterSeed);
    const restored = await db.collection('companysettings').findOne({});
    assert.notEqual(restored.name, 'Acme Digital & Tech Pvt Ltd');
    assert.equal(await db.collection('counters').countDocuments({ _id: 'employeeCode' }), 0);

    // A database without demo data resets as a no-op.
    assert.deepEqual(await resetDemo({ log: quiet }), { removed: 0, warnings: [] });
  });
});
