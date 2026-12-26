"use client";
import { useEffect, useState } from "react";
import { api, errorText } from "./client";
import "./inventory.css";

type Stock = {
  id: string;
  name: string;
  stock: string;
  unit: string;
  unitCost: string | null;
  minimum: string | null;
  openingDay: string | null;
  openingQty: string | null;
  version: number;
};
type Part = { supplyId: string; qty: string; variant: string };
type Product = {
  id: string;
  name: string;
  price: number;
  description: string;
  formula: (Part & { id: string })[];
};
type EventRow = {
  id: string;
  supplyId: string;
  kind: string;
  operator: string;
  at: string;
  delta: string;
  balance: string;
  detail: string;
  cost: string | null;
  minimum: string | null;
};
type Data = {
  day: string;
  items: Stock[];
  products: Product[];
  events: EventRow[];
  openings: {
    day: string;
    counted: number;
    unset: number;
    low: number;
    gap: string | null;
    partial: boolean;
  }[];
  totals: {
    supplyId: string;
    kind: string;
    qty: string;
    value: string | null;
    missing: boolean;
  }[];
};
type Save = (payload: unknown) => Promise<void>;
const money = (v: number) =>
  v.toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const num = (v: string | number) =>
  Number(v).toLocaleString("es-MX", { maximumFractionDigits: 4 });
