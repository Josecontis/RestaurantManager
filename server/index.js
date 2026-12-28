import cors from "cors";
import express from "express";
import {
  STAFF_ROLES,
  clearLoginFailures,
  createSession,
  deleteOtherSessions,
  deleteSession,
  findTablet,
  hashPassword,
  hashSecret,
  loginLockMinutes,
  newSecret,
  recordLoginFailure,
  requireAdmin,
  requireStaff,
  verifyPassword,
} from "./auth.js";
import { query, setupDatabase, transaction } from "./db.js";
import {
  deliveryQuote,
  deliverySettings,
  isDeliveryAvailable,
  isInItaly,
} from "./delivery.js";
import {
  IMAGE_TYPES,
  imageUrl,
  isImage,
  saveImage,
} from "./images.js";
import {
  TIME_ZONE,
  availableSlots,
  slotCapacity,
  todayClosure,
} from "./slots.js";

const PORT = process.env.PORT || 4000;
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim());

const ORDER_TYPES = ["sul_posto", "ritiro", "consegna"];
const ORDER_STATUSES = [
  "nuovo",
  "in_preparazione",
  "pronto",
  "completato",
  "annullato",
];
// How the customer pays a pickup or a delivery; at the table it is paid at the till
const PAYMENT_METHODS = ["contanti", "carta"];
const MAX_ITEMS = 50;
const MAX_QUANTITY = 50;
const MAX_EXTRAS_PER_DISH = 10;
const MAX_EXTRAS_PER_CATEGORY = 20;
const MAX_TABLE = 999;
const MAX_ID = 2147483647;

// The 14 allergens that EU law (Reg. 1169/2011) asks to declare, in the law's order.
// Saved in a dish as text, like "Glutine, Latte".
const ALLERGENS = [
  "Glutine",
  "Crostacei",
  "Uova",
  "Pesce",
  "Arachidi",
  "Soia",
  "Latte",
  "Frutta a guscio",
  "Sedano",
  "Senape",
  "Sesamo",
  "Solfiti",
  "Lupini",
  "Molluschi",
];

// Errors whose message is shown to the user
class RequestError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const text = (value, min, max) =>
  typeof value === "string" &&
  value.trim().length >= min &&
  value.trim().length <= max
    ? value.trim()
    : null;

const integer = (value, min, max) =>
  Number.isInteger(value) && value >= min && value <= max ? value : null;

// Also with decimals, like kilometres and euro
const decimal = (value, min, max) =>
  Number.isFinite(value) && value >= min && value <= max ? value : null;

// Italian mobile (3xx) or landline (0xx) number, with or without +39.
// Saved as digits only, so the same number always looks the same.
const phone = (value) => {
  if (typeof value !== "string") {
    return null;
  }
  const digits = value.replace(/[\s./-]/g, "").replace(/^(\+|00)39/, "");
  return /^(3[0-9]{8,9}|0[0-9]{5,10})$/.test(digits) ? digits : null;
};

// "HH:MM" in 24-hour format
const timeOfDay = (value) =>
  typeof value === "string" && /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(value)
    ? value
    : null;

// "YYYY-MM-DD" of a real day
const calendarDay = (value) =>
  typeof value === "string" &&
  /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) &&
  !isNaN(new Date(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
    ? value
    : null;

// Today in Italian time, as "YYYY-MM-DD"
const today = () =>
  new Date().toLocaleDateString("sv-SE", { timeZone: TIME_ZONE });

// The end of the messages that send the customer to the phone
const callUs = (phone) =>
  phone ? `chiama la pizzeria al ${phone}` : "chiama la pizzeria";

const acceptedPayments = (settings) =>
  PAYMENT_METHODS.filter((method) =>
    method === "contanti" ? settings.acceptsCash : settings.acceptsCard
  );

const app = express();
// Proxies between the internet and the server (Render has some): with the right number
// req.ip is the visitor's address, used to lock the admin login. 0 on the PC.
app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS) || 0);
app.use(cors({ origin: ALLOWED_ORIGINS }));
app.use(express.json({ limit: "20kb" }));

// Also wakes up the database, used by the app while the server starts
app.get("/api/health", async (req, res) => {
  await query("SELECT 1");
  res.json({ status: "ok" });
});

// A subquery and not a JOIN, which would repeat the dishes of the category
const CATEGORY_EXTRAS = `COALESCE(
         (SELECT json_agg(json_build_object(
            'id', extras.id,
            'name', extras.name,
            'price', extras.price
          ) ORDER BY extras.id)
          FROM extras WHERE extras.category_id = categories.id),
         '[]'
       ) AS extras`;

// Categories with at least one visible dish, each with its visible dishes and its extras
app.get("/api/menu", async (req, res) => {
  const { rows } = await query(
    `SELECT categories.id, categories.name,
       json_agg(json_build_object(
         'id', dishes.id,
         'name', dishes.name,
         'description', dishes.description,
         'price', dishes.price,
         'allergens', dishes.allergens,
         'ingredients', dishes.ingredients,
         'imageUrl', dishes.image_url
       ) ORDER BY dishes.id) AS dishes,
       ${CATEGORY_EXTRAS}
     FROM categories
     JOIN dishes ON dishes.category_id = categories.id AND dishes.is_visible
     GROUP BY categories.id
     ORDER BY categories.position`
  );
  res.json(rows);
});

const dishCount = (items) =>
  items.reduce((sum, item) => sum + item.quantity, 0);

// Free pickup or delivery times for an order with this many dishes
app.get("/api/slots", async (req, res) => {
  const orderType = ["ritiro", "consegna"].includes(req.query.type)
    ? req.query.type
    : null;
  const dishes = integer(Number(req.query.dishes), 1, MAX_ITEMS * MAX_QUANTITY);
  if (!orderType || !dishes) {
    throw new RequestError("Richiesta non valida");
  }
  const closure = await todayClosure();
  res.json({
    slots: await availableSlots(orderType, dishes),
    maxDishes: await slotCapacity(),
    // { reason } when today is a closing day
    closure,
  });
});

// Extras of a dish in the order: none when missing, null when not valid
const readExtraIds = (value = []) =>
  Array.isArray(value) &&
  value.length <= MAX_EXTRAS_PER_DISH &&
  new Set(value).size === value.length &&
  value.every((id) => integer(id, 1, MAX_ID))
    ? value
    : null;

