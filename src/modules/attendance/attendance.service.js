const prisma = require("../../config/db");
const AppError = require("../../utils/AppError");
const { getVisibleUnitIds } = require("../../utils/orgTree");
const { toPrisma, buildMeta } = require("../../utils/pagination");

const ATTENDANCE_SELECT = {
  id: true,
  userId: true,
  workDate: true,
  checkInAt: true,
  checkOutAt: true,
};

// Work date is the UTC calendar day of the check-in.
const startOfUtcDay = (date) =>
  new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );

async function checkIn(userId) {
  const open = await prisma.attendance.findFirst({
    where: { userId, checkOutAt: null },
  });
  if (open) {
    throw new AppError(
      409,
      "ALREADY_CHECKED_IN",
      "You are already checked in",
      { checkInAt: open.checkInAt },
    );
  }

  const now = new Date();
  try {
    return await prisma.attendance.create({
      data: { userId, checkInAt: now, workDate: startOfUtcDay(now) },
      select: ATTENDANCE_SELECT,
    });
  } catch (err) {
    // Two simultaneous requests: the partial unique index in the DB rejects the second.
    if (err.code === "P2002")
      throw new AppError(
        409,
        "ALREADY_CHECKED_IN",
        "You are already checked in",
      );
    throw err;
  }
}

async function checkOut(userId) {
  const notCheckedIn = () =>
    new AppError(409, "NOT_CHECKED_IN", "You have no open check-in");

  const open = await prisma.attendance.findFirst({
    where: { userId, checkOutAt: null },
  });
  if (!open) throw notCheckedIn();

  // Conditional update: a concurrent second check-out matches zero rows.
  const { count } = await prisma.attendance.updateMany({
    where: { id: open.id, checkOutAt: null },
    data: { checkOutAt: new Date() },
  });
  if (count === 0) throw notCheckedIn();

  return prisma.attendance.findUnique({
    where: { id: open.id },
    select: ATTENDANCE_SELECT,
  });
}

function dateCondition({ from, to }) {
  const workDate = {};
  if (from) workDate.gte = new Date(`${from}T00:00:00Z`);
  if (to) workDate.lte = new Date(`${to}T00:00:00Z`);
  return Object.keys(workDate).length ? { workDate } : {};
}

async function findPage(where, query, include) {
  const [data, total] = await prisma.$transaction([
    prisma.attendance.findMany({
      where,
      select: { ...ATTENDANCE_SELECT, ...include },
      orderBy: { checkInAt: "desc" },
      ...toPrisma(query),
    }),
    prisma.attendance.count({ where }),
  ]);
  return { data, meta: buildMeta(query, total) };
}

function listMine(actor, query) {
  return findPage({ userId: actor.id, ...dateCondition(query) }, query);
}

// ADMIN: everyone. MANAGER: self + users inside their unit tree.
async function listTeam(actor, query) {
  const conditions = [dateCondition(query)];

  if (actor.role === "MANAGER") {
    const visible = await getVisibleUnitIds(actor);
    conditions.push({
      OR: [{ userId: actor.id }, { user: { orgUnitId: { in: visible } } }],
    });
  }
  if (query.userId) conditions.push({ userId: query.userId });

  return findPage({ AND: conditions }, query, {
    user: { select: { id: true, name: true, orgUnitId: true } },
  });
}

module.exports = { checkIn, checkOut, listMine, listTeam };
