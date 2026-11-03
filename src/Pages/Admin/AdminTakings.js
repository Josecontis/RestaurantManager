import { useEffect, useState } from "react";
import {
  formatSlot,
  getTakings,
  orderTypeLabels,
  paymentLabels,
  todayInRome,
} from "../../api";
import { Button } from "../../Components/Button/Button";
import { ListRow } from "../../Components/ListRow/ListRow";
import { TextField } from "../../Components/TextField/TextField";
import { paymentText, statusLabel } from "./AdminOrders";
import { useAdminError } from "./useAdminError";

const formatPrice = (value) =>
  value.toLocaleString("it-IT", { style: "currency", currency: "EUR" });

const countLabel = (count) => (count === 1 ? "1 ordine" : `${count} ordini`);

// Number of orders and total in euro, added up in cents to avoid rounding errors
const sum = (orders) => ({
  count: orders.length,
  total:
    orders.reduce((cents, order) => cents + Math.round(order.total * 100), 0) /
    100,
});

// Pickup, delivery or arrival time of an order at the table
const orderTime = (order) =>
  formatSlot(order.scheduledAt || order.createdAt);

// Takings of one day: collected (completed orders), still to collect and cancelled,
// split by order type and by payment method, with the orders of that day
export const AdminTakings = ({ onUnauthorized }) => {
  const [day, setDay] = useState(todayInRome);
  const [orders, setOrders] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError, handleError] = useAdminError(onUnauthorized);

  useEffect(() => {
    if (!day) {
      return;
    }
    let isCurrent = true;
    setOrders(null);
    setError(null);
    getTakings(day)
      .then((result) => isCurrent && setOrders(result))
      .catch((loadError) => isCurrent && handleError(loadError));
    return () => {
      isCurrent = false;
    };
  }, [day, attempt, handleError, setError]);

  const completed = orders
    ? orders.filter((order) => order.status === "completato")
    : [];
  const open = orders
    ? orders.filter(
        (order) => order.status !== "completato" && order.status !== "annullato"
      )
    : [];
  const cancelled = orders
    ? orders.filter((order) => order.status === "annullato")
    : [];
  const valid = [...completed, ...open];
  const byType = Object.keys(orderTypeLabels).map((type) => ({
    label: orderTypeLabels[type],
    ...sum(valid.filter((order) => order.orderType === type)),
  }));
  const byPayment = [
    ...Object.keys(paymentLabels).map((method) => ({
      label: paymentLabels[method],
      ...sum(completed.filter((order) => order.paymentMethod === method)),
    })),
    {
      label: "In cassa, ordini al tavolo",
      ...sum(completed.filter((order) => order.orderType === "sul_posto")),
    },
    {
      label: "Non indicato, ordini di prima dei pagamenti",
      ...sum(
        completed.filter(
          (order) => order.orderType !== "sul_posto" && !order.paymentMethod
        )
      ),
    },
  ].filter((row) => row.count !== 0);
  const deliveryFees =
    valid.reduce(
      (cents, order) => cents + Math.round(order.deliveryFee * 100),
      0
    ) / 100;
  const summary = [
    { label: "Incassato", note: "ordini completati", ...sum(completed) },
    { label: "Da incassare", note: "ordini ancora in corso", ...sum(open) },
    { label: "Annullati", note: "non contati", ...sum(cancelled) },
  ];

  return (
    <div className="admin-section admin-takings">
      <div className="admin-toolbar">
        <div className="admin-note">
          Ordini del giorno scelto: per ritiro e consegna conta il giorno
          dell'orario scelto, per il tavolo quello di arrivo.
        </div>
      </div>
      <div className="admin-takings-day">
        <TextField
          type="date"
          aria-label="Giorno"
          value={day}
          onChange={(event) => setDay(event.target.value)}
        />
        <Button variant="secondary" onClick={() => setDay(todayInRome())}>
          Oggi
        </Button>
        <Button variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
          Aggiorna
        </Button>
      </div>
      {error && <div className="admin-error">{error}</div>}
      {orders === null && !error && day && (
        <div className="admin-note">Caricamento...</div>
      )}
      {orders && (
        <>
          <div className="admin-grid admin-takings-summary">
            {summary.map((item) => (
              <div key={item.label} className="admin-card">
                <div className="admin-card-header">{item.label}</div>
                <div className="admin-card-main">{formatPrice(item.total)}</div>
                <div className="admin-card-detail">
                  {countLabel(item.count)}, {item.note}
                </div>
              </div>
            ))}
          </div>
          {orders.length === 0 && (
            <div className="admin-note admin-takings-empty">
              Nessun ordine in questo giorno.
            </div>
          )}
          {valid.length !== 0 && (
            <>
              <div className="admin-list-title">Per tipo di ordine</div>
              <div className="admin-note">
                Incassati e da incassare, senza gli annullati
                {deliveryFees > 0 &&
                  `; compresi ${formatPrice(deliveryFees)} di costi di consegna`}
                .
              </div>
              <ul className="admin-list">
                {byType.map((row) => (
                  <ListRow
                    key={row.label}
                    title={row.label}
                    note={countLabel(row.count)}
                  >
                    <span className="admin-takings-amount">
                      {formatPrice(row.total)}
                    </span>
                  </ListRow>
                ))}
              </ul>
            </>
          )}
          {byPayment.length !== 0 && (
            <>
              <div className="admin-list-title">Incassato per pagamento</div>
              <ul className="admin-list">
                {byPayment.map((row) => (
                  <ListRow
                    key={row.label}
                    title={row.label}
                    note={countLabel(row.count)}
                  >
                    <span className="admin-takings-amount">
                      {formatPrice(row.total)}
                    </span>
                  </ListRow>
                ))}
              </ul>
            </>
          )}
          {orders.length !== 0 && (
            <>
              <div className="admin-list-title">Ordini del giorno</div>
              <ul className="admin-list">
                {orders.map((order) => (
                  <ListRow
                    key={order.id}
                    title={
                      <>
                        #{order.id}{" "}
                        {order.tableNumber
                          ? `Tavolo ${order.tableNumber}`
                          : order.customerName}
                      </>
                    }
                    note={[
                      `${orderTypeLabels[order.orderType]} alle ${orderTime(order)}`,
                      statusLabel(order.status, order.orderType),
                      paymentText(order),
                    ].join(" - ")}
                  >
                    <span
                      className={
                        "admin-takings-amount" +
                        (order.status === "annullato"
                          ? " admin-takings-amount--cancelled"
                          : "")
                      }
                    >
                      {formatPrice(order.total)}
                    </span>
                  </ListRow>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
};
