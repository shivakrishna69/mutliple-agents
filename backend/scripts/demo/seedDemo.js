/**
 * Seeds the demo company (scripts/demo/demoCompany.js) into the connected database, through the
 * app's own services wherever one exists, so every figure is what the app itself would hold:
 *
 *   company      name, short code, mail domain (company settings); the startup migrations first,
 *                so a brand-new database gets the leave-type template like a fresh install
 *   people       28 employees by invitation provisioning + activation (no email is sent), and the
 *                CA's portal account; departments with heads; one office
 *   leave        accruals for the leave year, approved past leave and pending requests (submitted and
 *                approved through services/leaveRequests.js at the time they would have been), the
 *                next four holidays
 *   attendance   two weeks of punches (office, home), today's punch-ins, two correction requests
 *   payroll      every employee's CTC; real signed payslip PDFs for the last two months when payslip
 *                storage (S3) is configured
 *   boards       sprints and tasks on Engineering, Design, HR and IT through the task services, which
 *                also send the assignment, review and changes-requested notifications
 *   support      six conversations: with the AI, waiting for an agent, claimed by the support agent
 *   knowledge    the HR handbook in the HR knowledge base, readable company-wide, so Ask NSK answers
 *                policy questions with citations once the running backend has indexed it
 *   analytics    workforce risk scores and the quarter's OKRs
 *
 * Every record created is listed in the demo registry (scripts/demo/demoSafety.js) for the reset.
 * Nothing here sends email: the mail service is never started.
 */

import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import mongoose from 'mongoose';

import AgentDocument, { DOCUMENT_STATUSES } from '../../models/AgentDocument.js';
import Attendance, {
  ATTENDANCE_CHECK_OUT_SOURCES,
  ATTENDANCE_ENTRY_SOURCES,
  ATTENDANCE_VERIFICATION_STATUSES,
  ATTENDANCE_WORK_MODES,
} from '../../models/Attendance.js';
import Conversation from '../../models/Conversation.js';
import Counter, { COUNTER_NAMES } from '../../models/Counter.js';
import Department from '../../models/Department.js';
import EmployeeProfile from '../../models/EmployeeProfile.js';
import Holiday from '../../models/Holiday.js';
import KeyResult from '../../models/KeyResult.js';
import LeaveRequest from '../../models/LeaveRequest.js';
import LeaveType from '../../models/LeaveType.js';
import Message, { SENDER_TYPE } from '../../models/Message.js';
import Objective from '../../models/Objective.js';
import OfficeLocation from '../../models/OfficeLocation.js';
import Payslip from '../../models/Payslip.js';
import RegularizationReview from '../../models/RegularizationReview.js';
import Sprint from '../../models/Sprint.js';
import Task from '../../models/Task.js';
import User, { ACCOUNT_STATUSES } from '../../models/User.js';
import { runStartupMigrations } from '../../migrations/index.js';
import { classifyArrival, readOfficeLocalClock, zonedLocalTimeToInstant } from '../../services/attendancePolicy.js';
import { ensureCompanySettings, getCompanySettings, updateCompanySettings } from '../../services/companySettings.js';
import { computeCtcStructure } from '../../services/ctcStructure.js';
import { createDepartment } from '../../services/departmentService.js';
import { setEmployeeCompensation } from '../../services/employeeCompensation.js';
import {
  acceptedInvitationFields,
  activateInvitedAccount,
  provisionInvitedEmployee,
} from '../../services/employeeProvisioning.js';
import { invalidateInsights } from '../../services/insights/insightsCache.js';
import {
  loadKnowledgeScope,
  updateKnowledgeSettings,
  uploadKnowledgeDocument,
} from '../../services/knowledge/knowledgeBaseService.js';
import { runLeaveAccruals } from '../../services/leaveAccrualJob.js';
import { approveLeaveRequest, submitLeaveRequest } from '../../services/leaveRequests.js';
import { createOffice } from '../../services/officeService.js';
import { getOnboardingSettings } from '../../services/onboardingService.js';
import { closePdfRenderer, initPdfRenderer } from '../../services/pdfGenerationService.js';
import {
  closePayslipServices,
  generatePayslip,
  initPayslipServices,
  isPayslipGenerationConfigured,
} from '../../services/payslipService.js';
import { loadBoardScope } from '../../services/tasks/boardAccess.js';
import { createSprint, updateSprint } from '../../services/tasks/sprintService.js';
import { TASK_REVIEW_DECISIONS, createTask, reviewTask, updateTask } from '../../services/tasks/taskService.js';
import { createHoliday } from '../../services/workCalendar.js';
import { recordEmployeeScores } from '../../services/workforceRiskService.js';
import { addDaysToCalendarDate, weekdayOfCalendarDate } from '../../utils/calendarDates.js';
import {
  DEMO_CA,
  DEMO_COMPANY,
  DEMO_CONVERSATIONS,
  DEMO_CORRECTIONS,
  DEMO_DEPARTMENTS,
  DEMO_HOLIDAY_CALENDAR,
  DEMO_LEAVE,
  DEMO_OFFICE,
  DEMO_PAYROLL,
  DEMO_PEOPLE,
  DEMO_RISK_SCORES,
  DEMO_SPRINTS,
  DEMO_TASKS,
} from './demoCompany.js';
import { DEMO_EMAIL_DOMAIN, DEMO_PASSWORD, DemoRefusal, demoRegistry } from './demoSafety.js';