const lack = (s: Stock) => Math.max(0, Number(s.minimum) - Number(s.stock));
const valid = (v: string) => v.trim() !== "" && Number.isFinite(+v) && +v >= 0;
const tabs = ["Apertura", "Movimientos", "Insumos", "Recetas", "Reportes BI"];
function field(
  label: string,
  value: string,
  change: (v: string) => void,
  step = "0.001",
) {
  return (
    <input
      aria-label={label}
      type="number"
      inputMode="decimal"
      min="0"
      step={step}
      placeholder="Sin capturar"
      value={value}
      onChange={(e) => change(e.target.value)}
    />
  );
}
export function Inventory({
  admin,
  branch,
  initial = 0,
}: {
  admin: boolean;
  branch: string;
  initial?: number;
}) {
  const [data, setData] = useState<Data>(),
    [tab, setTab] = useState(initial),
    [lastProduct, remember] = useState(""),
    [days, setDays] = useState(7),
    [msg, message] = useState(""),
    [err, error] = useState(""),
    [busy, lock] = useState(false),
    [reload, refresh] = useState(0);
  useEffect(() => {
    let ignore = false;
    lock(true);
    error("");
    api<Data>("inventory?days=" + days)
      .then((d) => {
        if (!ignore) setData(d);
      })
      .catch((e) => {
        if (!ignore) error(errorText(e));
      })
      .finally(() => {
        if (!ignore) lock(false);
      });
    return () => {
      ignore = true;
    };
  }, [days, reload]);
  const save: Save = async (body) => {
    if (busy) return;
    lock(true);
    message("");
    error("");
    try {
      await api("inventory", body);
      message("Guardado en " + branch);
      setData(undefined);
      refresh((i) => i + 1);
    } catch (e) {
      error(errorText(e));
      lock(false);
    }
  };
  const items = data?.items || [],
    pending = items.filter((s) => s.openingDay !== data?.day),
    short = items.filter(
      (s) => s.openingDay && s.minimum !== null && lack(s) > 0,
    ),
    missing = items.filter((s) => s.minimum === null);
  return (
    <section className="inv">
      <header>
        <div>
          <small>
            {branch} · {data?.day} · CDMX
          </small>
          <h1>Inventario</h1>
        </div>
        <button
          disabled={busy}
          onClick={() => {
            message("");
            setData(undefined);
            refresh((i) => i + 1);
          }}
        >
          Actualizar
        </button>
      </header>
      <nav>
        {tabs.map((t, i) =>
          admin || i === 0 ? (
            <button
              key={t}
              disabled={busy}
              aria-pressed={tab === i}
              onClick={() => {
                if (i !== 4 && days !== 7) {
                  setData(undefined);
                  setDays(7);
                }
                setTab(i);
                message("");
                error("");
              }}
            >
              {t}
            </button>
          ) : null,
        )}
      </nav>
      {busy && <p role="status">Procesando…</p>}
      {msg && <p role="status">{msg}</p>}
      {err && <p role="alert">{err}</p>}
      {data && (
        <fieldset disabled={busy} key={tab + "-" + reload}>
          <div className="inv-kpis">
            {[
              ["Insumos", items.length],
              ["Sin conteo hoy", pending.length],
              ["Bajo mínimo", short.length],
              ["Sin mínimo", missing.length],
            ].map(([title, value]) => (
              <div key={title}>
                <small>{title}</small>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          {tab === 0 && items.length > 0 && (
            <p role="status">
              {pending.length
                ? "Apertura pendiente de conteo"
                : missing.length
                  ? "Conteo completo. Faltan mínimos por configurar."
                  : short.length
                    ? "Revisa faltantes antes de abrir."
                    : "Conteo completo y mínimos cubiertos."}
            </p>
          )}
          {!items.length && (
            <p>
              {admin
                ? "Agrega tu primer insumo en Insumos."
                : "Pide a administración que registre los insumos."}
            </p>
          )}
          {tab === 0 && <Opening data={data} save={save} />}
          {tab === 1 && admin && <Movements data={data} save={save} />}
          {tab === 2 && admin && <Settings data={data} save={save} />}
          {tab === 3 && admin && (
            <Recipes
              data={data}
              save={save}
              last={lastProduct}
              remember={remember}
            />
          )}
          {tab === 4 && admin && (
            <BI
              data={data}
              days={days}
              change={(n) => {
                setData(undefined);
                setDays(n);
              }}
            />
          )}
        </fieldset>
      )}
    </section>
  );
}
function Opening({ data: { items, day }, save }: { data: Data; save: Save }) {
  const [values, set] = useState<Record<string, string>>({});
  const rows = items
    .filter((i) => valid(values[i.id] ?? ""))
    .map((i) => ({ id: i.id, version: i.version, qty: Number(values[i.id]) }));
  return (
    <>
      <h2>Conteo de apertura</h2>
      <p>
        Registra lo que tienes físicamente. Cada conteo confirmado sustituye el
        saldo de ese insumo una vez al día. Deja en blanco los pendientes.
      </p>
      <div className="inv-scroll">
        <table>
          <thead>
            <tr>
              <th>Insumo</th>
              <th>Mínimo</th>
              <th>Existencia</th>
              <th>Conteo de hoy</th>
              <th>Faltante</th>
            </tr>
          </thead>
          <tbody>
            {items.map((s) => {
              const val = values[s.id] ?? "",
                qty = valid(val) ? +val : +s.stock,
                need = Math.max(0, Number(s.minimum) - qty);
              return (
                <tr key={s.id}>
                  <th>
                    {s.name} <small>({s.unit})</small>
                  </th>
                  <td>{s.minimum === null ? "Pendiente" : num(s.minimum)}</td>
                  <td>{num(s.stock)}</td>
                  <td>
                    {s.openingDay === day
                      ? "✓ " + num(s.openingQty!)
                      : field("Conteo de " + s.name, val, (v) =>
                          set({ ...values, [s.id]: v }),
                        )}
                  </td>
                  <td>
                    {s.minimum === null ? (
                      "Sin definir"
                    ) : !s.openingDay && !valid(val) ? (
                      "Por contar"
                    ) : need > 0 ? (
                      <b className="inv-low">
                        {num(need)} {s.unit}
                      </b>
                    ) : valid(val) || s.openingDay === day ? (
                      "Cubierto"
                    ) : (
                      "Por contar"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <button
        className="inv-go"
        disabled={!rows.length}
        onClick={() => {
          if (
            confirm(
              "¿Confirmar " +
                rows.length +
                " conteos? Se actualizarán las existencias de hoy.",
            )
          )
            void save({ type: "opening", day, rows });
        }}
      >
        Confirmar conteo ({rows.length})
      </button>
    </>
  );
}
function unit(v: string, onChange: (v: string) => void, label: string) {
  return (
    <select
      aria-label={label}
      value={v}
      onChange={(e) => onChange(e.target.value)}
    >
      {["pza", "g", "kg", "ml", "L", "paquete"].map((s) => (
        <option key={s}>{s}</option>
      ))}
    </select>
  );
}
function Settings({ data: { items }, save }: { data: Data; save: Save }) {
  const [name, n] = useState(""),
    [u, setUnit] = useState("pza"),
    [draft, set] = useState(
      items.map((s) => ({
        ...s,
        minimum: s.minimum ?? "",
        unitCost: s.unitCost ?? "",
      })),
    );
  const changed = draft.filter(
    (s, i) =>
      s.minimum !== (items[i].minimum ?? "") ||
      s.unitCost !== (items[i].unitCost ?? "") ||
      s.unit !== items[i].unit,
  );
  return (
    <>
      <h2>Mínimos y costos</h2>
      <p>
        Usa la misma unidad en conteos y recetas. Si un litro cuesta $30,
        registra $0.03 por ml. La unidad se fija al iniciar movimientos o usar
        el insumo en una receta.
      </p>
      <div className="inv-scroll">
        <table>
          <thead>
            <tr>
              <th>Insumo</th>
              <th>Unidad</th>
              <th>Mínimo diario</th>
              <th>Costo unitario MXN</th>
              <th>Costo del mínimo</th>
            </tr>
          </thead>
          <tbody>
            {draft.map((s, i) => {
              const update = (patch: Partial<typeof s>) =>
                set(draft.map((r, j) => (j === i ? { ...r, ...patch } : r)));
              return (
                <tr key={s.id}>
                  <th>{s.name}</th>
                  <td>
                    {unit(
                      s.unit,
                      (v) => update({ unit: v }),
                      "Unidad de " + s.name,
                    )}
                  </td>
                  <td>
                    {field("Mínimo de " + s.name, s.minimum, (v) =>
                      update({ minimum: v }),
                    )}
                  </td>
                  <td>
                    {field(
                      "Costo de " + s.name,
                      s.unitCost,
                      (v) => update({ unitCost: v }),
                      "0.0001",
                    )}
                  </td>
                  <td>
                    {valid(s.minimum) && valid(s.unitCost)
                      ? money(+s.minimum * +s.unitCost)
                      : "Pendiente"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <button
        className="inv-go"
        disabled={
          !changed.length ||
          changed.some(
            (i) =>
              (i.minimum !== "" && !valid(i.minimum)) ||
              (i.unitCost !== "" && !valid(i.unitCost)),
          )
        }
        onClick={() =>
          void save({
            type: "settings",
            rows: changed.map((s) => ({
              id: s.id,
              version: s.version,
              minimum: s.minimum === "" ? null : +s.minimum,
              unitCost: s.unitCost === "" ? null : +s.unitCost,
              unit: s.unit,
            })),
          })
        }
      >
        Guardar mínimos y costos
      </button>
      <h2>Nuevo insumo</h2>
      <div className="inv-row">
        <input
          placeholder="Nombre del insumo"
          aria-label="Nombre del insumo"
          maxLength={90}
          value={name}
          onChange={(e) => n(e.target.value)}
        />
        {unit(u, setUnit, "Unidad nueva")}
        <button
          disabled={!name.trim() || !!changed.length}
          onClick={() => void save({ type: "new", name, unit: u })}
        >
          Agregar insumo
        </button>
      </div>
    </>
  );
}
function Movements({
  data: { items, events },
  save,
}: {
  data: Data;
  save: Save;
}) {
  const [id, pick] = useState(items[0]?.id),
    [kind, k] = useState("Entrada"),
    [qty, q] = useState(""),
    [detail, set] = useState("");
  const s = items.find((i) => i.id === id);
  return (
    <>
      <h2>Registrar movimiento</h2>
      {s && (
        <>
          <div className="inv-row">
            <label>
              Insumo
              <select
                value={id}
                onChange={(e) => {
                  pick(e.target.value);
                  q("");
                }}
              >
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Movimiento
              <select
                value={kind}
                onChange={(e) => {
                  k(e.target.value);
                  q("");
                }}
              >
                {["Entrada", "Merma", "Salida", "Ajuste"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              {kind === "Ajuste" ? "Saldo final" : "Cantidad"} ({s.unit})
              {field("Cantidad", qty, q)}
            </label>
            <label>
              Motivo
              <input
                maxLength={90}
                value={detail}
                onChange={(e) => set(e.target.value)}
                placeholder="Ej. compra de hoy"
              />
            </label>
          </div>
          <p>
            Saldo actual: {num(s.stock)} {s.unit}. El ajuste sustituye el saldo.
          </p>
          <button
            className="inv-go"
            disabled={
              !valid(qty) || (+qty === 0 && kind !== "Ajuste") || !detail.trim()
            }
            onClick={() =>
              void save({
                type: "move",
                id,
                version: s.version,
                kind,
                qty: +qty,
                detail,
              })
            }
          >
            Registrar {kind.toLowerCase()}
          </button>
        </>
      )}
      <h2>Últimos movimientos · 7 días</h2>
      <div className="inv-scroll">
        <table>
          <thead>
            <tr>
              {[
                "Fecha",
                "Insumo",
                "Tipo",
                "Cambio",
                "Saldo",
                "Motivo",
                "Responsable",
              ].map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {events.map((e) => (
              <tr key={e.id}>
                <td>
                  {new Date(e.at).toLocaleString("es-MX", {
                    timeZone: "America/Mexico_City",
                  })}
                </td>
                <th>{items.find((i) => i.id === e.supplyId)?.name}</th>
                <td>{e.kind}</td>
                <td>{num(e.delta)}</td>
                <td>{num(e.balance)}</td>
                <td>{e.detail}</td>
                <td>{e.operator}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
function variants(product: Product) {
  if (product.name.includes("frío o frappé")) return ["Frío", "Frappé"];
  if (product.name.includes("Turín o Turín"))
    return ["Turín clásico", "Turín semiamargo"];
  return (product.description.split("Sabores: ")[1] || "")
    .replace(/\.$/, "")
    .split(/, | y /)
    .filter(Boolean)
    .map((v) => v.charAt(0).toUpperCase() + v.slice(1));
}
function Recipes({
  data: { products, items },
  last,
  remember,
  save,
}: {
  data: Data;
  save: Save;
  last: string;
  remember: (id: string) => void;
}) {
  const selected = products.find((p) => p.id === last) ?? products[0];
  const [id, set] = useState(selected?.id),
    [parts, edit] = useState<Part[]>(selected?.formula || []),
    [variant, choose] = useState("");
  const p = products.find((i) => i.id === id);
  if (!p || !items.length)
    return <p>Registra productos e insumos para empezar.</p>;
  const opts = variants(p),
    active = parts.filter((i) => !i.variant || i.variant === variant);
  const known =
    active.length > 0 &&
    active.every(
      (i) =>
        valid(i.qty) &&
        items.find((s) => s.id === i.supplyId)?.unitCost != null,
    );
  const total = active.reduce(
    (a, i) =>
      a +
      Number(items.find((s) => s.id === i.supplyId)?.unitCost) * Number(i.qty),
    0,
  );
  function update(index: number, patch: Partial<Part>) {
    edit(parts.map((x, j) => (index === j ? { ...x, ...patch } : x)));
  }
  return (
    <>
      <h2>Receta por presentación</h2>
      <p>
        {products.filter((p) => p.formula.length > 0).length} de{" "}
        {products.length} presentaciones con receta. Al marcar un pedido listo
        se descuenta la base más los ingredientes de la opción seleccionada.
        Cancelar después no repone el consumo.
      </p>
      <label>
        Producto
        <select
          aria-label="Producto"
          value={id}
          onChange={(e) => {
            const next = products.find((x) => x.id === e.target.value)!;
            set(next.id);
            remember(next.id);
            edit(next.formula);
            choose("");
          }}
        >
          {products.map((x) => (
            <option key={x.id} value={x.id}>
              {x.formula.length ? "✓ " : ""}
              {x.name}
            </option>
          ))}
        </select>
      </label>
      {parts.map((i, j) => (
        <div key={j} className="inv-row inv-part">
          <label>
            Insumo
            <select
              value={i.supplyId}
              onChange={(e) => update(j, { supplyId: e.target.value, qty: "" })}
            >
              {items.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Cantidad ({items.find((x) => x.id === i.supplyId)?.unit})
            {field("Cantidad por bebida", i.qty, (v) => update(j, { qty: v }))}
          </label>
          <label>
            Usar en
            <select
              value={i.variant}
              onChange={(e) => update(j, { variant: e.target.value })}
            >
              <option value="">Base · siempre</option>
              {opts.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </label>
          <button onClick={() => edit(parts.filter((_, k) => k !== j))}>
            Quitar
          </button>
        </div>
      ))}
      <div className="inv-row">
        <button
          onClick={() =>
            edit([...parts, { supplyId: items[0].id, qty: "", variant: "" }])
          }
        >
          + Ingrediente
        </button>
        <button
          className="inv-go"
          disabled={
            (!parts.length && !p.formula.length) ||
            parts.some((i) => !valid(i.qty) || +i.qty <= 0)
          }
          onClick={() => {
            if (
              !parts.length &&
              !confirm(
                "¿Quitar la receta? Se detendrá el descuento de insumos para esta presentación.",
              )
            )
              return;
            void save({
              type: "recipe",
              productId: id,
              previous: p.formula.map((r) => r.id),
              parts: parts.map((i) => ({ ...i, qty: +i.qty })),
            });
          }}
        >
          Guardar receta
        </button>
      </div>
      <h2>Costo de insumos por bebida</h2>
      {opts.length > 0 && (
        <label>
          Calcular para
          <select value={variant} onChange={(e) => choose(e.target.value)}>
            <option value="">Solo base</option>
            {opts.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </label>
      )}
      <p>
        Precio {money(p.price / 100)} ·{" "}
        {known
          ? "Costo " +
            money(total) +
            " · Diferencia " +
            money(p.price / 100 - total)
          : "Faltan ingredientes o costos"}
      </p>
    </>
  );
}
function BI({
  data: { items, products, totals, openings },
  days,
  change,
}: {
  data: Data;
  days: number;
  change: (n: number) => void;
}) {
  const rows = items
    .map((s) => ({
      ...s,
      need: s.minimum === null || !s.openingDay ? null : lack(s),
      use: totals.find((t) => t.kind === "Consumo" && t.supplyId === s.id),
    }))
    .sort(
      (a, b) =>
        Number(b.need! > 0) - Number(a.need! > 0) ||
        Number(b.use?.value || 0) - Number(a.use?.value || 0),
    );
  const cost = (kind: string) =>
    totals
      .filter((t) => t.kind === kind)
      .reduce((n, t) => n + Number(t.value), 0);
  const max = Math.max(1, ...rows.map((r) => Number(r.use?.value || 0)));
  const valuation = rows.reduce(
    (n, r) => n + Math.max(0, +r.stock) * Number(r.unitCost),
    0,
  );
  const buy = rows.reduce((n, r) => n + Number(r.need) * Number(r.unitCost), 0);
  const missing = rows.filter(
    (s) => s.unitCost === null || s.minimum === null || !s.openingDay,
  ).length;
  const coverage = products.filter((p) => p.formula.length).length;
  return (
    <>
      <header>
        <h2>Reportes BI · Inventario</h2>
        <select
          aria-label="Periodo"
          value={days}
          onChange={(e) => change(+e.target.value)}
        >
          <option value="1">Hoy</option>
          <option value="7">Últimos 7 días</option>
          <option value="30">Últimos 30 días</option>
        </select>
      </header>
      <p>
        Existencias y reposición al momento. El periodo aplica a consumos,
        entradas y mermas.
      </p>
      {(missing > 0 || totals.some((t) => t.missing)) && (
        <p className="inv-low">
          Cifras parciales. {missing} insumos sin costo, mínimo o primer conteo.
          Los importes excluyen costos desconocidos.
        </p>
      )}
      <div className="inv-kpis">
        {[
          ["Existencias", valuation],
          ["Para reponer", buy],
          ["Consumo", cost("Consumo")],
          ["Merma", cost("Merma")],
          ["Entradas", cost("Entrada")],
          ["Salidas manuales", cost("Salida")],
        ].map(([title, v]) => (
          <div key={title}>
            <small>{title}</small>
            <strong>{money(Number(v))}</strong>
          </div>
        ))}
      </div>
      <p>
        Recetas registradas: {coverage} de {products.length}. El consumo
        automático solo considera recetas configuradas al preparar el pedido.
      </p>
      <h2>Reposición y consumo por insumo</h2>
      <div className="inv-scroll">
        <table>
          <thead>
            <tr>
              {[
                "Insumo",
                "Saldo",
                "Faltan",
                "Reponer MXN",
                "Consumido",
                "Consumo MXN",
              ].map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id}>
                <th>
                  {s.name} ({s.unit})
                </th>
                <td>{num(s.stock)}</td>
                <td className={s.need ? "inv-low" : ""}>
                  {s.need === null ? "—" : num(s.need)}
                </td>
                <td>
                  {s.unitCost === null || s.need === null
                    ? "—"
                    : money(s.need * +s.unitCost)}
                </td>
                <td>{num(s.use?.qty || 0)}</td>
                <td>
                  {s.use?.missing ? "Parcial · " : ""}
                  {money(Number(s.use?.value || 0))}
                  <div className="inv-bar">
                    <div
                      style={{
                        width: (100 * Number(s.use?.value || 0)) / max + "%",
                      }}
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2>Historial de aperturas</h2>
      <p>
        Compara el conteo inicial con el mínimo y costo vigentes ese día. Solo
        incluye insumos contados.
      </p>
      {openings.length === 0 ? (
        <p>Sin conteos en el periodo.</p>
      ) : (
        <div className="inv-scroll">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Contados</th>
                <th>Sin mínimo</th>
                <th>Bajo mínimo</th>
                <th>Reposición estimada</th>
              </tr>
            </thead>
            <tbody>
              {openings.map((o) => (
                <tr key={o.day}>
                  <th>{o.day}</th>
                  <td>{o.counted}</td>
                  <td>{o.unset}</td>
                  <td>{o.low}</td>
                  <td>
                    {o.partial ? "Parcial · " : ""}
                    {o.gap === null ? "—" : money(Number(o.gap))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
