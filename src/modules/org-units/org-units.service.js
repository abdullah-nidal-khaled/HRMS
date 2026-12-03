const prisma = require("../../config/db");
const AppError = require("../../utils/AppError");
const { getSubtreeIds, getVisibleUnitIds } = require("../../utils/orgTree");

const UNIT_SELECT = {
  id: true,
  name: true,
  parentId: true,
  createdAt: true,
  updatedAt: true,
};

async function assertParentExists(parentId) {
  const parent = await prisma.orgUnit.findUnique({
    where: { id: parentId },
    select: { id: true },
  });
  if (!parent)
    throw new AppError(400, "INVALID_PARENT", "Parent unit does not exist");
}

// The DB unique index cannot cover root units (NULL parent), so siblings are checked here.
async function assertNameFree(parentId, name, excludeId) {
  const duplicate = await prisma.orgUnit.findFirst({
    where: {
      parentId,
      name: { equals: name, mode: "insensitive" },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { id: true },
  });
  if (duplicate)
    throw new AppError(
      409,
      "DUPLICATE_NAME",
      "A sibling unit with this name already exists",
    );
}

async function createUnit({ name, parentId }) {
  const parent = parentId ?? null;
  if (parent) await assertParentExists(parent);
  await assertNameFree(parent, name);
  return prisma.orgUnit.create({
    data: { name, parentId: parent },
    select: UNIT_SELECT,
  });
}

async function getTree(actor) {
  const rows = await prisma.orgUnit.findMany({
    select: { id: true, name: true, parentId: true },
    orderBy: { name: "asc" },
  });

  const nodes = new Map(rows.map((row) => [row.id, { ...row, children: [] }]));
  const roots = [];
  for (const node of nodes.values()) {
    const parent = node.parentId && nodes.get(node.parentId);
    if (parent) parent.children.push(node);
    else roots.push(node);
  }

  if (actor.role === "ADMIN") return roots;
  const own = actor.orgUnitId && nodes.get(actor.orgUnitId);
  if (!own) return [];
  return actor.role === "MANAGER" ? [own] : [{ ...own, children: [] }];
}

async function getUnit(actor, id) {
  const unit = await prisma.orgUnit.findUnique({
    where: { id },
    select: {
      ...UNIT_SELECT,
      parent: { select: { id: true, name: true } },
      _count: { select: { children: true, users: true } },
    },
  });
  if (!unit)
    throw new AppError(404, "NOT_FOUND", "Organizational unit not found");

  const visible = await getVisibleUnitIds(actor);
  if (visible && !visible.includes(id)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You are not allowed to view this unit",
    );
  }
  return unit;
}

async function updateUnit(id, data) {
  const unit = await prisma.orgUnit.findUnique({
    where: { id },
    select: UNIT_SELECT,
  });
  if (!unit)
    throw new AppError(404, "NOT_FOUND", "Organizational unit not found");

  const newName = data.name ?? unit.name;
  const newParentId = "parentId" in data ? data.parentId : unit.parentId;

  if ("parentId" in data && newParentId !== null) {
    if (newParentId === id) {
      throw new AppError(
        400,
        "INVALID_HIERARCHY",
        "A unit cannot be its own parent",
      );
    }
    await assertParentExists(newParentId);
    // Cycle guard: the new parent must not be this unit or one of its descendants.
    const subtree = await getSubtreeIds(id);
    if (subtree.includes(newParentId)) {
      throw new AppError(
        400,
        "INVALID_HIERARCHY",
        "A unit cannot be moved under its own descendant",
      );
    }
  }

  await assertNameFree(newParentId, newName, id);
  return prisma.orgUnit.update({
    where: { id },
    data: { name: newName, parentId: newParentId },
    select: UNIT_SELECT,
  });
}

async function deleteUnit(id) {
  const unit = await prisma.orgUnit.findUnique({
    where: { id },
    select: { id: true, _count: { select: { children: true, users: true } } },
  });
  if (!unit)
    throw new AppError(404, "NOT_FOUND", "Organizational unit not found");

  if (unit._count.children > 0 || unit._count.users > 0) {
    throw new AppError(
      409,
      "UNIT_NOT_EMPTY",
      "Unit still has child units or users",
      {
        children: unit._count.children,
        users: unit._count.users,
      },
    );
  }
  await prisma.orgUnit.delete({ where: { id } }); // FK Restrict is the last line of defense
}

module.exports = { createUnit, getTree, getUnit, updateUnit, deleteUnit };
