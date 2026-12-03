const prisma = require("../config/db");

// Returns the unit id plus the ids of all its descendants (recursive CTE).
// UNION (not UNION ALL) also guarantees termination if bad data ever had a cycle.
async function getSubtreeIds(rootId) {
  const rows = await prisma.$queryRaw`
    WITH RECURSIVE tree AS (
      SELECT "id" FROM "OrgUnit" WHERE "id" = ${rootId}
      UNION
      SELECT o."id" FROM "OrgUnit" o JOIN tree t ON o."parentId" = t."id"
    )
    SELECT "id" FROM tree`;
  return rows.map((row) => row.id);
}

// Which org units the actor may see:
//   ADMIN    -> null (no restriction)
//   MANAGER  -> own unit and all descendants
//   EMPLOYEE -> own unit only
async function getVisibleUnitIds(actor) {
  if (actor.role === "ADMIN") return null;
  if (!actor.orgUnitId) return [];
  if (actor.role === "MANAGER") return getSubtreeIds(actor.orgUnitId);
  return [actor.orgUnitId];
}

module.exports = { getSubtreeIds, getVisibleUnitIds };