const HOUR_MS = 60 * 60 * 1000;
const POLICY_FILE = new URL('./acme-hr-policy.md', import.meta.url);
const POLICY_FILE_NAME = 'Acme HR Policy.md';
const ATTENDANCE_HISTORY_WORKING_DAYS = 10;
const INDEX_WAIT_MS = 120_000;
const INDEX_POLL_MS = 3_000;
const SUNDAY = 0;
const SATURDAY = 6;

const demoEmailOf = (localPart) => `${localPart}@${DEMO_EMAIL_DOMAIN}`;
const isWeekend = (calendarDate) => [SATURDAY, SUNDAY].includes(weekdayOfCalendarDate(calendarDate));

/** A stable number in [0, 1) from text, so the same person gets the same arrival time on a re-seed. */
function stableFraction(text) {
  return createHash('sha256').update(text).digest().readUInt32BE(0) / 2 ** 32;
}

/** Working-day arithmetic over the demo calendar (weekends and the seeded holidays are off). */
function createWorkCalendar(today, holidayDates) {
  const isWorkingDay = (calendarDate) => !isWeekend(calendarDate) && !holidayDates.has(calendarDate);
  return {
    isWorkingDay,
    /** The working day `offset` working days from today (0: today, or the next working day). */
    workingDay(offset) {
      let date = today;
      while (!isWorkingDay(date)) date = addDaysToCalendarDate(date, offset < 0 ? -1 : 1);
      const step = offset < 0 ? -1 : 1;
      for (let moved = 0; moved < Math.abs(offset);) {
        date = addDaysToCalendarDate(date, step);
        if (isWorkingDay(date)) moved += 1;
      }
      return date;
    },
    /** The working days of a leave of `days` working days starting on `startDate`. */
    workingDaysFrom(startDate, days) {
      const dates = [];
      for (let date = startDate; dates.length < days; date = addDaysToCalendarDate(date, 1)) {
        if (isWorkingDay(date)) dates.push(date);
      }
      return dates;
    },
  };
}

/** The next four fixed holidays after today, as YYYY-MM-DD. */
function upcomingHolidays(today) {
  const year = Number(today.slice(0, 4));
  return [year, year + 1]
    .flatMap((holidayYear) =>
      DEMO_HOLIDAY_CALENDAR.map(({ monthDay, name }) => ({ date: `${holidayYear}-${monthDay}`, name })),
    )
    .filter(({ date }) => date > today)
    .sort((first, second) => first.date.localeCompare(second.date))
    .slice(0, 4);
}

/**
 * Seeds the demo company. The caller has connected mongoose, checked the guard rails and started the
 * cache (optional) and nothing else.
 * @param {{ config?: object|null, now?: Date, waitForIndex?: boolean, log?: (line: string) => void }} [options]
 *   config: the backend configuration (config/environment.js loadConfig); payslips are issued only
 *   when it carries payslip storage
 * @returns {Promise<object>} what was created, for the summary
 */
