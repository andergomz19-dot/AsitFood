import { Prisma, type Supply } from "@prisma/client";
import { z } from "zod";
import { db } from "./db";
import { requireThat } from "./errors";
import type { Actor, Tx } from "./operations";
const D = Prisma.Decimal;
const id = z.string().min(1).max(120);
const amount = z
  .number()
  .nonnegative()
  .max(999999999)
  .refine((n) => new D(n).decimalPlaces() <= 3, "Máximo tres decimales");
const positive = amount.refine(
  (n) => n > 0,
  "Indica una cantidad mayor a cero",
);
const ref = z.object({ id, version: z.number().int().nonnegative() });
const label = z.string().trim().min(1).max(90);
const units = z.enum(["pza", "g", "kg", "ml", "L", "paquete"]);
const cost = z
  .number()
  .nonnegative()
  .max(99999999)
  .refine((n) => new D(n).decimalPlaces() <= 4, "Máximo cuatro decimales");
const action = z.discriminatedUnion("type", [
  z.object({ type: z.literal("new"), name: label, unit: units }),
  z.object({
    type: z.literal("settings"),
    rows: z
      .array(
        ref.extend({
          minimum: amount.nullable(),
          unitCost: cost.nullable(),
          unit: units,
        }),
      )
      .min(1)
      .max(500),
  }),
  z.object({
    type: z.literal("opening"),
    day: z.string(),
    rows: z
      .array(ref.extend({ qty: amount }))
      .min(1)
      .max(500),
  }),
  ref.extend({
    type: z.literal("move"),
    kind: z.enum(["Entrada", "Merma", "Salida", "Ajuste"]),
    qty: amount,
    detail: label,
  }),
  z.object({
    type: z.literal("recipe"),
    productId: id,
    previous: z.array(id).max(200),
    parts: z
      .array(
        z.object({
          supplyId: id,
          variant: z.string().trim().max(80),
          qty: positive,
        }),
      )
      .max(200),
  }),
]);
export const businessDay = (date = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Mexico_City" }).format(
    date,
  );
