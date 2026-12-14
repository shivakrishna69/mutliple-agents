/**
 * Removes the demo company (scripts/demo/seedDemo.js) and everything that hangs off it, including what
 * people did during a demo (leave they applied for, Ask NSK chats, tasks they moved, comments):
 *
 *   demo accounts      every user on the demo mail domain, and everything recorded in the registry
 *   linked by account  notifications, chat sessions and usage counters, sessions, support conversations
 *                      (and their messages), presence; accounts invited by a demo account that were never
 *                      activated
 *   linked by profile  leave (requests, ledger, balances, day claims, locks), attendance and corrections,
 *                      payslips (and their PDFs in S3), Form 16s, vault documents, offboarding cases
 *   linked by department  task boards, sprints, tasks and their history, the knowledge base (documents
 *                      deleted through the service, so their chunks leave Qdrant), agent questions and chats
 *   company            OKRs, holidays and the office the seed created; the company settings and the
 *                      employee ID counter are put back as they were before the seed
 *
 * It never touches accounts outside the demo domain (beyond unactivated invitations sent by demo
 * accounts), the leave types, the startup migrations or other settings.
 */

import mongoose from 'mongoose';

import Counter, { COUNTER_NAMES } from '../../models/Counter.js';
import Department from '../../models/Department.js';
import EmployeeProfile from '../../models/EmployeeProfile.js';
import Payslip from '../../models/Payslip.js';
import User, { ACCOUNT_STATUSES } from '../../models/User.js';
import { getCompanySettings } from '../../services/companySettings.js';
import { removeDepartmentKnowledge } from '../../services/knowledge/knowledgeBaseService.js';
import { deletePayslipObjectQuietly, initPayslipStorage } from '../../services/payslipStorage.js';
import { DEMO_EMAIL_PATTERN, demoRegistry } from './demoSafety.js';

/** Collections cleared by who they belong to: [collection, field]. */
const BY_USER = [
  ['notifications', 'userId'],
  ['chatsessions', 'userId'],
  ['chatmessages', 'userId'],
  ['nskbotusages', 'userId'],
  ['agentchatusages', 'userId'],
  ['websearchusages', 'userId'],
  ['webfetchusages', 'userId'],
  ['stockquoteusages', 'userId'],
  ['externalsources', 'fetchedByUserId'],
  ['accounttokens', 'userId'],
  ['revokedsessions', 'userId'],
  ['presenceintervals', 'userId'],
  ['presencedaysummaries', 'userId'],
  ['agentconversations', 'userId'],
  ['agentmessages', 'userId'],
  ['agentquestions', 'askedBy'],
  ['onboardingdrafts', 'createdByUserId'],
  ['employeeinvitations', 'invitedByUserId'],
  ['employeeimportjobs', 'createdBy.userId'],
  ['holidays', 'createdByUserId'],
  ['objectives', 'createdByUserId'],
];
const BY_PROFILE = [
  ['leaverequests', 'employeeId'],
  ['leaveledgerentries', 'employeeId'],
  ['leavebalances', 'employeeId'],
  ['leavedayclaims', 'employeeId'],
  ['leaveemployeelocks', 'employeeId'],
  ['attendances', 'employeeId'],
  ['regularizationreviews', 'employeeId'],
  ['form16records', 'employeeId'],
  ['documentvaults', 'employeeId'],
  ['offboardingcases', 'employeeId'],
];
const BY_DEPARTMENT = [
  ['tasks', 'departmentId'],
  ['taskactivities', 'departmentId'],
  ['sprints', 'departmentId'],
  ['departmentboards', 'departmentId'],
  ['agentquestions', 'departmentId'],
  ['agentconversations', 'departmentId'],
  ['agentmessages', 'departmentId'],
  ['departmentagents', 'departmentId'],
  ['agentdocuments', 'departmentId'],
  ['objectives', 'departmentId'],
];

/**
 * @param {{ config?: object|null, log?: (line: string) => void }} [options]
 *   config: the backend configuration; used to remove knowledge chunks from the index (AI service)
 *   and payslip PDFs from S3
 * @returns {Promise<{ removed: number, warnings: string[] }>}
 */