export async function seedDemo({ config = null, now = new Date(), waitForIndex = true, log = console.log } = {}) {
  const connection = mongoose.connection;
  const registry = demoRegistry(connection);
  if (await registry.hasDemoData()) {
    throw new DemoRefusal('Demo data already exists in this database. Run "npm run reset:demo" first.');
  }
  const remember = (Model, id) => registry.remember(Model.collection.name, id);
  const summary = {};

  // ---- Company -------------------------------------------------------------------------------------
  await ensureCompanySettings();
  await runStartupMigrations();
  const companyBefore = await getCompanySettings();
  const counterBefore = await Counter.findById(COUNTER_NAMES.EMPLOYEE_CODE).lean();
  await registry.saveSnapshot({
    company: {
      name: companyBefore.name,
      shortCode: companyBefore.shortCode,
      emailDomain: companyBefore.emailDomain,
      timeZone: companyBefore.timeZone,
    },
    employeeCodeSeqBefore: counterBefore?.seq ?? null,
  });
  await updateCompanySettings({
    changes: { ...DEMO_COMPANY, emailDomain: DEMO_EMAIL_DOMAIN },
    version: companyBefore.__v,
    actorUserId: null,
  });
  log(`Company: ${DEMO_COMPANY.name} (${DEMO_COMPANY.shortCode}), mail domain ${DEMO_EMAIL_DOMAIN}`);

  const today = readOfficeLocalClock(now, DEMO_COMPANY.timeZone).calendarDate;

  // ---- Office and departments ------------------------------------------------------------------------
  const office = await createOffice({ ...DEMO_OFFICE, workday: { ...DEMO_OFFICE.workday } });
  await remember(OfficeLocation, new mongoose.Types.ObjectId(office.id));
  const officeId = office.id;
  const officeRecord = await OfficeLocation.findById(officeId).lean();

  const departmentByKey = {};
  for (const departmentSpec of DEMO_DEPARTMENTS) {
    const created = await createDepartment({
      name: departmentSpec.name,
      code: departmentSpec.code,
      budgetCode: departmentSpec.budgetCode,
    });
    await remember(Department, new mongoose.Types.ObjectId(created.id));
    departmentByKey[departmentSpec.key] = await Department.findById(created.id);
  }

  // ---- People: invitation provisioning, then activation (what accepting the invitation does) ----------
  const people = {};
  for (const personSpec of DEMO_PEOPLE) {
    const email = demoEmailOf(personSpec.email ?? personSpec.key);
    const { user, profile } = await provisionInvitedEmployee({
      name: personSpec.name,
      email,
      role: personSpec.role,
      companyEmail: email,
      profileDraft: {
        designation: personSpec.designation,
        departmentId: departmentByKey[personSpec.department]._id,
        reportingManagerId: personSpec.manager ? people[personSpec.manager].profileId : null,
        officeLocationId: officeId,
        workLocationType: personSpec.work,
        dateOfJoining: new Date(`${personSpec.joined}T00:00:00Z`),
        employmentStatus: 'Active',
        jobLevel: personSpec.level,
        employmentType: 'full_time',
      },
    });
    await activateInvitedAccount(user._id, DEMO_PASSWORD);
    await remember(User, user._id);
    await remember(EmployeeProfile, profile._id);
    people[personSpec.key] = {
      ...personSpec,
      email,
      userId: user._id.toString(),
      profileId: profile._id,
      employeeCode: profile.employeeCode,
    };
  }
  const caUser = await User.create({
    name: DEMO_CA.name,
    email: demoEmailOf(DEMO_CA.email),
    password: DEMO_PASSWORD,
    role: DEMO_CA.role,
    status: ACCOUNT_STATUSES.ACTIVE,
    ...acceptedInvitationFields(now),
  });
  await remember(User, caUser._id);
  const counterAfter = await Counter.findById(COUNTER_NAMES.EMPLOYEE_CODE).lean();
  await registry.saveSnapshot({ employeeCodeSeqAfter: counterAfter?.seq ?? null });

  for (const departmentSpec of DEMO_DEPARTMENTS) {
    const department = departmentByKey[departmentSpec.key];
    department.departmentHeadId = people[departmentSpec.head].profileId;
    await department.save();
  }
  const accountOf = (key) => {
    const personRecord = people[key];
    return { id: personRecord.userId, role: personRecord.role, name: personRecord.name };
  };
  const leaveActorOf = (key) => ({
    userId: people[key].userId,
    role: people[key].role,
    employeeId: people[key].profileId.toString(),
  });
  log(`People: ${DEMO_PEOPLE.length} employees in ${DEMO_DEPARTMENTS.length} departments, plus the CA account`);

  // ---- Holidays and the working calendar -------------------------------------------------------------
  const holidays = upcomingHolidays(today);
  const founder = people.founder;
  for (const holiday of holidays) {
    const created = await createHoliday({
      name: holiday.name,
      date: holiday.date,
      officeLocationIds: [],
      actorUserId: founder.userId,
    });
    await remember(Holiday, new mongoose.Types.ObjectId(created.id));
  }
  const calendar = createWorkCalendar(today, new Set(holidays.map(({ date }) => date)));
  const atLocalTime = (calendarDate, localTime) =>
    zonedLocalTimeToInstant(calendarDate, localTime, DEMO_COMPANY.timeZone);

  // ---- Leave -----------------------------------------------------------------------------------------
  const accruals = await runLeaveAccruals({ now });
  const leaveTypeIdByCode = Object.fromEntries(
    (await LeaveType.find({ isActive: true }).select('code').lean()).map((type) => [type.code, type._id.toString()]),
  );
  const missingTypes = [...DEMO_LEAVE.approved, ...DEMO_LEAVE.pending]
    .map(({ type }) => type)
    .filter((code) => !leaveTypeIdByCode[code]);
  if (missingTypes.length > 0) {
    throw new DemoRefusal(`Leave types ${[...new Set(missingTypes)].join(', ')} are not active in this database.`);
  }
  const leaveDates = new Map();
  const submitLeave = async (leaveSpec, submittedAt) => {
    const dates = calendar.workingDaysFrom(calendar.workingDay(leaveSpec.from), leaveSpec.days);
    const request = await submitLeaveRequest({
      employeeId: people[leaveSpec.who].profileId.toString(),
      actorUserId: people[leaveSpec.who].userId,
      input: {
        leaveTypeId: leaveTypeIdByCode[leaveSpec.type],
        startDate: dates[0],
        startDayPortion: 'full',
        endDate: dates.at(-1),
        endDayPortion: 'full',
        reason: leaveSpec.reason,
      },
      now: submittedAt,
    });
    await remember(LeaveRequest, new mongoose.Types.ObjectId(request.id));
    return { request, dates };
  };
  for (const leaveSpec of DEMO_LEAVE.approved) {
    const startDate = calendar.workingDay(leaveSpec.from);
    const submittedAt = atLocalTime(calendar.workingDay(leaveSpec.from - 3), '10:15');
    const { request, dates } = await submitLeave(leaveSpec, submittedAt);
    const approverKey = people[leaveSpec.who].manager ?? 'hr';
    await approveLeaveRequest({
      requestId: request.id,
      actor: leaveActorOf(approverKey),
      note: null,
      now: atLocalTime(calendar.workingDay(leaveSpec.from - 2), '11:30'),
    });
    for (const date of dates) leaveDates.set(`${leaveSpec.who}:${date}`, true);
    if (startDate > today) throw new Error(`Approved demo leave for ${leaveSpec.who} is not in the past`);
  }
  for (const leaveSpec of DEMO_LEAVE.pending) {
    const { request } = await submitLeave(leaveSpec, now);
    if (leaveSpec.waitingHours) {
      // Shown as waiting this long (urgent after INSIGHT_SETTINGS.LEAVE_URGENT_AFTER_HOURS).
      const submittedAt = new Date(now.getTime() - leaveSpec.waitingHours * HOUR_MS);
      await LeaveRequest.collection.updateOne(
        { _id: new mongoose.Types.ObjectId(request.id) },
        { $set: { createdAt: submittedAt } },
      );
    }
  }
  summary.leave = {
    accrualsPosted: accruals.accrualsPosted,
    approved: DEMO_LEAVE.approved.length,
    pending: DEMO_LEAVE.pending.length,
    holidays: holidays.map(({ date, name }) => `${date} ${name}`),
  };
  log(
    `Leave: ${accruals.accrualsPosted} accrual credits, ${DEMO_LEAVE.approved.length} approved, ${DEMO_LEAVE.pending.length} pending (Tanvi and Kabir overlap)`,
  );

  // ---- Attendance ------------------------------------------------------------------------------------
  summary.attendance = await seedAttendance({
    people,
    officeRecord,
    calendar,
    today,
    now,
    leaveDates,
    remember,
  });
  for (const correction of DEMO_CORRECTIONS) {
    const personRecord = people[correction.who];
    const date = calendar.workingDay(-correction.daysAgo);
    const review = await RegularizationReview.create({
      employeeId: personRecord.profileId,
      requestedByUserId: personRecord.userId,
      reportingManagerId: people[personRecord.manager].profileId,
      date,
      claimedPunchInTime: correction.claimedPunchInTime,
      reason: correction.reason,
      routingReason: correction.routingReason,
      qualifyingEventCount: 0,
      idempotencyKey: `demo-seed:${correction.who}:${date}`,
    });
    await remember(RegularizationReview, review._id);
  }
  log(
    `Attendance: ${summary.attendance.punches} punches over ${ATTENDANCE_HISTORY_WORKING_DAYS} working days, ${summary.attendance.today} punched in today, ${DEMO_CORRECTIONS.length} correction requests`,
  );

  // ---- Compensation and payslips -----------------------------------------------------------------------
  const effectiveFrom = new Date(Date.UTC(Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) < 4 ? 1 : 0), 3, 1));
  for (const personSpec of DEMO_PEOPLE) {
    await setEmployeeCompensation({
      employeeId: people[personSpec.key].profileId,
      annualCtc: personSpec.ctc,
      effectiveFrom,
      actorUserId: people.finance.userId,
    });
  }
  summary.payslips = await seedPayslips({ config, people, today, log, remember });

  // ---- Task boards -----------------------------------------------------------------------------------
  summary.tasks = await seedBoards({ people, departmentByKey, calendar, accountOf, remember });
  log(`Boards: ${summary.tasks.created} tasks on ${Object.keys(DEMO_TASKS).length} boards, 2 sprints`);

  // ---- Support conversations ---------------------------------------------------------------------------
  summary.conversations = await seedConversations({ people, now, remember });
  log(`Support: ${summary.conversations} conversations`);

  // ---- Knowledge: the HR handbook, readable company-wide (Ask NSK) ------------------------------------------
  summary.knowledge = await seedKnowledge({ people, departmentByKey, waitForIndex, log });

  // ---- Analytics: risk scores and OKRs ---------------------------------------------------------------------
  await recordEmployeeScores({
    modelVersion: 'attrition-demo-v1',
    computedAt: now,
    scores: Object.entries(DEMO_RISK_SCORES).map(([key, [attritionRiskIndex, currentBurnoutScore]]) => ({
      employeeId: people[key].profileId.toString(),
      attritionRiskIndex,
      currentBurnoutScore,
    })),
  });
  summary.okrs = await seedObjectives({ people, departmentByKey, today, now, remember });

  // Everyone's briefing is built from the new data on its next load.
  await invalidateInsights(Object.values(people).map(({ userId }) => userId));

  return {
    ...summary,
    accounts: [
      ...DEMO_PEOPLE.map((personSpec) => ({
        role: personSpec.role,
        name: personSpec.name,
        designation: personSpec.designation,
        email: people[personSpec.key].email,
      })),
      {
        role: DEMO_CA.role,
        name: DEMO_CA.name,
        designation: 'Chartered Accountant (Form 16 portal)',
        email: caUser.email,
      },
    ],
  };
}