function allowed(a: Actor) {
  requireThat(["ADMIN", "KITCHEN"].includes(a.role), "Acceso denegado", 403);
}
export async function inventory(a: Actor, period: number) {
  allowed(a);
  const tenantId = a.tenantId,
    admin = a.role === "ADMIN",
    day = businessDay();
  const days = z
    .union([z.literal(1), z.literal(7), z.literal(30)])
    .parse(period);
  const since = businessDay(new Date(Date.now() - (days - 1) * 86400000));
  const supplies = await db.supply.findMany({
    where: { tenantId },
    orderBy: { name: "asc" },
  });
  const history = await db.supplyEvent.findMany({
    where: { tenantId, day: { gte: since } },
    orderBy: { at: "desc" },
    take: 100,
  });
  const items = supplies.map(({ unitCost, ...s }) => ({
    ...s,
    unitCost: admin ? unitCost : null,
  }));
  const events = history.map(({ cost, ...event }) => ({
    ...event,
    cost: admin ? cost : null,
  }));
  if (!admin) return { day, items, events, products: [], totals: [] };
  const products = await db.product.findMany({
    where: { tenantId },
    select: {
      id: true,
      name: true,
      price: true,
      description: true,
      formula: { where: { tenantId }, orderBy: { id: "asc" } },
    },
    orderBy: { name: "asc" },
  });
  const totals =
    await db.$queryRaw`SELECT "supplyId",kind,sum(abs(delta)) AS qty,sum(abs(delta)*cost) AS value,bool_or(cost IS NULL) AS missing FROM "SupplyEvent" WHERE "tenantId"=${tenantId} AND "day">=${since} AND kind IN ('Consumo','Entrada','Salida','Merma') GROUP BY "supplyId",kind`;
  const openings =
    await db.$queryRaw`SELECT day,count(*)::int AS counted,count(*) FILTER (WHERE minimum IS NULL)::int AS unset,count(*) FILTER (WHERE balance<minimum)::int AS low, sum(greatest(minimum-balance,0)*cost) AS gap, bool_or(cost IS NULL OR minimum IS NULL) AS partial FROM "SupplyEvent" WHERE "tenantId"=${tenantId} AND day>=${since} AND kind='Apertura' GROUP BY day ORDER BY day DESC`;
  return { day, items, events, products, totals, openings };
}
async function record(
  tx: Tx,
  s: Supply,
  operator: string,
  kind: string,
  detail: string,
  delta: Prisma.Decimal,
  orderId?: string,
) {
  const day = businessDay(),
    balance = s.stock.plus(delta);
  await tx.supply.update({
    where: { id: s.id, tenantId: s.tenantId },
    data: {
      stock: balance,
      version: { increment: 1 },
      ...(kind === "Apertura" ? { openingDay: day, openingQty: balance } : {}),
    },
  });
  await tx.supplyEvent.create({
    data: {
      supplyId: s.id,
      tenantId: s.tenantId,
      operator,
      kind,
      detail,
      day,
      balance,
      delta,
      cost: s.unitCost,
      minimum: s.minimum,
      orderId,
    },
  });
}
export async function changeInventory(tx: Tx, a: Actor, raw: unknown) {
  allowed(a);
  const v = action.parse(raw),
    tenantId = a.tenantId;
  if (v.type !== "opening")
    requireThat(a.role === "ADMIN", "Solo administración", 403);
  const operator = (
    await tx.user.findFirstOrThrow({ where: { id: a.id, tenantId } })
  ).name;
  if (v.type === "new") {
    requireThat(
      !(await tx.supply.findFirst({
        where: { tenantId, name: { equals: v.name, mode: "insensitive" } },
      })),
      "Ya existe el insumo",
      409,
    );
    await tx.supply.create({ data: { tenantId, name: v.name, unit: v.unit } });
    return { ok: true };
  }
  const all = await tx.supply.findMany({ where: { tenantId } });
  const get = (id: string, version?: number) => {
    const s = all.find((i) => i.id === id);
    requireThat(s, "Insumo no encontrado", 404);
    requireThat(
      version === undefined || version === s.version,
      "Existencias modificadas. Actualiza antes de guardar.",
      409,
    );
    return s;
  };
  if (v.type === "recipe") {
    const p = await tx.product.findFirst({
      where: { tenantId, id: v.productId },
      include: { formula: { where: { tenantId } } },
    });
    requireThat(p, "Producto no encontrado", 404);
    requireThat(
      JSON.stringify(p.formula.map((i) => i.id).sort()) ===
        JSON.stringify(v.previous.sort()),
      "La receta cambió. Actualiza antes de guardar.",
      409,
    );
    const seen = new Set<string>();
    for (const part of v.parts) {
      get(part.supplyId);
      const key = part.supplyId + "|" + part.variant.toLowerCase();
      requireThat(!seen.has(key), "Insumo duplicado para la misma opción");
      seen.add(key);
    }
    await tx.ingredient.deleteMany({ where: { tenantId, productId: p.id } });
    if (v.parts.length)
      await tx.ingredient.createMany({
        data: v.parts.map((part) => ({ ...part, productId: p.id, tenantId })),
      });
  } else if (v.type === "move") {
    const s = get(v.id, v.version);
    requireThat(
      v.kind === "Ajuste" || v.qty > 0,
      "La cantidad debe ser positiva",
    );
    const delta =
      v.kind === "Ajuste"
        ? new D(v.qty).minus(s.stock)
        : new D(v.kind === "Entrada" ? v.qty : -v.qty);
    await record(tx, s, operator, v.kind, v.detail, delta);
  } else {
    requireThat(
      new Set(v.rows.map((r) => r.id)).size === v.rows.length,
      "Insumo repetido",
    );
    if (v.type === "opening") {
      requireThat(
        v.day === businessDay(),
        "Cambió el día. Actualiza la página.",
        409,
      );
      for (const r of v.rows) {
        const s = get(r.id, r.version);
        requireThat(s.openingDay !== v.day, "Apertura ya confirmada", 409);
        await record(
          tx,
          s,
          operator,
          "Apertura",
          "Conteo físico",
          new D(r.qty).minus(s.stock),
        );
      }
    } else
      for (const r of v.rows) {
        const s = get(r.id, r.version);
        if (r.unit !== s.unit)
          requireThat(
            !s.openingDay &&
              s.stock.isZero() &&
              !(await tx.ingredient.count({
                where: { tenantId, supplyId: s.id },
              })) &&
              !(await tx.supplyEvent.count({
                where: {
                  tenantId,
                  supplyId: s.id,
                  kind: { not: "Configuración" },
                },
              })),
            "Unidad en uso. Crea un insumo nuevo.",
          );
        const updated = await tx.supply.update({
          where: { id: s.id, tenantId },
          data: { unit: r.unit, minimum: r.minimum, unitCost: r.unitCost },
        });
        await record(
          tx,
          updated,
          operator,
          "Configuración",
          "Mínimo y costo por " + r.unit,
          new D(0),
        );
      }
  }
  return { ok: true };
}
export async function consumeRecipe(
  tx: Tx,
  a: Actor,
  orderId: string,
  folio: number,
) {
  const tenantId = a.tenantId;
  const lines = await tx.orderItem.findMany({
    where: { orderId, order: { tenantId } },
    select: { productId: true, quantity: true, note: true },
  });
  const parts = await tx.ingredient.findMany({
    where: {
      tenantId,
      productId: { in: lines.map((l) => l.productId) },
      supply: { tenantId },
    },
    include: { supply: true },
  });
  if (!parts.length) return;
  const usage = new Map<string, { s: Supply; qty: Prisma.Decimal }>();
  for (const line of lines) {
    const option = line.note
      .split(" · ")[0]
      .match(/^(?:Sabor|Preparación): (.+)$/i)?.[1]
      ?.trim()
      .toLowerCase();
    for (const part of parts) {
      if (
        part.productId !== line.productId ||
        (part.variant && part.variant.toLowerCase() !== option)
      )
        continue;
      const prev = usage.get(part.supplyId);
      usage.set(part.supplyId, {
        s: part.supply,
        qty: part.qty.mul(line.quantity).plus(prev?.qty ?? 0),
      });
    }
  }
  const operator = (
    await tx.user.findFirstOrThrow({ where: { tenantId, id: a.id } })
  ).name;
  for (const { s, qty } of usage.values())
    await record(
      tx,
      s,
      operator,
      "Consumo",
      "Folio " + folio,
      qty.negated(),
      orderId,
    );
}
