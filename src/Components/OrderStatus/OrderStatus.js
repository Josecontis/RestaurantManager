import { useEffect, useState } from "react";
import {
  forgetSentOrder,
  formatSlot,
  getOrderStatus,
  getSentOrders,
  orderTypeLabels,
} from "../../api";
import { Button } from "../Button/Button";
import { ListRow } from "../ListRow/ListRow";
import "./OrderStatus.css";

const REFRESH_SECONDS = 30;

const statusLabels = {
  nuovo: "Ricevuto",
  in_preparazione: "In preparazione",
  annullato: "Annullato",
};

// What happens next depends on the order type
const readyLabels = {
  sul_posto: "Pronto, sta arrivando al tavolo",
  ritiro: "Pronto, puoi ritirarlo",
  consegna: "Pronto, sta per partire",
};

// Last state of an order, null when the server does not answer.
// Completed orders and orders the server does not know are forgotten.
const readStatus = async (sentOrder) => {
  try {
    const order = await getOrderStatus(sentOrder);
    if (order.status === "completato") {
      forgetSentOrder(order.id);
    }
    return order;
  } catch (error) {
    if (error.status === 404) {
      forgetSentOrder(sentOrder.id);
    }
    return null;
  }
};

// State of the orders sent from this device, without an account; nothing without orders.
// lastOrder is the order just sent: when it changes the states are read again.
export const OrderStatus = ({ lastOrder, phone }) => {
  const [orders, setOrders] = useState([]);

  useEffect(() => {
    let isActive = true;
    // Cancelled orders do not change any more: with only those left the reading stops
    let hasOpenOrder = getSentOrders().length !== 0;
    const refresh = async () => {
      if (!hasOpenOrder || document.hidden) {
        return;
      }
      const answers = await Promise.all(getSentOrders().map(readStatus));
      if (!isActive) {
        return;
      }
      // Read again: some orders may have just been forgotten
      const sentOrders = getSentOrders();
      hasOpenOrder = sentOrders.some(
        ({ id }) =>
          !answers.some(
            (order) => order?.id === id && order.status === "annullato"
          )
      );
      // Without an answer the last known state stays
      setOrders((prevOrders) =>
        sentOrders
          .map(({ id }) =>
            [...answers, ...prevOrders].find((order) => order?.id === id)
          )
          .filter(Boolean)
      );
    };
    refresh();
    const timer = setInterval(refresh, REFRESH_SECONDS * 1000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      isActive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [lastOrder]);

  const close = (id) => {
    forgetSentOrder(id);
    setOrders((prevOrders) => prevOrders.filter((order) => order.id !== id));
  };

  if (orders.length === 0) {
    return null;
  }
  return (
    <ul className="order-status" aria-live="polite">
      {orders.map((order) => (
        <ListRow
          key={order.id}
          title={`Ordine n. ${order.id}`}
          note={
            orderTypeLabels[order.orderType] +
            (order.scheduledAt ? ` alle ${formatSlot(order.scheduledAt)}` : "")
          }
        >
          <div className="order-status-state">
            {order.status === "pronto"
              ? readyLabels[order.orderType]
              : statusLabels[order.status]}
            {order.status === "annullato" && phone && (
              <>
                , chiama{" "}
                <a className="order-status-phone" href={`tel:+39${phone}`}>
                  {phone}
                </a>
              </>
            )}
          </div>
          {order.status === "annullato" && (
            <Button
              variant="secondary"
              className="order-status-close"
              onClick={() => close(order.id)}
            >
              Chiudi
            </Button>
          )}
        </ListRow>
      ))}
    </ul>
  );
};