/** Device punches for the last two weeks, as the punch-in endpoint records them, and today's punch-ins. */
async function seedAttendance({ people, officeRecord, calendar, today, now, leaveDates, remember }) {
  const timeZone = officeRecord.timeZone;
  const missedPunch = new Set(DEMO_CORRECTIONS.map(({ who, daysAgo }) => `${who}:${calendar.workingDay(-daysAgo)}`));
  const nowClock = readOfficeLocalClock(now, timeZone);
  const days = Array.from({ length: ATTENDANCE_HISTORY_WORKING_DAYS }, (_, index) => calendar.workingDay(-(index + 1)));
  const includeToday = calendar.isWorkingDay(today) && nowClock.minutesSinceMidnight >= 10 * 60 + 30;
  if (includeToday) days.push(today);

  const records = [];
  for (const personRecord of Object.values(people)) {
    for (const date of days) {
      const dayKey = `${personRecord.key}:${date}`;
      if (leaveDates.has(dayKey) || missedPunch.has(dayKey)) continue;
      const isToday = date === today;
      if (isToday && stableFraction(`absent:${dayKey}`) < 0.15) continue;
      const weekday = weekdayOfCalendarDate(date);
      const atHome =
        personRecord.work === 'Remote' || (personRecord.work === 'Hybrid' && (weekday === 1 || weekday === 5));
      // Arrivals between 09:05 and 10:05; about one in ten after the grace period.
      const arrivalMinutes = 9 * 60 + 5 + Math.floor(stableFraction(`in:${dayKey}`) * 60);
      const checkInTime = zonedLocalTimeToInstant(date, clockText(arrivalMinutes), timeZone);
      const { calculationStatus, lateByMinutes } = classifyArrival(arrivalMinutes, officeRecord.workday);
      const departureMinutes = 18 * 60 + 10 + Math.floor(stableFraction(`out:${dayKey}`) * 70);
      const checkOutTime = isToday ? null : zonedLocalTimeToInstant(date, clockText(departureMinutes), timeZone);
      const coordinates = atHome
        ? {
            lat: officeRecord.coordinates.lat + 0.04 + stableFraction(`lat:${personRecord.key}`) * 0.05,
            lng: officeRecord.coordinates.lng + 0.03 + stableFraction(`lng:${personRecord.key}`) * 0.05,
            accuracyMeters: 25,
          }
        : {
            lat: officeRecord.coordinates.lat + 0.0002,
            lng: officeRecord.coordinates.lng + 0.0001,
            accuracyMeters: 12,
          };
      records.push({
        entrySource: ATTENDANCE_ENTRY_SOURCES.DEVICE_PUNCH,
        employeeId: personRecord.profileId,
        officeLocationId: officeRecord._id,
        verificationStatus: atHome
          ? ATTENDANCE_VERIFICATION_STATUSES.LOCATION_LOGGED
          : ATTENDANCE_VERIFICATION_STATUSES.GEOFENCE_VERIFIED,
        date,
        timeZone,
        checkInTime,
        checkOutTime,
        checkOutSource: checkOutTime ? ATTENDANCE_CHECK_OUT_SOURCES.DEVICE : null,
        checkOutCoordinates: checkOutTime ? coordinates : null,
        workedMinutes: checkOutTime ? Math.round((checkOutTime - checkInTime) / 60_000) : null,
        workMode: atHome ? ATTENDANCE_WORK_MODES.HOME : ATTENDANCE_WORK_MODES.OFFICE,
        checkInCoordinates: coordinates,
        geofence: atHome
          ? { enforced: false, distanceMeters: null, allowedRadiusMeters: null }
          : { enforced: true, distanceMeters: 24, allowedRadiusMeters: officeRecord.geofenceRadiusMeters },
        deviceFingerprint: createHash('sha256').update(`demo-device:${personRecord.key}`, 'utf8').digest('hex'),
        calculationStatus,
        lateByMinutes,
      });
    }
  }
  // Validated one by one (the model's consistency rules), then written together.
  for (const record of records) await new Attendance(record).validate();
  const inserted = await Attendance.insertMany(records, { ordered: true });
  for (const attendance of inserted) await remember(Attendance, attendance._id);
  return { punches: inserted.length, today: inserted.filter(({ date }) => date === today).length };
}