const readOrder = async (req) => {
  const body = req.body || {};
  const order = {
    orderType: ORDER_TYPES.includes(body.orderType) ? body.orderType : null,
    tabletId: null,
    tableNumber: null,
    customerName: null,
    customerPhone: null,
    customerAddress: null,
    customerLat: null,
    customerLon: null,
    scheduledAt: null,
    paymentMethod: null,
    notes: null,
  };
  if (!order.orderType) {
    throw new RequestError("Tipo di ordine non valido");
  }
  // Optional for every order type: a blank note is saved as no note
  const notes = text(body.notes ?? "", 0, 200);
  if (notes === null) {
    throw new RequestError("Le note possono avere al massimo 200 caratteri");
  }
  order.notes = notes || null;
  if (
    !Array.isArray(body.items) ||
    body.items.length === 0 ||
    body.items.length > MAX_ITEMS
  ) {
    throw new RequestError("L'ordine è vuoto");
  }
  order.items = body.items.map((item) => ({
    dishId: integer(item?.dishId, 1, 2147483647),
    quantity: integer(item?.quantity, 1, MAX_QUANTITY),
    extraIds: readExtraIds(item?.extraIds),
  }));
  if (
    order.items.some(
      (item) => !item.dishId || !item.quantity || !item.extraIds
    )
  ) {
    throw new RequestError("Piatti dell'ordine non validi");
  }

  if (order.orderType === "sul_posto") {
    // A registered tablet always sends its own table
    const code = req.get("X-Tablet-Code");
    if (code) {
      const tablet = await findTablet(code);
      if (!tablet) {
        throw new RequestError(
          "Questo tablet non è più registrato: inserisci il numero del tavolo",
          401
        );
      }
      order.tabletId = tablet.id;
      order.tableNumber = tablet.table_number;
    } else {
      order.tableNumber = integer(body.tableNumber, 1, MAX_TABLE);
      if (!order.tableNumber) {
        throw new RequestError("Inserisci il numero del tavolo");
      }
    }
    return order;
  }

  order.customerName = text(body.customerName, 2, 100);
  if (!order.customerName) {
    throw new RequestError("Inserisci il nome");
  }
  order.customerPhone = phone(body.customerPhone);
  if (!order.customerPhone) {
    throw new RequestError("Inserisci un numero di telefono valido");
  }
  // Checked against the methods the restaurant accepts when the order is saved
  order.paymentMethod = PAYMENT_METHODS.includes(body.paymentMethod)
    ? body.paymentMethod
    : null;
  if (!order.paymentMethod) {
    throw new RequestError("Scegli come pagare");
  }
  if (order.orderType === "consegna") {
    order.customerAddress = text(body.customerAddress, 5, 200);
    if (!order.customerAddress) {
      throw new RequestError("Inserisci l'indirizzo di consegna");
    }
    // Coordinates of the address chosen among the suggestions
    if (!isInItaly(body.customerLat, body.customerLon)) {
      throw new RequestError("Scegli l'indirizzo dall'elenco dei suggerimenti");
    }
    order.customerLat = body.customerLat;
    order.customerLon = body.customerLon;
  }
  // Checked against the free slots when the order is saved
  order.scheduledAt =
    typeof body.scheduledAt === "string" ? new Date(body.scheduledAt) : null;
  if (!order.scheduledAt || isNaN(order.scheduledAt)) {
    throw new RequestError("Scegli l'orario");
  }
  return order;
};