export async function resetDemo({ config = null, log = console.log } = {}) {
  const connection = mongoose.connection;
  const registry = demoRegistry(connection);
  const warnings = [];
  let removed = 0;
  const deleteWhere = async (collectionName, filter) => {
    const result = await connection.collection(collectionName).deleteMany(filter);
    removed += result.deletedCount;
    return result.deletedCount;
  };

  // ---- Who and what is demo ------------------------------------------------------------------------
  const registeredUserIds = await registry.idsOf(User.collection.name);
  const demoUsers = await User.find({ $or: [{ email: DEMO_EMAIL_PATTERN }, { _id: { $in: registeredUserIds } }] })
    .select('_id')
    .lean();
  const userIds = demoUsers.map(({ _id }) => _id);
  // Accounts a demo account invited during a demo and that were never activated go too.
  const invitedUserIds = await connection
    .collection('employeeinvitations')
    .distinct('invitedUserId', { invitedByUserId: { $in: userIds } });
  const unactivatedInvitees = await User.find({ _id: { $in: invitedUserIds }, status: ACCOUNT_STATUSES.INVITED })
    .select('_id')
    .lean();
  userIds.push(...unactivatedInvitees.map(({ _id }) => _id));
  const profileIds = (
    await EmployeeProfile.find({ userId: { $in: userIds } })
      .select('_id')
      .lean()
  ).map(({ _id }) => _id);
  const departmentIds = await registry.idsOf(Department.collection.name);

  if (userIds.length === 0 && departmentIds.length === 0 && !(await registry.hasDemoData())) {
    log('No demo data in this database.');
    return { removed: 0, warnings };
  }

  // ---- Knowledge documents: through the service, so their chunks leave the index -------------------
  const knowledge = await removeDepartmentKnowledge(departmentIds, config ? { config, requestId: 'demo-reset' } : null);
  removed += knowledge.removed;
  for (const documentId of knowledge.chunksLeft) {
    warnings.push(
      `Knowledge document ${documentId} removed, but its chunks stay in the index (AI service not configured or unreachable); they are never searched, their department is gone.`,
    );
  }

  // ---- Payslip PDFs in S3, then their records -----------------------------------------------------
  const payslips = await Payslip.find({ employeeId: { $in: profileIds } })
    .select('+storage.s3Key')
    .lean();
  if (payslips.length > 0) {
    if (config?.payslips?.storage) {
      initPayslipStorage(config.payslips.storage);
      for (const payslip of payslips) {
        if (payslip.storage?.s3Key) await deletePayslipObjectQuietly(payslip.storage.s3Key, 'demo-reset');
      }
    } else {
      warnings.push(
        `${payslips.length} payslip PDF(s) stay in S3 (payslip storage is not configured here); their records are removed.`,
      );
    }
    removed += await deleteWhere(Payslip.collection.name, { employeeId: { $in: profileIds } });
  }

  // ---- Everything linked to demo accounts, profiles and departments --------------------------------
  const conversationIds = await connection
    .collection('conversations')
    .distinct('_id', { customerId: { $in: userIds } });
  await deleteWhere('messages', { conversationId: { $in: conversationIds } });
  await deleteWhere('conversations', { _id: { $in: conversationIds } });
  const objectiveIds = await connection
    .collection('objectives')
    .distinct('_id', { $or: [{ createdByUserId: { $in: userIds } }, { departmentId: { $in: departmentIds } }] });
  await deleteWhere('keyresults', { objectiveId: { $in: objectiveIds } });
  for (const [collectionName, field] of BY_USER) await deleteWhere(collectionName, { [field]: { $in: userIds } });
  for (const [collectionName, field] of BY_PROFILE) {
    await deleteWhere(collectionName, { [field]: { $in: profileIds } });
  }
  for (const [collectionName, field] of BY_DEPARTMENT) {
    await deleteWhere(collectionName, { [field]: { $in: departmentIds } });
  }

  // ---- Remaining registered records (office, holidays), then people and departments -------------------
  for (const collectionName of ['officelocations', 'holidays', 'objectives', 'keyresults']) {
    const ids = await registry.idsOf(collectionName);
    if (ids.length > 0) await deleteWhere(collectionName, { _id: { $in: ids } });
  }
  // Raw deletes: the hierarchy hooks would refuse removing a head or a manager still referenced.
  await deleteWhere(EmployeeProfile.collection.name, { _id: { $in: profileIds } });
  await deleteWhere(Department.collection.name, { _id: { $in: departmentIds } });
  await deleteWhere(User.collection.name, { _id: { $in: userIds } });

  // ---- Shared settings back to how they were -----------------------------------------------------------
  const snapshot = await registry.snapshot();
  if (snapshot?.company) {
    const settings = await getCompanySettings();
    settings.set(snapshot.company);
    await settings.save();
  }
  if (snapshot && snapshot.employeeCodeSeqAfter !== undefined) {
    const counter = await Counter.findById(COUNTER_NAMES.EMPLOYEE_CODE).lean();
    // Only when nobody else was given an employee ID since the seed.
    if (counter && counter.seq === snapshot.employeeCodeSeqAfter) {
      if (snapshot.employeeCodeSeqBefore === null) await Counter.deleteOne({ _id: COUNTER_NAMES.EMPLOYEE_CODE });
      else {
        await Counter.updateOne(
          { _id: COUNTER_NAMES.EMPLOYEE_CODE },
          { $set: { seq: snapshot.employeeCodeSeqBefore } },
        );
      }
    }
  }
  await registry.clear();
  return { removed, warnings };
}