const clockText = (minutes) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** Months to issue: the last two completed months, when they are in the payroll engine's financial year. */
function payslipPeriods(today) {
  const periods = [];
  let year = Number(today.slice(0, 4));
  let month = Number(today.slice(5, 7));
  for (let index = 0; index < 2; index += 1) {
    month -= 1;
    if (month === 0) {
      month = 12;
      year -= 1;
    }
    periods.unshift({ year, month });
  }
  return periods;
}

async function seedPayslips({ config, people, today, log, remember }) {
  if (!config?.payslips) {
    log('Payslips: skipped. Payslip storage (PAYSLIP_S3_BUCKET) is not configured, so no PDFs can be issued.');
    return { issued: 0, skippedReason: 'storage not configured' };
  }
  initPdfRenderer(config.pdfBrowser);
  initPayslipServices(config.payslips);
  try {
    if (!isPayslipGenerationConfigured()) {
      log('Payslips: skipped. The PDF renderer or payslip storage is not available.');
      return { issued: 0, skippedReason: 'renderer or storage unavailable' };
    }
    const policy = (await getOnboardingSettings()).compensation;
    let issued = 0;
    for (const period of payslipPeriods(today)) {
      for (const personRecord of Object.values(people)) {
        const structure = computeCtcStructure(
          {
            annualCtc: personRecord.ctc,
            taxRegime: DEMO_PAYROLL.taxRegime,
            workCity: DEMO_PAYROLL.workCity,
            professionalTaxState: DEMO_PAYROLL.professionalTaxState,
            joiningDate: new Date(`${personRecord.joined}T00:00:00Z`),
          },
          policy,
        );
        try {
          const payslip = await generatePayslip({
            employeeId: personRecord.profileId.toString(),
            period,
            salaryStructure: {
              annualGross: structure.earnings.gross.annual,
              annualBasic: structure.earnings.basic.annual,
              annualHraReceived: structure.earnings.hra.annual,
            },
            investmentsDeclared: null,
            taxRegimeChoice: DEMO_PAYROLL.taxRegime,
            employmentDetails: { professionalTaxState: DEMO_PAYROLL.professionalTaxState },
            reissue: false,
            generatedByUserId: people.finance.userId,
            requestId: 'demo-seed',
          });
          await remember(Payslip, new mongoose.Types.ObjectId(payslip.id ?? payslip._id));
          issued += 1;
        } catch (payslipError) {
          if (payslipError.name === 'PayrollInputError') {
            log(`Payslips: ${period.year}-${period.month} is outside the payroll engine's financial year; skipped.`);
            return { issued, skippedReason: 'period outside FY' };
          }
          throw payslipError;
        }
      }
    }
    log(
      `Payslips: ${issued} signed PDFs for ${payslipPeriods(today)
        .map((p) => `${p.year}-${p.month}`)
        .join(', ')}`,
    );
    return { issued };
  } finally {
    await closePayslipServices();
    await closePdfRenderer();
  }
}

