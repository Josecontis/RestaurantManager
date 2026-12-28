import { useCallback, useEffect, useState } from "react";
import {
  getInfo,
  getMenu,
  imageSrc,
  orderTypeCode,
  sendOrder,
} from "../../api";
import { useBrand } from "../../brand";
import { Button } from "../../Components/Button/Button";
import {
  ExtrasPicker,
  priceWithExtras,
} from "../../Components/ExtrasPicker/ExtrasPicker";
import { Orders } from "../../Components/Orders/Orders";
import { OrderStatus } from "../../Components/OrderStatus/OrderStatus";
import { PlaceInfo } from "../../Components/PlaceInfo/PlaceInfo";
import { SearchField } from "../../Components/SearchField/SearchField";
import { Tab, orderTypes } from "../../Components/Tab/Tab";
import { ThankYou } from "../../Components/ThankYou/ThankYou";
import "./Home.css";

export const Home = () => {
  const { brand } = useBrand();
  const [menu, setMenu] = useState(null);
  const [menuError, setMenuError] = useState(null);
  const [menuAttempt, setMenuAttempt] = useState(0);
  const [isMenuSlow, setIsMenuSlow] = useState(false);
  const [orders, setOrders] = useState([]);
  // Dish whose extras are being chosen
  const [choosingDish, setChoosingDish] = useState(null);
  const [orderType, setOrderType] = useState(orderTypes[0]);
  const [lastOrder, setLastOrder] = useState(null);
  const [isSending, setIsSending] = useState(false);
  const [orderError, setOrderError] = useState(null);
  const [search, setSearch] = useState("");
  // Phone, address, hours, closures and payments of the restaurant
  const [info, setInfo] = useState(null);
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  var today = new Date();

  var date =
    today.toLocaleString("default", { weekday: "long" }) +
    ", " +
    today.getDate() +
    " " +
    today.toLocaleString("default", { month: "long" }) +
    " " +
    today.getFullYear();

  useEffect(() => {
    let isActive = true;
    setMenuError(null);
    setIsMenuSlow(false);
    // The free server sleeps after 15 minutes and needs about a minute to wake up
    const slowTimer = setTimeout(() => setIsMenuSlow(true), 4000);
    getMenu()
      .then((categories) => isActive && setMenu(categories))
      .catch((error) => isActive && setMenuError(error.message))
      .finally(() => clearTimeout(slowTimer));
    return () => {
      isActive = false;
      clearTimeout(slowTimer);
    };
  }, [menuAttempt]);

  // Without it the menu still works: no "Info" button and no phone in the messages
  useEffect(() => {
    let isActive = true;
    getInfo()
      .then((result) => isActive && setInfo(result))
      .catch(() => {});
    return () => {
      isActive = false;
    };
  }, [menuAttempt]);

  // line: { key, id, name, extras, price } of a dish with its chosen extras
  const addToOrder = (line) => {
    setLastOrder(null);
    setOrderError(null);
    setOrders((prevElems) =>
      prevElems.some((el) => el.key === line.key)
        ? prevElems.map((el) =>
            el.key === line.key ? { ...el, quantity: el.quantity + 1 } : el
          )
        : [...prevElems, { ...line, quantity: 1 }]
    );
  };

  // The same dish with other extras is another line of the order
  const addDish = (dish, extras) => {
    setChoosingDish(null);
    addToOrder({
      key: [dish.id, ...extras.map((extra) => extra.id)].join("-"),
      id: dish.id,
      name: dish.name,
      extras,
      price: priceWithExtras(dish, extras),
    });
  };

  // Without extras in its category the dish is added at once
  const selectDish = (dish) =>
    dish.extras?.length ? setChoosingDish(dish) : addDish(dish, []);

  // Stable, so the thank you screen keeps its timer while the page updates
  const closeThankYou = useCallback(() => setLastOrder(null), []);

  const removeFromOrder = (key) => {
    setOrderError(null);
    setOrders((prevElems) =>
      prevElems
        .map((el) =>
          el.key === key ? { ...el, quantity: el.quantity - 1 } : el
        )
        .filter((el) => el.quantity > 0)
    );
  };

  const confirmOrder = async (details) => {
    setIsSending(true);
    setOrderError(null);
    try {
      const result = await sendOrder({
        orderType: orderTypeCode(orderType),
        items: orders.map((el) => ({
          dishId: el.id,
          quantity: el.quantity,
          extraIds: el.extras.map((extra) => extra.id),
        })),
        ...details,
      });
      setLastOrder({ ...details, ...result, foods: orders, orderType });
      setOrders([]);
      // The state of the order is at the top of the menu
      window.scrollTo(0, 0);
    } catch (error) {
      setOrderError(error.message);
      // A dish or an extra may be gone: the customer chooses again from the new menu
      setMenuAttempt((attempt) => attempt + 1);
    } finally {
      setIsSending(false);
    }
  };

  let content;
  if (menu && menu.length !== 0) {
    content = (
      <Tab
        categories={menu}
        search={search}
        order={selectDish}
        onOrderTypeChange={(type) => {
          setOrderType(type);
          setOrderError(null);
        }}
      />
    );
  } else if (menu) {
    content = <div className="home-message">Il menu è ancora vuoto.</div>;
  } else if (menuError) {
    content = (
      <div className="home-message">
        <div>{menuError}</div>
        <Button
          className="home-message-button"
          onClick={() => setMenuAttempt((attempt) => attempt + 1)}
        >
          Riprova
        </Button>
      </div>
    );
  } else {
    content = (
      <div className="home-message">
        <div>Caricamento del menu...</div>
        {isMenuSlow && (
          <div className="home-message-note">
            Il server si sta avviando, può volerci fino a un minuto.
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={orders.length !== 0 ? "home-page__collapsed" : "home-page"}
    >
      <div className="home-title-container">
        {brand.logoUrl && (
          <img className="home-logo" src={imageSrc(brand.logoUrl)} alt="" />
        )}
        <div className="home-title-text">
          <div className="home-title">{brand.name}</div>
          <div className="home-subtitle"> {date} </div>
        </div>
        {info && (
          <Button
            variant="secondary"
            className="home-info-button"
            onClick={() => setIsInfoOpen(true)}
          >
            Info
          </Button>
        )}
      </div>
      <OrderStatus lastOrder={lastOrder} phone={info?.phone} />
      <div className="home-search-container">
        <SearchField value={search} onChange={setSearch} />
      </div>
      {content}
      <Orders
        foods={orders}
        info={info}
        orderType={orderType}
        lastOrder={lastOrder}
        isSending={isSending}
        error={orderError}
        onAdd={addToOrder}
        onRemove={removeFromOrder}
        onConfirm={confirmOrder}
      />
      {choosingDish && (
        <ExtrasPicker
          dish={choosingDish}
          onAdd={addDish}
          onClose={() => setChoosingDish(null)}
        />
      )}
      {lastOrder && <ThankYou order={lastOrder} onClose={closeThankYou} />}
      {isInfoOpen && info && (
        <PlaceInfo
          name={brand.name}
          info={info}
          onClose={() => setIsInfoOpen(false)}
        />
      )}
    </div>
  );
};