// The total is always computed from the database prices
app.post("/api/orders", async (req, res) => {
  const order = await readOrder(req);
  const { rows: limits } = await query(
    `SELECT max_dishes_per_order AS "maxDishes",
       max_orders_per_phone AS "maxOrdersPerPhone",
       pizzeria_phone AS phone,
       accepts_cash AS "acceptsCash",
       accepts_card AS "acceptsCard"
     FROM settings`
  );
  if (
    order.paymentMethod &&
    !acceptedPayments(limits[0]).includes(order.paymentMethod)
  ) {
    throw new RequestError(
      "Questo metodo di pagamento non è accettato: scegline un altro"
    );
  }
  // A big table can always order: the limit is for pickup and delivery
  if (
    order.orderType !== "sul_posto" &&
    dishCount(order.items) > limits[0].maxDishes
  ) {
    throw new RequestError(
      `Puoi ordinare al massimo ${limits[0].maxDishes} pizze: per ordini più grandi ${callUs(limits[0].phone)}`
    );
  }
  const { rows: dishes } = await query(
    `SELECT id, name, price, category_id AS "categoryId"
     FROM dishes WHERE id = ANY($1::int[]) AND is_visible`,
    [order.items.map((item) => item.dishId)]
  );
  const prices = new Map(
    dishes.map((dish) => [dish.id, Math.round(Number(dish.price) * 100)])
  );
  if (order.items.some((item) => !prices.has(item.dishId))) {
    throw new RequestError("Alcuni piatti non sono più disponibili");
  }
  const categoryIds = new Map(dishes.map((dish) => [dish.id, dish.categoryId]));
  const { rows: extras } = await query(
    `SELECT id, category_id AS "categoryId", name, price::float8 AS price
     FROM extras WHERE id = ANY($1::int[])
     ORDER BY id`,
    [order.items.flatMap((item) => item.extraIds)]
  );
  for (const item of order.items) {
    item.extras = extras.filter(
      (extra) =>
        item.extraIds.includes(extra.id) &&
        extra.categoryId === categoryIds.get(item.dishId)
    );
    if (item.extras.length !== item.extraIds.length) {
      const { name } = dishes.find((dish) => dish.id === item.dishId);
      throw new RequestError(
        `Un'aggiunta di "${name}" non è più disponibile: togli il piatto dall'ordine e aggiungilo di nuovo`
      );
    }
    // Price of the dish with its extras
    item.unitCents = item.extras.reduce(
      (sum, extra) => sum + Math.round(extra.price * 100),
      prices.get(item.dishId)
    );
    if (item.unitCents < 0) {
      throw new RequestError(
        "Con queste aggiunte il prezzo di un piatto scende sotto zero: togline una"
      );
    }
  }
  const totalCents = order.items.reduce(
    (sum, item) => sum + item.unitCents * item.quantity,
    0
  );

  // Delivery: inside the zone, above the minimum order, plus the fee of its distance
  let delivery = { km: null, fee: 0 };
  if (order.orderType === "consegna") {
    const settings = await deliverySettings();
    if (!isDeliveryAvailable(settings)) {
      throw new RequestError("Le consegne non sono ancora disponibili");
    }
    delivery = deliveryQuote(settings, order.customerLat, order.customerLon);
    if (!delivery.isInZone) {
      throw new RequestError(
        `L'indirizzo è fuori dalla zona di consegna (${delivery.km} km, massimo ${settings.radiusKm} km)`
      );
    }
    if (totalCents < Math.round(settings.minOrder * 100)) {
      throw new RequestError(
        `Per la consegna l'ordine minimo è ${settings.minOrder.toFixed(2).replace(".", ",")} euro`
      );
    }
  }
  const deliveryCents = Math.round(delivery.fee * 100);
  // Only this customer receives the code; the database keeps its hash
  const trackCode = newSecret();

  const id = await transaction(async (client) => {
    if (order.scheduledAt) {
      // One order at a time, so two customers cannot take the last place in a slot
      await client.query("SELECT pg_advisory_xact_lock(1)");
      const slots = await availableSlots(
        order.orderType,
        dishCount(order.items),
        client
      );
      if (
        !slots.some(
          (slot) => slot.time.getTime() === order.scheduledAt.getTime()
        )
      ) {
        throw new RequestError(
          "L'orario scelto non è più disponibile, scegline un altro",
          409
        );
      }
    }
    if (order.customerPhone) {
      // Orders of today, in Italian time, with the same number; cancelled ones do not count
      const { rows: sameDay } = await client.query(
        `SELECT COUNT(*)::int AS count FROM orders
         WHERE customer_phone = $1 AND status <> 'annullato'
           AND created_at >= date_trunc('day', now() AT TIME ZONE $2) AT TIME ZONE $2`,
        [order.customerPhone, TIME_ZONE]
      );
      if (sameDay[0].count >= limits[0].maxOrdersPerPhone) {
        throw new RequestError(
          `Con questo numero sono già stati fatti troppi ordini oggi: per altri ordini ${callUs(limits[0].phone)}`,
          429
        );
      }
    }
    const { rows } = await client.query(
      `INSERT INTO orders (order_type, tablet_id, table_number, customer_name,
         customer_phone, customer_address, scheduled_at, total, customer_lat,
         customer_lon, delivery_km, delivery_fee, payment_method, notes,
         track_hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
       RETURNING id`,
      [
        order.orderType,
        order.tabletId,
        order.tableNumber,
        order.customerName,
        order.customerPhone,
        order.customerAddress,
        order.scheduledAt,
        (totalCents + deliveryCents) / 100,
        order.customerLat,
        order.customerLon,
        delivery.km,
        deliveryCents / 100,
        order.paymentMethod,
        order.notes,
        hashSecret(trackCode),
      ]
    );
    for (const item of order.items) {
      await client.query(
        `INSERT INTO order_items (order_id, dish_id, quantity, unit_price, extras)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          rows[0].id,
          item.dishId,
          item.quantity,
          item.unitCents / 100,
          JSON.stringify(item.extras.map(({ name, price }) => ({ name, price }))),
        ]
      );
    }
    return rows[0].id;
  });

  res.status(201).json({
    id,
    trackCode,
    orderType: order.orderType,
    tableNumber: order.tableNumber,
    scheduledAt: order.scheduledAt,
    deliveryFee: deliveryCents / 100,
    total: (totalCents + deliveryCents) / 100,
  });
});

// State of an order for the customer who sent it, with the code received then.
// Every wrong request gets the same answer, so nobody can learn which orders exist.
app.get("/api/orders/:id/status", async (req, res) => {
  const { rows } = await query(
    `SELECT id, order_type AS "orderType", status, scheduled_at AS "scheduledAt"
     FROM orders WHERE id = $1 AND track_hash = $2`,
    [
      integer(Number(req.params.id), 1, MAX_ID),
      hashSecret(req.get("X-Order-Code") || ""),
    ]
  );
  if (rows.length === 0) {
    throw new RequestError("Ordine non trovato", 404);
  }
  res.json(rows[0]);
});

// What the customer needs to know before choosing the delivery address
app.get("/api/delivery", async (req, res) => {
  const settings = await deliverySettings();
  res.json({
    isAvailable: isDeliveryAvailable(settings),
    center: isDeliveryAvailable(settings)
      ? { lat: settings.pizzeriaLat, lon: settings.pizzeriaLon }
      : null,
    radiusKm: settings.radiusKm,
    minOrder: settings.minOrder,
    fees: settings.fees,
  });
});

// Distance and fee for the address chosen by the customer
app.get("/api/delivery/quote", async (req, res) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  if (!isInItaly(lat, lon)) {
    throw new RequestError("Indirizzo non valido");
  }
  const settings = await deliverySettings();
  if (!isDeliveryAvailable(settings)) {
    throw new RequestError("Le consegne non sono ancora disponibili");
  }
  res.json(deliveryQuote(settings, lat, lon));
});

const brandSettings = async () => {
  const { rows } = await query(
    `SELECT restaurant_name AS name, accent_color AS "accentColor",
       logo_url AS "logoUrl"
     FROM settings`
  );
  return rows[0];
};

// Name, main color and logo of the restaurant, read by the app when it opens
app.get("/api/settings", async (req, res) => {
  res.json(await brandSettings());
});

// Photos are saved once and never change at the same address: browsers keep them
app.get("/api/images/:key", async (req, res) => {
  const { rows } = await query(
    "SELECT content_type, data FROM images WHERE key = $1",
    [req.params.key]
  );
  if (rows.length === 0) {
    throw new RequestError("Immagine non trovata", 404);
  }
  res.set({
    "Content-Type": rows[0].content_type,
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  });
  res.send(rows[0].data);
});

app.post("/api/admin/login", async (req, res) => {
  const lockMinutes = loginLockMinutes(req.ip);
  if (lockMinutes > 0) {
    throw new RequestError(
      `Troppe password sbagliate: riprova tra ${lockMinutes} minuti`,
      429
    );
  }
  const username = text(req.body?.username, 1, 100);
  const password =
    typeof req.body?.password === "string" ? req.body.password : "";
  const { rows } = username
    ? await query(
        "SELECT id, username, password_hash, role FROM admins WHERE username = $1",
        [username]
      )
    : { rows: [] };
  if (
    rows.length === 0 ||
    !(await verifyPassword(password, rows[0].password_hash))
  ) {
    recordLoginFailure(req.ip);
    throw new RequestError("Nome utente o password errati", 401);
  }
  // Only the admin: with a staff account the count would restart at every login,
  // and the admin password could be tried without end
  if (rows[0].role === "admin") {
    clearLoginFailures(req.ip);
  }
  const token = await createSession(rows[0].id);
  res.json({ token, username: rows[0].username, role: rows[0].role });
});

app.post("/api/admin/logout", requireStaff(...STAFF_ROLES), async (req, res) => {
  await deleteSession(req.adminToken);
  res.status(204).end();
});

// Same minimum as scripts/create-admin.js
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200;

// Wrong current passwords answer 400, because in the app 401 means session expired.
// They share the lock of the login: a stolen session cannot be used to guess it.
app.put("/api/admin/password", requireAdmin, async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (typeof currentPassword !== "string" || currentPassword === "") {
    throw new RequestError("Scrivi la password attuale");
  }
  // Not trimmed: spaces are part of a password, as in the login
  if (
    typeof newPassword !== "string" ||
    newPassword.length < MIN_PASSWORD ||
    newPassword.length > MAX_PASSWORD
  ) {
    throw new RequestError(
      `La nuova password deve avere da ${MIN_PASSWORD} a ${MAX_PASSWORD} caratteri`
    );
  }
  if (newPassword === currentPassword) {
    throw new RequestError("La nuova password deve essere diversa da quella attuale");
  }
  const { rows } = await query(
    "SELECT password_hash FROM admins WHERE id = $1",
    [req.admin.id]
  );
  const lockMinutes = loginLockMinutes(req.ip);
  if (lockMinutes > 0) {
    throw new RequestError(
      `Troppe password sbagliate: riprova tra ${lockMinutes} minuti`,
      429
    );
  }
  // Counted before the slow check, so many requests at once cannot get past the lock
  recordLoginFailure(req.ip);
  if (!(await verifyPassword(currentPassword, rows[0].password_hash))) {
    throw new RequestError("La password attuale non è corretta");
  }
  clearLoginFailures(req.ip);
  const passwordHash = await hashPassword(newPassword);
  await transaction(async (client) => {
    await client.query("UPDATE admins SET password_hash = $1 WHERE id = $2", [
      passwordHash,
      req.admin.id,
    ]);
    await deleteOtherSessions(client, req.admin.id, req.adminToken);
  });
  res.status(204).end();
});

// An order as the admin area shows it, with its dishes
const ORDER_FIELDS = `orders.id,
       orders.order_type AS "orderType",
       orders.status,
       orders.table_number AS "tableNumber",
       orders.customer_name AS "customerName",
       orders.customer_phone AS "customerPhone",
       orders.customer_address AS "customerAddress",
       orders.scheduled_at AS "scheduledAt",
       orders.driver_id AS "driverId",
       orders.customer_lat AS "customerLat",
       orders.customer_lon AS "customerLon",
       orders.delivery_km::float8 AS "deliveryKm",
       orders.delivery_fee::float8 AS "deliveryFee",
       orders.total::float8 AS total,
       orders.payment_method AS "paymentMethod",
       orders.notes,
       orders.created_at AS "createdAt",
       json_agg(json_build_object(
         'name', dishes.name,
         'quantity', order_items.quantity,
         'unitPrice', order_items.unit_price,
         'extras', order_items.extras
       ) ORDER BY order_items.id) AS items
     FROM orders
     JOIN order_items ON order_items.order_id = orders.id
     JOIN dishes ON dishes.id = order_items.dish_id`;

// Cash desk and riders work on one type of order, once the cook marked it as ready
const readyOrders = (orderType) => ({
  sees: `orders.order_type = '${orderType}'
    AND orders.status IN ('pronto', 'completato', 'annullato')`,
  changes: `orders.order_type = '${orderType}' AND orders.status = 'pronto'
    AND $1 IN ('completato', 'annullato')`,
});

// SQL conditions: the orders a role sees and the ones it can move to the status $1.
// They follow VIEWS in AdminOrders.js: a ready pickup or delivery leaves the kitchen.
// The cook receives every order, because all of them go through the kitchen.
const ROLE_ORDERS = {
  admin: { sees: "true", changes: "true" },
  cuoco: {
    sees: "true",
    changes: `orders.status <> 'completato' AND (orders.order_type = 'sul_posto'
      OR (orders.status <> 'pronto' AND $1 <> 'completato'))`,
  },
  cassa: readyOrders("ritiro"),
  rider: readyOrders("consegna"),
};

// Orders still to complete first, the most urgent on top (pickup or delivery time,
// arrival time for orders at the table); completed and cancelled orders below,
// the latest first
app.get("/api/admin/orders", requireStaff(...STAFF_ROLES), async (req, res) => {
  const { rows } = await query(
    `SELECT ${ORDER_FIELDS}
     WHERE ${ROLE_ORDERS[req.admin.role].sees}
     GROUP BY orders.id
     ORDER BY orders.status IN ('completato', 'annullato'),
       CASE WHEN orders.status NOT IN ('completato', 'annullato')
         THEN COALESCE(orders.scheduled_at, orders.created_at) END,
       COALESCE(orders.scheduled_at, orders.created_at) DESC,
       orders.id
     LIMIT 100`
  );
  res.json(rows);
});

// A cancelled order cannot change any more; a completed one cannot be cancelled
app.put("/api/admin/orders/:id/status", requireStaff(...STAFF_ROLES), async (req, res) => {
  const id = integer(Number(req.params.id), 1, 2147483647);
  if (!id || !ORDER_STATUSES.includes(req.body?.status)) {
    throw new RequestError("Richiesta non valida");
  }
  const { sees, changes } = ROLE_ORDERS[req.admin.role];
  const { rowCount } = await query(
    `UPDATE orders SET status = $1
     WHERE id = $2 AND status <> 'annullato'
       AND ($1 <> 'annullato' OR status <> 'completato')
       AND (${changes})`,
    [req.body.status, id]
  );
  if (rowCount === 0) {
    const { rows } = await query(
      `SELECT status, (${sees}) AS "isSeen" FROM orders WHERE id = $1`,
      [id]
    );
    if (rows.length === 0) {
      throw new RequestError("Ordine non trovato", 404);
    }
    // Already done, for example by a double tap: nothing to change
    if (
      rows[0].isSeen &&
      rows[0].status === req.body.status &&
      rows[0].status !== "annullato"
    ) {
      return res.status(204).end();
    }
    // An order of the role that is already closed gets the reason below instead
    const isClosed =
      rows[0].status === "annullato" ||
      (rows[0].status === "completato" && req.body.status === "annullato");
    if (!rows[0].isSeen || !isClosed) {
      throw new RequestError(
        "Il tuo accesso non permette questa modifica all'ordine",
        403
      );
    }
    throw new RequestError(
      rows[0].status === "annullato"
        ? "Questo ordine è stato annullato"
        : "Un ordine completato non si può annullare",
      409
    );
  }
  res.status(204).end();
});

// A driver takes one delivery per slot
app.put("/api/admin/orders/:id/driver", requireStaff("rider"), async (req, res) => {
  const id = integer(Number(req.params.id), 1, 2147483647);
  // null takes the driver off the delivery
  const driverId = req.body?.driverId;
  if (!id || (driverId !== null && !integer(driverId, 1, 2147483647))) {
    throw new RequestError("Richiesta non valida");
  }
  const { rows: orders } = await query(
    "SELECT scheduled_at, status FROM orders WHERE id = $1 AND order_type = 'consegna'",
    [id]
  );
  if (orders.length === 0) {
    throw new RequestError("Consegna non trovata", 404);
  }
  if (req.admin.role === "rider" && orders[0].status !== "pronto") {
    throw new RequestError(
      "Il tuo accesso permette di scegliere il driver solo per le consegne pronte",
      403
    );
  }
  if (driverId) {
    const { rows: drivers } = await query(
      "SELECT 1 FROM drivers WHERE id = $1",
      [driverId]
    );
    if (drivers.length === 0) {
      throw new RequestError("Driver non trovato", 404);
    }
    const { rows: busy } = await query(
      `SELECT 1 FROM orders
       WHERE driver_id = $1 AND id <> $2 AND scheduled_at = $3
         AND status <> 'annullato'`,
      [driverId, id, orders[0].scheduled_at]
    );
    if (busy.length !== 0) {
      throw new RequestError(
        "Questo driver ha già una consegna allo stesso orario",
        409
      );
    }
  }
  await query("UPDATE orders SET driver_id = $1 WHERE id = $2", [driverId, id]);
  res.status(204).end();
});

const openingHours = async () => {
  const { rows } = await query(
    `SELECT weekday, is_open AS "isOpen",
       to_char(first_slot, 'HH24:MI') AS "firstSlot",
       to_char(last_slot, 'HH24:MI') AS "lastSlot"
     FROM opening_hours
     ORDER BY weekday`
  );
  return rows;
};

app.get("/api/admin/opening-hours", requireAdmin, async (req, res) => {
  res.json(await openingHours());
});

// The whole week is saved at once
app.put("/api/admin/opening-hours", requireAdmin, async (req, res) => {
  const days = Array.isArray(req.body) ? req.body : [];
  const week = days.map((day) => ({
    weekday: integer(day?.weekday, 1, 7),
    isOpen: typeof day?.isOpen === "boolean" ? day.isOpen : null,
    firstSlot: timeOfDay(day?.firstSlot),
    lastSlot: timeOfDay(day?.lastSlot),
  }));
  if (
    week.length !== 7 ||
    new Set(week.map((day) => day.weekday)).size !== 7 ||
    week.some(
      (day) =>
        !day.weekday || day.isOpen === null || !day.firstSlot || !day.lastSlot
    )
  ) {
    throw new RequestError("Orari non validi");
  }
  if (week.some((day) => day.firstSlot > day.lastSlot)) {
    throw new RequestError(
      "L'ultima fascia non può essere prima della prima fascia"
    );
  }
  await transaction(async (client) => {
    for (const day of week) {
      await client.query(
        `UPDATE opening_hours
         SET is_open = $2, first_slot = $3, last_slot = $4
         WHERE weekday = $1`,
        [day.weekday, day.isOpen, day.firstSlot, day.lastSlot]
      );
    }
  });
  res.json(await openingHours());
});

app.get("/api/admin/delivery", requireAdmin, async (req, res) => {
  res.json(await deliverySettings());
});

// The pizzeria address is saved with the contacts, in the Locale section
app.put("/api/admin/delivery", requireAdmin, async (req, res) => {
  const body = req.body || {};
  const radiusKm = decimal(body.radiusKm, 0.5, 50);
  const minOrder = decimal(body.minOrder, 0, 500);
  const fees = Array.isArray(body.fees)
    ? body.fees.map((band) => ({
        upToKm: decimal(band?.upToKm, 0.5, 50),
        fee: decimal(band?.fee, 0, 50),
      }))
    : [];
  if (radiusKm === null) {
    throw new RequestError("Il raggio va da 0,5 a 50 km");
  }
  if (minOrder === null) {
    throw new RequestError("L'ordine minimo va da 0 a 500 euro");
  }
  if (
    fees.length === 0 ||
    fees.length > 6 ||
    fees.some((band) => band.upToKm === null || band.fee === null)
  ) {
    throw new RequestError(
      "Fasce di costo non valide: da 1 a 6 fasce, km da 0,5 a 50, costo da 0 a 50 euro"
    );
  }
  if (fees.some((band, index) => index > 0 && band.upToKm <= fees[index - 1].upToKm)) {
    throw new RequestError("Le fasce di costo vanno messe dalla più vicina alla più lontana");
  }
  await query(
    `UPDATE settings SET delivery_radius_km = $1, delivery_min_order = $2,
       delivery_fees = $3`,
    [radiusKm, minOrder, JSON.stringify(fees)]
  );
  res.json(await deliverySettings());
});

app.put("/api/admin/brand", requireAdmin, async (req, res) => {
  const name = text(req.body?.name, 2, 60);
  const accentColor =
    typeof req.body?.accentColor === "string" &&
    /^#[0-9a-f]{6}$/.test(req.body.accentColor)
      ? req.body.accentColor
      : null;
  if (!name) {
    throw new RequestError("Il nome va da 2 a 60 caratteri");
  }
  if (!accentColor) {
    throw new RequestError("Colore non valido");
  }
  await query("UPDATE settings SET restaurant_name = $1, accent_color = $2", [
    name,
    accentColor,
  ]);
  res.json(await brandSettings());
});

// "logo" or "dish-<id>"
const imageKey = (value) =>
  /^(logo|dish-[1-9][0-9]{0,8})$/.test(value) ? value : null;

// The body is the image itself, already made smaller by the browser
app.put(
  "/api/admin/images/:key",
  requireAdmin,
  express.raw({ type: IMAGE_TYPES, limit: "1mb" }),
  async (req, res) => {
    const key = imageKey(req.params.key);
    const contentType = (req.get("Content-Type") || "").split(";")[0].trim();
    if (!key) {
      throw new RequestError("Immagine non valida");
    }
    if (!isImage(contentType, req.body)) {
      throw new RequestError("Carica una foto JPEG, PNG o WebP");
    }
    const url = imageUrl(key);
    await transaction(async (client) => {
      if (key === "logo") {
        await client.query("UPDATE settings SET logo_url = $1", [url]);
      } else {
        const { rowCount } = await client.query(
          "UPDATE dishes SET image_url = $1 WHERE id = $2",
          [url, Number(key.slice(5))]
        );
        if (rowCount === 0) {
          throw new RequestError("Piatto non trovato", 404);
        }
      }
      await saveImage(client, key, contentType, req.body);
    });
    res.json({ url });
  }
);

// A dish without photo goes back to the pizza drawn in CSS
app.delete("/api/admin/images/:key", requireAdmin, async (req, res) => {
  const key = imageKey(req.params.key);
  if (!key) {
    throw new RequestError("Immagine non valida");
  }
  await transaction(async (client) => {
    if (key === "logo") {
      await client.query("UPDATE settings SET logo_url = NULL");
    } else {
      await client.query("UPDATE dishes SET image_url = NULL WHERE id = $1", [
        Number(key.slice(5)),
      ]);
    }
    await client.query("DELETE FROM images WHERE key = $1", [key]);
  });
  res.status(204).end();
});

// Postgres error codes
const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";

// Every category, also the empty ones, and every dish, also the hidden ones
app.get("/api/admin/menu", requireAdmin, async (req, res) => {
  const { rows: categories } = await query(
    `SELECT categories.id, categories.name,
       COUNT(dishes.id)::int AS "dishCount",
       ${CATEGORY_EXTRAS}
     FROM categories
     LEFT JOIN dishes ON dishes.category_id = categories.id
     GROUP BY categories.id
     ORDER BY categories.position, categories.id`
  );
  const { rows: dishes } = await query(
    `SELECT id, category_id AS "categoryId", name, description,
       price::float8 AS price, allergens, ingredients,
       image_url AS "imageUrl", is_visible AS "isVisible"
     FROM dishes
     ORDER BY id`
  );
  res.json({
    categories,
    dishes: dishes.map((dish) => ({
      ...dish,
      allergens: dish.allergens
        .split(",")
        .map((allergen) => allergen.trim())
        .filter(Boolean),
    })),
    allergens: ALLERGENS,
  });
});

const categoryName = (body) => {
  const name = text(body?.name, 2, 40);
  if (!name) {
    throw new RequestError("Il nome della categoria va da 2 a 40 caratteri");
  }
  return name;
};

// "Pizze" and "pizze" would be two tabs with the same name
const checkCategoryName = async (name, id = 0) => {
  const { rows } = await query(
    "SELECT 1 FROM categories WHERE lower(name) = lower($1) AND id <> $2",
    [name, id]
  );
  if (rows.length !== 0) {
    throw new RequestError("Esiste già una categoria con questo nome", 409);
  }
};

const sameCategoryName = (error) => {
  if (error.code === UNIQUE_VIOLATION) {
    throw new RequestError("Esiste già una categoria con questo nome", 409);
  }
  throw error;
};

// A new category goes last
app.post("/api/admin/categories", requireAdmin, async (req, res) => {
  const name = categoryName(req.body);
  await checkCategoryName(name);
  const { rows } = await query(
    `INSERT INTO categories (name, position)
     VALUES ($1, (SELECT COALESCE(MAX(position), 0) + 1 FROM categories))
     RETURNING id`,
    [name]
  ).catch(sameCategoryName);
  res.status(201).json({ id: rows[0].id, name });
});

// The ids of all the categories in the new order: it is the order of the menu tabs
app.put("/api/admin/categories/order", requireAdmin, async (req, res) => {
  const ids = Array.isArray(req.body?.ids)
    ? req.body.ids.map((id) => integer(id, 1, MAX_ID))
    : [];
  const { rows } = await query("SELECT id FROM categories");
  if (
    ids.length !== rows.length ||
    new Set(ids).size !== ids.length ||
    rows.some((row) => !ids.includes(row.id))
  ) {
    throw new RequestError(
      "Le categorie sono cambiate nel frattempo: ricarica la pagina",
      409
    );
  }
  await transaction(async (client) => {
    for (const [index, id] of ids.entries()) {
      await client.query("UPDATE categories SET position = $1 WHERE id = $2", [
        index + 1,
        id,
      ]);
    }
  });
  res.status(204).end();
});

app.put("/api/admin/categories/:id", requireAdmin, async (req, res) => {
  const id = integer(Number(req.params.id), 1, MAX_ID);
  if (!id) {
    throw new RequestError("Categoria non valida");
  }
  const name = categoryName(req.body);
  await checkCategoryName(name, id);
  const { rowCount } = await query(
    "UPDATE categories SET name = $1 WHERE id = $2",
    [name, id]
  ).catch(sameCategoryName);
  if (rowCount === 0) {
    throw new RequestError("Categoria non trovata", 404);
  }
  res.status(204).end();
});

// Only an empty category: its dishes, also the hidden ones, go elsewhere first
app.delete("/api/admin/categories/:id", requireAdmin, async (req, res) => {
  const id = integer(Number(req.params.id), 1, MAX_ID);
  if (!id) {
    throw new RequestError("Categoria non valida");
  }
  const notEmpty = () => {
    throw new RequestError(
      "La categoria ha ancora dei piatti, anche nascosti: spostali in un'altra categoria o eliminali prima",
      409
    );
  };
  const { rows } = await query(
    "SELECT 1 FROM dishes WHERE category_id = $1 LIMIT 1",
    [id]
  );
  if (rows.length !== 0) {
    notEmpty();
  }
  await query("DELETE FROM categories WHERE id = $1", [id]).catch((error) =>
    // A dish added in the meantime
    error.code === FOREIGN_KEY_VIOLATION ? notEmpty() : Promise.reject(error)
  );
  res.status(204).end();
});

// Name and price of an extra; the price is negative when the dish costs less
const readExtra = (body) => {
  const name = text(body?.name, 2, 40);
  if (!name) {
    throw new RequestError("Il nome dell'aggiunta va da 2 a 40 caratteri");
  }
  const price = decimal(body?.price, -50, 50);
  if (price === null || Math.abs(price * 100 - Math.round(price * 100)) > 1e-6) {
    throw new RequestError(
      "Il prezzo dell'aggiunta va da -50 a 50 euro, al massimo con i centesimi"
    );
  }
  return { name, price: Math.round(price * 100) / 100 };
};

// "Baby" and "baby" in the same category would look like the same extra
const extraError = (error) => {
  if (error.code === UNIQUE_VIOLATION) {
    throw new RequestError(
      "In questa categoria c'è già un'aggiunta con questo nome",
      409
    );
  }
  if (error.code === FOREIGN_KEY_VIOLATION) {
    throw new RequestError("Categoria non trovata", 404);
  }
  throw error;
};

app.post("/api/admin/categories/:id/extras", requireAdmin, async (req, res) => {
  const categoryId = integer(Number(req.params.id), 1, MAX_ID);
  if (!categoryId) {
    throw new RequestError("Categoria non valida");
  }
  const extra = readExtra(req.body);
  const { rows } = await query(
    `INSERT INTO extras (category_id, name, price)
     SELECT $1::int, $2::text, $3::numeric
     WHERE (SELECT COUNT(*) FROM extras WHERE category_id = $1::int) < $4::int
     RETURNING id`,
    [categoryId, extra.name, extra.price, MAX_EXTRAS_PER_CATEGORY]
  ).catch(extraError);
  if (rows.length === 0) {
    throw new RequestError(
      `Una categoria può avere al massimo ${MAX_EXTRAS_PER_CATEGORY} aggiunte`,
      409
    );
  }
  res.status(201).json({ id: rows[0].id, ...extra });
});

app.put("/api/admin/extras/:id", requireAdmin, async (req, res) => {
  const id = integer(Number(req.params.id), 1, MAX_ID);
  if (!id) {
    throw new RequestError("Aggiunta non valida");
  }
  const extra = readExtra(req.body);
  const { rowCount } = await query(
    "UPDATE extras SET name = $1, price = $2 WHERE id = $3",
    [extra.name, extra.price, id]
  ).catch(extraError);
  if (rowCount === 0) {
    throw new RequestError("Aggiunta non trovata", 404);
  }
  res.status(204).end();
});

app.delete("/api/admin/extras/:id", requireAdmin, async (req, res) => {
  const id = integer(Number(req.params.id), 1, MAX_ID);
  if (!id) {
    throw new RequestError("Aggiunta non valida");
  }
  await query("DELETE FROM extras WHERE id = $1", [id]);
  res.status(204).end();
});

// Name, category, price, description, ingredients, allergens and visibility of a dish
const readDish = (body = {}) => {
  const name = text(body.name, 2, 60);
  if (!name) {
    throw new RequestError("Il nome del piatto va da 2 a 60 caratteri");
  }
  const categoryId = integer(body.categoryId, 1, MAX_ID);
  if (!categoryId) {
    throw new RequestError("Scegli la categoria");
  }
  const price = decimal(body.price, 0.1, 500);
  if (price === null || Math.abs(price * 100 - Math.round(price * 100)) > 1e-6) {
    throw new RequestError("Il prezzo va da 0,10 a 500 euro, al massimo con i centesimi");
  }
  const description =
    typeof body.description === "string" ? body.description.trim() : null;
  if (description === null || description.length > 300) {
    throw new RequestError("La descrizione può avere al massimo 300 caratteri");
  }
  // "pomodoro,mozzarella , basilico" -> "pomodoro, mozzarella, basilico"
  const ingredients =
    typeof body.ingredients === "string"
      ? body.ingredients
          .split(",")
          .map((ingredient) => ingredient.trim())
          .filter(Boolean)
          .join(", ")
      : null;
  if (ingredients === null || ingredients.length > 500) {
    throw new RequestError("Gli ingredienti possono avere al massimo 500 caratteri");
  }
  if (
    !Array.isArray(body.allergens) ||
    body.allergens.some((allergen) => !ALLERGENS.includes(allergen))
  ) {
    throw new RequestError("Allergeni non validi");
  }
  if (typeof body.isVisible !== "boolean") {
    throw new RequestError("Richiesta non valida");
  }
  return {
    name,
    categoryId,
    price: Math.round(price * 100) / 100,
    description,
    ingredients: ingredients || null,
    allergens: ALLERGENS.filter((allergen) => body.allergens.includes(allergen)).join(", "),
    isVisible: body.isVisible,
  };
};

// The category exists and has no other dish with the same name
const checkDish = async (dish, id = 0) => {
  const { rows: categories } = await query(
    "SELECT 1 FROM categories WHERE id = $1",
    [dish.categoryId]
  );
  if (categories.length === 0) {
    throw new RequestError("Categoria non trovata", 404);
  }
  const { rows: sameName } = await query(
    `SELECT 1 FROM dishes
     WHERE category_id = $1 AND lower(name) = lower($2) AND id <> $3`,
    [dish.categoryId, dish.name, id]
  );
  if (sameName.length !== 0) {
    throw new RequestError(
      "In questa categoria c'è già un piatto con questo nome",
      409
    );
  }
};

const dishValues = (dish) => [
  dish.categoryId,
  dish.name,
  dish.description,
  dish.price,
  dish.allergens,
  dish.ingredients,
  dish.isVisible,
];

// The photo is sent afterwards, with the id of the new dish
app.post("/api/admin/dishes", requireAdmin, async (req, res) => {
  const dish = readDish(req.body);
  await checkDish(dish);
  const { rows } = await query(
    `INSERT INTO dishes (category_id, name, description, price, allergens,
       ingredients, is_visible)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id`,
    dishValues(dish)
  );
  res.status(201).json({ id: rows[0].id });
});

// Past orders keep the price they were paid with, but show the new name
app.put("/api/admin/dishes/:id", requireAdmin, async (req, res) => {
  const id = integer(Number(req.params.id), 1, MAX_ID);
  if (!id) {
    throw new RequestError("Piatto non valido");
  }
  const dish = readDish(req.body);
  await checkDish(dish, id);
  const { rowCount } = await query(
    `UPDATE dishes SET category_id = $1, name = $2, description = $3,
       price = $4, allergens = $5, ingredients = $6, is_visible = $7
     WHERE id = $8`,
    [...dishValues(dish), id]
  );
  if (rowCount === 0) {
    throw new RequestError("Piatto non trovato", 404);
  }
  res.status(204).end();
});

// Shows or hides a dish in the customers' menu
app.patch("/api/admin/dishes/:id", requireAdmin, async (req, res) => {
  const id = integer(Number(req.params.id), 1, MAX_ID);
  if (!id || typeof req.body?.isVisible !== "boolean") {
    throw new RequestError("Richiesta non valida");
  }
  const { rowCount } = await query(
    "UPDATE dishes SET is_visible = $1 WHERE id = $2",
    [req.body.isVisible, id]
  );
  if (rowCount === 0) {
    throw new RequestError("Piatto non trovato", 404);
  }
  res.status(204).end();
});

// Only a dish never ordered: past orders show the name of their dishes
app.delete("/api/admin/dishes/:id", requireAdmin, async (req, res) => {
  const id = integer(Number(req.params.id), 1, MAX_ID);
  if (!id) {
    throw new RequestError("Piatto non valido");
  }
  const ordered = () => {
    throw new RequestError(
      "Questo piatto è in ordini già fatti e non si può eliminare: togli la spunta \"Visibile nel menu dei clienti\", così resta solo nell'area admin",
      409
    );
  };
  await transaction(async (client) => {
    const { rows } = await client.query(
      "SELECT 1 FROM order_items WHERE dish_id = $1 LIMIT 1",
      [id]
    );
    if (rows.length !== 0) {
      ordered();
    }
    await client.query("DELETE FROM dishes WHERE id = $1", [id]);
    await client.query("DELETE FROM images WHERE key = $1", [`dish-${id}`]);
  }).catch((error) =>
    // An order arrived in the meantime
    error.code === FOREIGN_KEY_VIOLATION ? ordered() : Promise.reject(error)
  );
  res.status(204).end();
});

const kitchenSettings = async () => {
  const { rows } = await query(
    `SELECT pizzas_per_hour AS "pizzasPerHour",
       max_dishes_per_order AS "maxDishesPerOrder",
       max_orders_per_phone AS "maxOrdersPerPhone",
       min_notice_minutes AS "minNoticeMinutes"
     FROM settings`
  );
  return rows[0];
};

app.get("/api/admin/kitchen", requireAdmin, async (req, res) => {
  res.json(await kitchenSettings());
});

app.put("/api/admin/kitchen", requireAdmin, async (req, res) => {
  const pizzasPerHour = integer(req.body?.pizzasPerHour, 4, 400);
  const maxDishesPerOrder = integer(req.body?.maxDishesPerOrder, 1, 100);
  const maxOrdersPerPhone = integer(req.body?.maxOrdersPerPhone, 1, 50);
  const minNoticeMinutes = integer(req.body?.minNoticeMinutes, 0, 240);
  if (!pizzasPerHour) {
    throw new RequestError("Le pizze all'ora vanno da 4 a 400");
  }
  if (!maxDishesPerOrder) {
    throw new RequestError("Le pizze per ordine vanno da 1 a 100");
  }
  if (!maxOrdersPerPhone) {
    throw new RequestError("Gli ordini al giorno per telefono vanno da 1 a 50");
  }
  if (minNoticeMinutes === null) {
    throw new RequestError("Il preavviso va da 0 a 240 minuti");
  }
  await query(
    `UPDATE settings SET pizzas_per_hour = $1, max_dishes_per_order = $2,
       max_orders_per_phone = $3, min_notice_minutes = $4`,
    [pizzasPerHour, maxDishesPerOrder, maxOrdersPerPhone, minNoticeMinutes]
  );
  res.json(await kitchenSettings());
});

// Phone, address and payments of the restaurant
const placeSettings = async () => {
  const { rows } = await query(
    `SELECT pizzeria_phone AS phone,
       pizzeria_address AS address,
       pizzeria_lat AS lat,
       pizzeria_lon AS lon,
       accepts_cash AS "acceptsCash",
       accepts_card AS "acceptsCard"
     FROM settings`
  );
  return rows[0];
};

// Closing periods not over yet, the nearest first
const upcomingClosures = async () => {
  const { rows } = await query(
    `SELECT id, to_char(first_day, 'YYYY-MM-DD') AS "firstDay",
       to_char(last_day, 'YYYY-MM-DD') AS "lastDay", reason
     FROM closures
     WHERE last_day >= $1::date
     ORDER BY first_day, id`,
    [today()]
  );
  return rows;
};

// What the customers read in the "Info" window and in the cart
app.get("/api/info", async (req, res) => {
  const place = await placeSettings();
  res.json({
    phone: place.phone,
    address: place.address,
    openingHours: await openingHours(),
    closures: (await upcomingClosures()).slice(0, 5),
    paymentMethods: acceptedPayments(place),
  });
});

app.get("/api/admin/place", requireAdmin, async (req, res) => {
  res.json(await placeSettings());
});

// The address comes from the suggestions, like the customers' ones: it is also the
// centre of the delivery zone. Without address the deliveries stop.
app.put("/api/admin/place", requireAdmin, async (req, res) => {
  const body = req.body || {};
  const pizzeriaPhone =
    typeof body.phone === "string" && body.phone.trim() === ""
      ? null
      : phone(body.phone);
  if (pizzeriaPhone === null && body.phone?.trim()) {
    throw new RequestError(
      "Numero non valido: scrivi un cellulare o un fisso italiano"
    );
  }
  const address =
    typeof body.address === "string" && body.address.trim() === ""
      ? null
      : text(body.address, 5, 200);
  if (address === null && body.address?.trim()) {
    throw new RequestError("L'indirizzo va da 5 a 200 caratteri");
  }
  if (address && !isInItaly(body.lat, body.lon)) {
    throw new RequestError("Scegli l'indirizzo della pizzeria dai suggerimenti");
  }
  if (
    typeof body.acceptsCash !== "boolean" ||
    typeof body.acceptsCard !== "boolean"
  ) {
    throw new RequestError("Richiesta non valida");
  }
  if (!body.acceptsCash && !body.acceptsCard) {
    throw new RequestError("Scegli almeno un metodo di pagamento");
  }
  await query(
    `UPDATE settings SET pizzeria_phone = $1, pizzeria_address = $2,
       pizzeria_lat = $3, pizzeria_lon = $4, accepts_cash = $5, accepts_card = $6`,
    [
      pizzeriaPhone,
      address,
      address ? body.lat : null,
      address ? body.lon : null,
      body.acceptsCash,
      body.acceptsCard,
    ]
  );
  res.json(await placeSettings());
});

app.get("/api/admin/closures", requireAdmin, async (req, res) => {
  res.json(await upcomingClosures());
});

// One day is a period with the same first and last day
app.post("/api/admin/closures", requireAdmin, async (req, res) => {
  const firstDay = calendarDay(req.body?.firstDay);
  const lastDay = calendarDay(req.body?.lastDay);
  const reason =
    typeof req.body?.reason === "string" ? req.body.reason.trim() : null;
  if (!firstDay || !lastDay) {
    throw new RequestError("Scegli il primo e l'ultimo giorno di chiusura");
  }
  if (firstDay > lastDay) {
    throw new RequestError("L'ultimo giorno non può essere prima del primo");
  }
  if (lastDay < today()) {
    throw new RequestError("Il periodo è già passato");
  }
  if (reason === null || reason.length > 60) {
    throw new RequestError("Il motivo può avere al massimo 60 caratteri");
  }
  await query(
    "INSERT INTO closures (first_day, last_day, reason) VALUES ($1, $2, $3)",
    [firstDay, lastDay, reason]
  );
  res.status(201).json(await upcomingClosures());
});

app.delete("/api/admin/closures/:id", requireAdmin, async (req, res) => {
  const id = integer(Number(req.params.id), 1, MAX_ID);
  if (!id) {
    throw new RequestError("Chiusura non valida");
  }
  await query("DELETE FROM closures WHERE id = $1", [id]);
  res.status(204).end();
});

// Every order of a day, in Italian time: the pickup or delivery day, or the arrival
// day for the orders at the table. The totals are added up by the admin page.
app.get("/api/admin/takings", requireAdmin, async (req, res) => {
  const day = calendarDay(req.query.day);
  if (!day) {
    throw new RequestError("Giorno non valido");
  }
  const { rows } = await query(
    `SELECT ${ORDER_FIELDS}
     WHERE (COALESCE(orders.scheduled_at, orders.created_at) AT TIME ZONE $1)::date = $2::date
     GROUP BY orders.id
     ORDER BY COALESCE(orders.scheduled_at, orders.created_at), orders.id`,
    [TIME_ZONE, day]
  );
  res.json(rows);
});

app.get("/api/admin/drivers", requireStaff(...STAFF_ROLES), async (req, res) => {
  const { rows } = await query(
    `SELECT id, name, is_active AS "isActive"
     FROM drivers
     ORDER BY name, id`
  );
  res.json(rows);
});

app.post("/api/admin/drivers", requireAdmin, async (req, res) => {
  const name = text(req.body?.name, 2, 60);
  if (!name) {
    throw new RequestError("Inserisci il nome del driver");
  }
  const { rows } = await query(
    `INSERT INTO drivers (name) VALUES ($1)
     RETURNING id, name, is_active AS "isActive"`,
    [name]
  );
  res.status(201).json(rows[0]);
});

// Drivers on duty decide how many deliveries each slot accepts
app.patch("/api/admin/drivers/:id", requireAdmin, async (req, res) => {
  const id = integer(Number(req.params.id), 1, 2147483647);
  if (!id || typeof req.body?.isActive !== "boolean") {
    throw new RequestError("Richiesta non valida");
  }
  await query("UPDATE drivers SET is_active = $1 WHERE id = $2", [
    req.body.isActive,
    id,
  ]);
  res.status(204).end();
});

app.delete("/api/admin/drivers/:id", requireAdmin, async (req, res) => {
  const id = integer(Number(req.params.id), 1, 2147483647);
  if (!id) {
    throw new RequestError("Driver non valido");
  }
  await query("DELETE FROM drivers WHERE id = $1", [id]);
  res.status(204).end();
});

app.get("/api/admin/tablets", requireAdmin, async (req, res) => {
  const { rows } = await query(
    `SELECT id, table_number AS "tableNumber", created_at AS "createdAt"
     FROM tablets
     ORDER BY table_number, id`
  );
  res.json(rows);
});

// The code is returned only once: the database keeps just its hash
app.post("/api/admin/tablets", requireAdmin, async (req, res) => {
  const tableNumber = integer(req.body?.tableNumber, 1, MAX_TABLE);
  if (!tableNumber) {
    throw new RequestError("Numero del tavolo non valido");
  }
  const code = newSecret();
  const { rows } = await query(
    "INSERT INTO tablets (table_number, code_hash) VALUES ($1, $2) RETURNING id",
    [tableNumber, hashSecret(code)]
  );
  res.status(201).json({ id: rows[0].id, tableNumber, code });
});

app.delete("/api/admin/tablets/:id", requireAdmin, async (req, res) => {
  const id = integer(Number(req.params.id), 1, 2147483647);
  if (!id) {
    throw new RequestError("Tablet non valido");
  }
  await query("DELETE FROM tablets WHERE id = $1", [id]);
  res.status(204).end();
});

// Accounts of cook, cash desk and riders. The admin accounts are out of these routes:
// they are created with the create-admin script.
app.get("/api/admin/accounts", requireAdmin, async (req, res) => {
  const { rows } = await query(
    `SELECT id, username, role
     FROM admins
     WHERE role <> 'admin'
     ORDER BY lower(username), id`
  );
  res.json(rows);
});

// Not trimmed: spaces are part of a password
const accountPassword = (value) => {
  if (
    typeof value !== "string" ||
    value.length < MIN_PASSWORD ||
    value.length > MAX_PASSWORD
  ) {
    throw new RequestError(
      `La password va da ${MIN_PASSWORD} a ${MAX_PASSWORD} caratteri`
    );
  }
  return value;
};

app.post("/api/admin/accounts", requireAdmin, async (req, res) => {
  const username = text(req.body?.username, 2, 40);
  if (!username) {
    throw new RequestError("Il nome utente va da 2 a 40 caratteri");
  }
  const password = accountPassword(req.body?.password);
  if (!STAFF_ROLES.includes(req.body?.role)) {
    throw new RequestError("Scegli la parte da vedere: cucina, cassa o rider");
  }
  const sameUsername = () => {
    throw new RequestError("Esiste già un accesso con questo nome utente", 409);
  };
  // "Mario" and "mario" would be too easy to confuse; the admin names count too
  const { rows: existing } = await query(
    "SELECT 1 FROM admins WHERE lower(username) = lower($1)",
    [username]
  );
  if (existing.length !== 0) {
    sameUsername();
  }
  const { rows } = await query(
    `INSERT INTO admins (username, password_hash, role) VALUES ($1, $2, $3)
     RETURNING id, username, role`,
    [username, await hashPassword(password), req.body.role]
  ).catch((error) =>
    // The same name saved in the meantime
    error.code === UNIQUE_VIOLATION ? sameUsername() : Promise.reject(error)
  );
  res.status(201).json(rows[0]);
});

// Who was logged in with the old password has to log in again
app.put("/api/admin/accounts/:id/password", requireAdmin, async (req, res) => {
  const id = integer(Number(req.params.id), 1, MAX_ID);
  if (!id) {
    throw new RequestError("Accesso non valido");
  }
  const passwordHash = await hashPassword(accountPassword(req.body?.password));
  await transaction(async (client) => {
    const { rowCount } = await client.query(
      "UPDATE admins SET password_hash = $1 WHERE id = $2 AND role <> 'admin'",
      [passwordHash, id]
    );
    if (rowCount === 0) {
      throw new RequestError("Accesso non trovato", 404);
    }
    await client.query("DELETE FROM admin_sessions WHERE admin_id = $1", [id]);
  });
  res.status(204).end();
});

// The open sessions of the account are deleted with it
app.delete("/api/admin/accounts/:id", requireAdmin, async (req, res) => {
  const id = integer(Number(req.params.id), 1, MAX_ID);
  if (!id) {
    throw new RequestError("Accesso non valido");
  }
  const { rowCount } = await query(
    "DELETE FROM admins WHERE id = $1 AND role <> 'admin'",
    [id]
  );
  if (rowCount === 0) {
    throw new RequestError("Accesso non trovato", 404);
  }
  res.status(204).end();
});

app.use((error, req, res, next) => {
  if (error instanceof RequestError) {
    return res.status(error.status).json({ error: error.message });
  }
  if (error.type === "entity.too.large") {
    return res.status(413).json({ error: "Il file è troppo grande" });
  }
  // Malformed or too large request bodies
  if (error.status >= 400 && error.status < 500) {
    return res.status(error.status).json({ error: "Richiesta non valida" });
  }
  console.error(error);
  res.status(500).json({ error: "Errore del server, riprova" });
});

await setupDatabase();
app.listen(PORT, () => console.log(`Server listening on port ${PORT}`));