/** Sprints and tasks, driven through the task services so history and notifications are real. */
async function seedBoards({ people, departmentByKey, calendar, accountOf, remember }) {
  const departmentSpecOf = (boardKey) => DEMO_TASKS[boardKey] && departmentByKey[boardKey];
  const headKeyOf = (boardKey) => DEMO_DEPARTMENTS.find(({ key }) => key === boardKey).head;
  const tasksByBoard = {};
  let created = 0;

  // HR first: IT's hand-off names HR's task. Design before Engineering for the same reason.
  for (const boardKey of ['hr', 'it', 'des', 'eng']) {
    const department = departmentSpecOf(boardKey);
    const headKey = headKeyOf(boardKey);
    const leadScope = await loadBoardScope(accountOf(headKey), department._id.toString());
    let sprintId = null;
    const sprintSpec = DEMO_SPRINTS[boardKey];
    if (sprintSpec) {
      const sprint = await createSprint(
        leadScope,
        {
          name: sprintSpec.name,
          goal: sprintSpec.goal,
          startDate: calendar.workingDay(-Math.floor(sprintSpec.length / 2)),
          endDate: calendar.workingDay(Math.ceil(sprintSpec.length / 2)),
        },
        people[headKey].userId,
      );
      await remember(Sprint, new mongoose.Types.ObjectId(sprint.id));
      await updateSprint(leadScope, sprint.id, { changes: { status: 'ACTIVE' }, version: sprint.version });
      sprintId = sprint.id;
    }

    tasksByBoard[boardKey] = {};
    for (const taskSpec of DEMO_TASKS[boardKey]) {
      const assignee = people[taskSpec.assignee];
      const handOff = taskSpec.handOffFrom ? tasksByBoard[taskSpec.handOffFrom.board][taskSpec.handOffFrom.ref] : null;
      const description = [taskSpec.description ?? '', handOff ? `Linked task: ${handOff.key} "${handOff.title}".` : '']
        .filter(Boolean)
        .join('\n\n');
      let task = await createTask(
        leadScope,
        {
          title: taskSpec.title,
          description,
          taskType: taskSpec.type,
          priority: taskSpec.priority,
          assigneeId: assignee.userId,
          storyPoints: taskSpec.points ?? null,
          sprintId: taskSpec.sprint ? sprintId : null,
          startDate: taskSpec.start === undefined ? null : calendar.workingDay(taskSpec.start),
          dueDate: taskSpec.due === undefined ? null : calendar.workingDay(taskSpec.due),
          dependsOnTaskId: taskSpec.follows ? tasksByBoard[boardKey][taskSpec.follows].id : null,
        },
        accountOf(headKey),
      );
      await remember(Task, new mongoose.Types.ObjectId(task.id));
      created += 1;

      const assigneeScope = await loadBoardScope(accountOf(taskSpec.assignee), department._id.toString());
      const move = async (scope, status, actor) => {
        task = await updateTask(scope, task.id, { changes: { status }, version: task.version }, actor);
      };
      const finalStatus = taskSpec.status;
      if (finalStatus !== 'TODO') await move(assigneeScope, 'IN_PROGRESS', accountOf(taskSpec.assignee));
      // Only a task in review can be marked done or reviewed (services/tasks/taskService.js).
      if (finalStatus === 'IN_REVIEW' || finalStatus === 'DONE' || taskSpec.review) {
        await move(assigneeScope, 'IN_REVIEW', accountOf(taskSpec.assignee));
      }
      if (taskSpec.review) {
        task = await reviewTask(
          leadScope,
          task.id,
          {
            decision: TASK_REVIEW_DECISIONS[taskSpec.review],
            note: taskSpec.reviewNote ?? null,
            version: task.version,
          },
          accountOf(headKey),
        );
      } else if (finalStatus === 'DONE') {
        await move(leadScope, 'DONE', accountOf(headKey));
      }
      tasksByBoard[boardKey][taskSpec.ref] = task;
    }
  }
  return { created };
}

