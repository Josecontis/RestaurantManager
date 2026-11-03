import { query } from "./db.js";

// Pickup and delivery times: today only, in Italian time, within today's opening hours
export const TIME_ZONE = "Europe/Rome";
const SLOT_MINUTES = 15;

// Dishes a single slot accepts: the share of the pizzas per hour set by the admin
export const slotCapacity = async (db = { query }) => {
  const { rows } = await db.query(
    `SELECT FLOOR(pizzas_per_hour * $1 / 60.0)::int AS capacity FROM settings`,
    [SLOT_MINUTES]
  );
  return rows[0].capacity;
};

// Slots that can still take an order of this type with this many dishes.
// Each slot takes its share of the pizzas per hour (pickup and delivery), and the
// whole clock hour takes the pizzas per hour counting also the orders at the table,
// which use the kitchen at the time they arrive.
// A delivery slot is free while it has fewer deliveries than drivers on duty.
// The first slot is at least the notice set by the admin from now; on a closing day
// there is none. Cancelled orders free their place.
// db is the transaction client when the result is used to accept an order.
export const availableSlots = async (orderType, dishes, db = { query }) => {
  const { rows } = await db.query(
    `SELECT slot AS time, to_char(slot AT TIME ZONE $1, 'HH24:MI') AS label
     FROM opening_hours, settings,
       generate_series(
         (date_trunc('day', now() AT TIME ZONE $1) + opening_hours.first_slot) AT TIME ZONE $1,
         (date_trunc('day', now() AT TIME ZONE $1) + opening_hours.last_slot) AT TIME ZONE $1,
         make_interval(mins => $2)
       ) AS slot
     WHERE opening_hours.weekday = EXTRACT(ISODOW FROM now() AT TIME ZONE $1)
       AND opening_hours.is_open
       AND NOT EXISTS (
         SELECT 1 FROM closures
         WHERE (now() AT TIME ZONE $1)::date BETWEEN closures.first_day AND closures.last_day
       )
       AND slot >= now() + make_interval(mins => settings.min_notice_minutes)
       AND (
         SELECT COALESCE(SUM(order_items.quantity), 0)
         FROM orders JOIN order_items ON order_items.order_id = orders.id
         WHERE orders.scheduled_at = slot AND orders.status <> 'annullato'
       ) + $3 <= FLOOR(settings.pizzas_per_hour * $2 / 60.0)
       AND (
         SELECT COALESCE(SUM(order_items.quantity), 0)
         FROM orders JOIN order_items ON order_items.order_id = orders.id
         WHERE COALESCE(orders.scheduled_at, orders.created_at) >= date_trunc('hour', slot)
           AND COALESCE(orders.scheduled_at, orders.created_at) < date_trunc('hour', slot) + interval '1 hour'
           AND orders.status <> 'annullato'
       ) + $3 <= settings.pizzas_per_hour
       AND (
         $4 <> 'consegna' OR (
           SELECT COUNT(*) FROM orders
           WHERE orders.scheduled_at = slot AND orders.order_type = 'consegna'
             AND orders.status <> 'annullato'
         ) < (SELECT COUNT(*) FROM drivers WHERE drivers.is_active)
       )
     ORDER BY slot`,
    [TIME_ZONE, SLOT_MINUTES, dishes, orderType]
  );
  return rows;
};

// The closing period that includes today, in Italian time, or null
export const todayClosure = async () => {
  const { rows } = await query(
    `SELECT reason FROM closures
     WHERE (now() AT TIME ZONE $1)::date BETWEEN first_day AND last_day
     ORDER BY first_day
     LIMIT 1`,
    [TIME_ZONE]
  );
  return rows[0] || null;
};
