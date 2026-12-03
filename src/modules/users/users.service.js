const prisma = require("../../config/db");
const AppError = require("../../utils/AppError");
const { hashPassword, verifyPassword } = require("../../utils/password");
const { getVisibleUnitIds } = require("../../utils/orgTree");
const { toPrisma, buildMeta } = require("../../utils/pagination");

// passwordHash is never selected unless explicitly needed.
const USER_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  orgUnitId: true,
  createdAt: true,
  updatedAt: true,
};

const ADMIN_ONLY_FIELDS = ["email", "role", "isActive", "orgUnitId"];

async function assertOrgUnitExists(orgUnitId) {
  if (!orgUnitId) return;
  const unit = await prisma.orgUnit.findUnique({
    where: { id: orgUnitId },
    select: { id: true },
  });
  if (!unit)
    throw new AppError(
      400,
      "INVALID_ORG_UNIT",
      "Organizational unit does not exist",
    );
}

// ADMIN sees everyone, anyone sees themselves, MANAGER sees users inside their unit tree.
async function canView(actor, target) {
  if (actor.role === "ADMIN" || actor.id === target.id) return true;
  if (actor.role === "MANAGER" && target.orgUnitId) {
    const visible = await getVisibleUnitIds(actor);
    return visible.includes(target.orgUnitId);
  }
  return false;
}

async function createUser(data) {
  await assertOrgUnitExists(data.orgUnitId);
  const { password, ...rest } = data;
  return prisma.user.create({
    data: { ...rest, passwordHash: await hashPassword(password) },
    select: USER_SELECT,
  }); // duplicate email -> Prisma P2002 -> 409 in errorHandler
}

async function listUsers(actor, query) {
  const conditions = [];

  if (actor.role === "MANAGER") {
    const visible = await getVisibleUnitIds(actor);
    conditions.push({ OR: [{ id: actor.id }, { orgUnitId: { in: visible } }] });
  }
  if (query.orgUnitId) conditions.push({ orgUnitId: query.orgUnitId });
  if (query.role) conditions.push({ role: query.role });
  if (query.isActive !== undefined)
    conditions.push({ isActive: query.isActive });
  if (query.search) {
    conditions.push({
      OR: [
        { name: { contains: query.search, mode: "insensitive" } },
        { email: { contains: query.search, mode: "insensitive" } },
      ],
    });
  }

  const where = { AND: conditions };
  const [data, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      select: USER_SELECT,
      orderBy: { createdAt: "desc" },
      ...toPrisma(query),
    }),
    prisma.user.count({ where }),
  ]);

  return { data, meta: buildMeta(query, total) };
}

async function getUser(actor, id) {
  const user = await prisma.user.findUnique({
    where: { id },
    select: USER_SELECT,
  });
  if (!user) throw new AppError(404, "NOT_FOUND", "User not found");
  if (!(await canView(actor, user)))
    throw new AppError(
      403,
      "FORBIDDEN",
      "You are not allowed to view this user",
    );
  return user;
}

async function updateUser(actor, id, data) {
  const target = await prisma.user.findUnique({
    where: { id },
    select: { ...USER_SELECT, passwordHash: true },
  });
  if (!target) throw new AppError(404, "NOT_FOUND", "User not found");

  const isAdmin = actor.role === "ADMIN";
  const isSelf = actor.id === id;

  if (!isAdmin && !isSelf) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You are not allowed to update this user",
    );
  }
  // Privilege escalation guard: non-admins can only change their own name and password.
  if (!isAdmin && ADMIN_ONLY_FIELDS.some((field) => field in data)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You can only update your name and password",
    );
  }
  // Prevents an admin from locking themselves (and possibly everyone) out.
  if (isAdmin && isSelf && ("role" in data || "isActive" in data)) {
    throw new AppError(
      400,
      "INVALID_OPERATION",
      "You cannot change your own role or active status",
    );
  }

  const update = {};
  if (data.name !== undefined) update.name = data.name;
  if (data.email !== undefined) update.email = data.email;
  if (data.role !== undefined) update.role = data.role;
  if (data.isActive !== undefined) update.isActive = data.isActive;
  if ("orgUnitId" in data) {
    await assertOrgUnitExists(data.orgUnitId);
    update.orgUnitId = data.orgUnitId;
  }
  if (data.password !== undefined) {
    // Changing your own password requires proving you know the current one.
    if (isSelf) {
      const ok =
        data.currentPassword &&
        (await verifyPassword(data.currentPassword, target.passwordHash));
      if (!ok)
        throw new AppError(
          400,
          "INVALID_CURRENT_PASSWORD",
          "Current password is missing or incorrect",
        );
    }
    update.passwordHash = await hashPassword(data.password);
  }

  if (Object.keys(update).length === 0) {
    throw new AppError(400, "VALIDATION_ERROR", "Nothing to update");
  }

  return prisma.user.update({
    where: { id },
    data: update,
    select: USER_SELECT,
  });
}

// "Delete" = deactivate. Users with attendance history are never physically deleted.
async function deactivateUser(actor, id) {
  if (actor.id === id)
    throw new AppError(
      400,
      "INVALID_OPERATION",
      "You cannot deactivate yourself",
    );
  return prisma.user.update({
    where: { id },
    data: { isActive: false },
    select: USER_SELECT,
  }); // P2025 -> 404
}

module.exports = { createUser, listUsers, getUser, updateUser, deactivateUser };