/** Support conversations in each state, with their threads spaced out over the last hours. */
async function seedConversations({ people, now, remember }) {
  const supportUserId = people.support.userId;
  let index = 0;
  for (const conversationSpec of DEMO_CONVERSATIONS) {
    index += 1;
    const conversation = await new Conversation({ customerId: people[conversationSpec.customer].userId }).save();
    await remember(Conversation, conversation._id);
    conversation.transitionTo('processing-ai', { worker: conversationSpec.worker ?? 'supervisor' });
    await conversation.save();
    if (conversationSpec.state !== 'ai') {
      conversation.transitionTo('escalated-to-human');
      await conversation.save();
    }
    if (conversationSpec.state === 'claimed') {
      conversation.transitionTo('assigned-agent', { agentId: supportUserId });
      await conversation.save();
    }

    const startedAt = now.getTime() - (index * 75 + 20) * 60_000;
    let messageIndex = 0;
    for (const [sender, text] of conversationSpec.messages) {
      const message = await Message.create({
        conversationId: conversation._id,
        senderType:
          sender === 'customer'
            ? SENDER_TYPE.CUSTOMER
            : sender === 'agent'
              ? SENDER_TYPE.HUMAN_AGENT
              : SENDER_TYPE.AI_SUPERVISOR,
        text: `${messageIndex === 0 ? `[${conversationSpec.topic}] ` : ''}${text}`,
        ...(sender === 'agent' ? { senderUserId: supportUserId } : {}),
      });
      const sentAt = new Date(startedAt + messageIndex * 4 * 60_000);
      await Message.collection.updateOne({ _id: message._id }, { $set: { createdAt: sentAt, updatedAt: sentAt } });
      await remember(Message, message._id);
      messageIndex += 1;
    }
    const lastAt = new Date(startedAt + (messageIndex - 1) * 4 * 60_000);
    await Conversation.collection.updateOne(
      { _id: conversation._id },
      { $set: { createdAt: new Date(startedAt), updatedAt: lastAt } },
    );
  }
  return DEMO_CONVERSATIONS.length;
}

/** The HR handbook in HR's knowledge base, open to the whole company, uploaded by the HR manager. */
async function seedKnowledge({ people, departmentByKey, waitForIndex, log }) {
  const hrDepartment = departmentByKey.hr;
  const founderAccount = { id: people.founder.userId, role: people.founder.role };
  const scope = await loadKnowledgeScope(founderAccount, hrDepartment._id.toString());
  await updateKnowledgeSettings(
    scope,
    {
      changes: {
        name: 'Acme HR Assistant',
        audience: 'COMPANY',
        systemPrompt:
          'Answer questions about Acme’s HR policies: leave, work from home, notice period and reimbursements. Quote the handbook section you used.',
      },
      version: scope.agent.__v,
    },
    people.hr.userId,
  );
  const policy = await readFile(POLICY_FILE);
  const document = await uploadKnowledgeDocument(
    { department: scope.department, agent: scope.agent },
    { buffer: policy, originalname: POLICY_FILE_NAME },
    people.hr.userId,
  );
  log(`Knowledge: "${POLICY_FILE_NAME}" uploaded to the HR knowledge base (open to everyone in Ask NSK)`);
  if (!waitForIndex) return { document: POLICY_FILE_NAME, status: DOCUMENT_STATUSES.UPLOADED };

  log('Knowledge: waiting for the running backend to index it (up to 2 minutes)...');
  const deadline = Date.now() + INDEX_WAIT_MS;
  let status = DOCUMENT_STATUSES.UPLOADED;
  while (Date.now() < deadline) {
    status = (await AgentDocument.findById(document.id).select('status').lean())?.status;
    if (status === DOCUMENT_STATUSES.READY || status === DOCUMENT_STATUSES.FAILED) break;
    await new Promise((resolve) => setTimeout(resolve, INDEX_POLL_MS));
  }
  if (status === DOCUMENT_STATUSES.READY) log('Knowledge: indexed. Ask NSK can answer policy questions now.');
  else if (status === DOCUMENT_STATUSES.FAILED)
    log('Knowledge: indexing FAILED. Check the AI service and Qdrant, then re-upload.');
  else {
    log(
      'Knowledge: not indexed yet. Start the backend on this same MONGO_URI (with the AI service and Qdrant running); it indexes the handbook within a minute.',
    );
  }
  return { document: POLICY_FILE_NAME, status };
}

/** The quarter's OKRs: two company objectives and three team objectives with key results. */
async function seedObjectives({ people, departmentByKey, today, now, remember }) {
  const year = Number(today.slice(0, 4));
  const quarter = Math.floor((Number(today.slice(5, 7)) - 1) / 3) + 1;
  const quarterEnd = new Date(Date.UTC(year, quarter * 3, 0)).toISOString().slice(0, 10);
  const period = { year, quarter };
  const createdByUserId = people.founder.userId;
  let keyResults = 0;

  const objective = async (fields) => {
    const created = await Objective.create({ ...fields, period, createdByUserId });
    await remember(Objective, created._id);
    return created;
  };
  const keyResult = async (
    parent,
    { title, owner, unit, startValue, targetValue, currentValue, milestones = [], note },
  ) => {
    const created = await KeyResult.create({
      objectiveId: parent._id,
      title,
      ownerEmployeeId: people[owner].profileId,
      unit,
      startValue,
      targetValue,
      currentValue,
      weight: 1,
      milestones: milestones.map(([milestoneTitle, isDone]) => ({
        title: milestoneTitle,
        dueDate: quarterEnd,
        status: isDone ? 'done' : 'pending',
        completedAt: isDone ? now : null,
        completedByUserId: isDone ? people[owner].userId : null,
      })),
      checkIns: note ? [{ value: currentValue, note, byUserId: people[owner].userId, at: now }] : [],
    });
    await remember(KeyResult, created._id);
    keyResults += 1;
  };

  const growth = await objective({
    level: 'company',
    title: 'Grow recurring revenue from retainer clients',
    description: 'Move project clients onto monthly retainers.',
    ownerEmployeeId: people.founder.profileId,
  });
  await keyResult(growth, {
    title: 'Reach ₹1.2 Cr monthly retainer revenue',
    owner: 'founder',
    unit: 'currency_inr',
    startValue: 7_500_000,
    targetValue: 12_000_000,
    currentValue: 9_800_000,
  });
  await keyResult(growth, {
    title: 'Sign 6 new retainer clients',
    owner: 'nikhil',
    unit: 'count',
    startValue: 0,
    targetValue: 6,
    currentValue: 4,
    note: 'Two pilots converting this month',
  });

  const delivery = await objective({
    level: 'company',
    title: 'Deliver every client project on time',
    description: 'Predictable delivery with fewer escalations.',
    ownerEmployeeId: people.founder.profileId,
  });
  await keyResult(delivery, {
    title: 'On-time milestone delivery above 90%',
    owner: 'priya',
    unit: 'percent',
    startValue: 78,
    targetValue: 90,
    currentValue: 86,
  });

  const portal = await objective({
    level: 'team',
    title: 'Launch client portal v2',
    parentObjectiveId: delivery._id,
    departmentId: departmentByKey.eng._id,
    ownerEmployeeId: people.priya.profileId,
  });
  await keyResult(portal, {
    title: 'Portal v2 live for 2 pilot customers',
    owner: 'rahul',
    unit: 'count',
    startValue: 0,
    targetValue: 2,
    currentValue: 1,
    milestones: [
      ['OTP login', false],
      ['Burn-down dashboard', false],
      ['Invoice PDFs', true],
    ],
  });
  await keyResult(portal, {
    title: 'CI pipeline under 8 minutes',
    owner: 'zoya',
    unit: 'score',
    startValue: 0,
    targetValue: 100,
    currentValue: 100,
    note: 'Down to 7m 40s',
  });

  const design = await objective({
    level: 'team',
    title: 'A delightful first-week experience for clients',
    parentObjectiveId: delivery._id,
    departmentId: departmentByKey.des._id,
    ownerEmployeeId: people.rohan.profileId,
  });
  await keyResult(design, {
    title: 'Onboarding task success rate 85%+ in usability tests',
    owner: 'kabir',
    unit: 'percent',
    startValue: 61,
    targetValue: 85,
    currentValue: 79,
  });

  const pipeline = await objective({
    level: 'team',
    title: 'Fill the pipeline with qualified leads',
    parentObjectiveId: growth._id,
    departmentId: departmentByKey.mkt._id,
    ownerEmployeeId: people.nikhil.profileId,
  });
  await keyResult(pipeline, {
    title: 'Book 40 qualified discovery calls',
    owner: 'dev',
    unit: 'count',
    startValue: 0,
    targetValue: 40,
    currentValue: 27,
    milestones: [
      ['Case-study series live', true],
      ['LinkedIn campaign', false],
    ],
  });

  return { objectives: 5, keyResults };
}
