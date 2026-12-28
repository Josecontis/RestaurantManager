const API_URL = process.env.REACT_APP_API_URL;
const TABLET_KEY = "restaurantManager.tablet";
const ADMIN_KEY = "restaurantManager.admin";

export const orderTypeLabels = {
  sul_posto: "Mangia sul posto",
  ritiro: "Ritira",
  consegna: "Consegna",
};

export const orderTypeCode = (label) =>
  Object.keys(orderTypeLabels).find((code) => orderTypeLabels[code] === label);

// How a pickup or a delivery is paid; at the table it is paid at the till
export const paymentLabels = {
  contanti: "Contanti",
  carta: "Carta o bancomat",
};

// weekday 1 = Monday ... 7 = Sunday, as in the opening hours
export const WEEKDAYS = [
  "Lunedì",
  "Martedì",
  "Mercoledì",
  "Giovedì",
  "Venerdì",
  "Sabato",
  "Domenica",
];

// Today in Italian time as "YYYY-MM-DD", the format of the date fields
export const todayInRome = () =>
  new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });

// "2026-12-24" -> "24/12/2026"
export const formatDay = (day) => day.split("-").reverse().join("/");

// "dal 24/12/2026 al 26/12/2026" or "il 15/08/2026" for a single day
export const formatPeriod = (firstDay, lastDay) =>
  firstDay === lastDay
    ? `il ${formatDay(firstDay)}`
    : `dal ${formatDay(firstDay)} al ${formatDay(lastDay)}`;

// The browser storage can be missing or blocked: in that case nothing is remembered
const readStorage = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
};

const writeStorage = (key, value) => {
  try {
    if (value === null) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {}
};

// { id, tableNumber, code } of this device, when an admin registered it
export const getTablet = () => readStorage(TABLET_KEY);

// Orders section last opened on this device: the kitchen tablet reopens on the kitchen
const ORDERS_VIEW_KEY = "restaurantManager.ordersView";

export const getOrdersView = () => readStorage(ORDERS_VIEW_KEY);

export const rememberOrdersView = (view) => writeStorage(ORDERS_VIEW_KEY, view);

// Last name, color and logo seen, so the next visit starts with them
const BRAND_KEY = "restaurantManager.brand";

export const getSavedBrand = () => readStorage(BRAND_KEY);

export const rememberBrand = (brand) => writeStorage(BRAND_KEY, brand);

// Orders sent from this device, the latest first: [{ id, trackCode, sentAt }].
// The code lets the customer read their state without an account.
const SENT_ORDERS_KEY = "restaurantManager.sentOrders";
const MAX_SENT_ORDERS = 5;
const SENT_ORDER_HOURS = 24;

export const getSentOrders = () =>
  (readStorage(SENT_ORDERS_KEY) || []).filter(
    (order) => Date.now() - order.sentAt < SENT_ORDER_HOURS * 60 * 60 * 1000
  );

const rememberSentOrder = ({ id, trackCode }) =>
  writeStorage(
    SENT_ORDERS_KEY,
    [{ id, trackCode, sentAt: Date.now() }, ...getSentOrders()].slice(
      0,
      MAX_SENT_ORDERS
    )
  );

export const forgetSentOrder = (id) =>
  writeStorage(
    SENT_ORDERS_KEY,
    getSentOrders().filter((order) => order.id !== id)
  );

// { token, username, role } of who is logged in on this device: the admin or the staff
export const getAdmin = () => readStorage(ADMIN_KEY);

class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// body is sent as JSON, or as it is when it is a file (Blob)
const request = async (path, { method = "GET", body, headers = {} } = {}) => {
  const isFile = body instanceof Blob;
  let response;
  try {
    response = await fetch(API_URL + path, {
      method,
      headers: body
        ? { "Content-Type": isFile ? body.type : "application/json", ...headers }
        : headers,
      body: body && !isFile ? JSON.stringify(body) : body,
    });
  } catch {
    throw new ApiError("Server non raggiungibile, riprova tra poco", 0);
  }
  if (response.status === 204) {
    return null;
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      (data && data.error) || "Errore del server, riprova",
      response.status
    );
  }
  return data;
};

const adminRequest = async (path, options = {}) => {
  try {
    return await request(path, {
      ...options,
      headers: { Authorization: `Bearer ${getAdmin()?.token}` },
    });
  } catch (error) {
    if (error.status === 401) {
      writeStorage(ADMIN_KEY, null);
    }
    throw error;
  }
};

// Each category also has extras: [{ id, name, price }], a negative price costs less
export const getMenu = () => request("/api/menu");

// "+ 1,50 €", "- 1,00 €", or nothing when the price of the dish does not change
export const formatExtraPrice = (price) =>
  price === 0
    ? ""
    : `${price > 0 ? "+" : "-"} ${Math.abs(price).toLocaleString("it-IT", {
        style: "currency",
        currency: "EUR",
      })}`;

// { name, accentColor, logoUrl } of the restaurant
export const getBrand = () => request("/api/settings");

// { phone, address, openingHours, closures, paymentMethods } shown to the customers
export const getInfo = () => request("/api/info");

// The server gives image addresses without its own domain
export const imageSrc = (path) => (path ? API_URL + path : null);

// { slots: [{ time, label }], maxDishes, closure: { reason } or null } for pickup or delivery
export const getSlots = (orderType, dishes) =>
  request(`/api/slots?type=${orderType}&dishes=${dishes}`);

// Slots are in Italian time wherever the device is
export const formatSlot = (time) =>
  new Date(time).toLocaleTimeString("it-IT", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Rome",
  });

// { isAvailable, center: { lat, lon }, radiusKm, minOrder, fees: [{ upToKm, fee }] }
export const getDelivery = () => request("/api/delivery");

// { km, isInZone, fee } for the address chosen by the customer
export const getDeliveryQuote = (lat, lon) =>
  request(`/api/delivery/quote?lat=${lat}&lon=${lon}`);

// Address suggestions from Photon: OpenStreetMap data, free and without a key.
// Only Italian streets and house numbers, the nearest to lat, lon first.
const PHOTON_URL = "https://photon.komoot.io/api/";
const ITALY_BOX = "6,35,19,47.5";

export const searchAddresses = async (text, lat, lon) => {
  const params = new URLSearchParams({ q: text, limit: "8", bbox: ITALY_BOX });
  if (lat !== undefined && lon !== undefined) {
    params.set("lat", lat);
    params.set("lon", lon);
  }
  let data;
  try {
    const response = await fetch(`${PHOTON_URL}?${params}`);
    data = await response.json();
  } catch {
    throw new ApiError("Suggerimenti non disponibili, riprova tra poco", 0);
  }
  const places = (data.features || [])
    .filter(
      (feature) =>
        feature.properties.countrycode === "IT" &&
        ["house", "street"].includes(feature.properties.type)
    )
    .map(({ properties, geometry }) => {
      const street = properties.street || properties.name;
      const cityLine = [
        properties.postcode,
        properties.city || properties.town || properties.village,
      ]
        .filter(Boolean)
        .join(" ");
      const firstLine = [street, properties.housenumber]
        .filter(Boolean)
        .join(" ");
      return {
        label: [firstLine, cityLine].filter(Boolean).join(", "),
        street,
        cityLine,
        hasNumber: Boolean(properties.housenumber),
        lat: geometry.coordinates[1],
        lon: geometry.coordinates[0],
      };
    });
  // The same address can come twice, for example a shop and its building
  return places.filter(
    (place, index) =>
      places.findIndex((other) => other.label === place.label) === index
  );
};

// Address of a place without house number, completed with the one written by the customer
export const addressWithNumber = (place, number) =>
  place.hasNumber
    ? place.label
    : `${place.street} ${number.trim()}${
        place.cityLine ? `, ${place.cityLine}` : ""
      }`;

// Same rule as the server: Italian mobile (3xx) or landline (0xx), with or without +39
export const isValidPhone = (value) =>
  /^(3[0-9]{8,9}|0[0-9]{5,10})$/.test(
    value.replace(/[\s./-]/g, "").replace(/^(\+|00)39/, "")
  );

export const sendOrder = async (order) => {
  const tablet = getTablet();
  try {
    const result = await request("/api/orders", {
      method: "POST",
      body: order,
      headers:
        tablet && order.orderType === "sul_posto"
          ? { "X-Tablet-Code": tablet.code }
          : {},
    });
    rememberSentOrder(result);
    return result;
  } catch (error) {
    // The admin removed this tablet: from now on the table number is asked
    if (error.status === 401) {
      writeStorage(TABLET_KEY, null);
    }
    throw error;
  }
};

// { id, orderType, status, scheduledAt } of an order of getSentOrders
export const getOrderStatus = ({ id, trackCode }) =>
  request(`/api/orders/${id}/status`, {
    headers: { "X-Order-Code": trackCode },
  });

export const adminLogin = async (username, password) => {
  const admin = await request("/api/admin/login", {
    method: "POST",
    body: { username, password },
  });
  writeStorage(ADMIN_KEY, admin);
  return admin;
};

export const adminLogout = async () => {
  try {
    await adminRequest("/api/admin/logout", { method: "POST" });
  } finally {
    writeStorage(ADMIN_KEY, null);
  }
};

// This device stays logged in, the others of the same admin are logged out
export const changeAdminPassword = (currentPassword, newPassword) =>
  adminRequest("/api/admin/password", {
    method: "PUT",
    body: { currentPassword, newPassword },
  });

export const getAdminOrders = () => adminRequest("/api/admin/orders");

// status: "nuovo", "in_preparazione", "pronto" or "completato"
export const setOrderStatus = (orderId, status) =>
  adminRequest(`/api/admin/orders/${orderId}/status`, {
    method: "PUT",
    body: { status },
  });

// driverId null takes the driver off the delivery
export const assignDriver = (orderId, driverId) =>
  adminRequest(`/api/admin/orders/${orderId}/driver`, {
    method: "PUT",
    body: { driverId },
  });

// [{ weekday, isOpen, firstSlot, lastSlot }], weekday 1 = Monday ... 7 = Sunday
export const getOpeningHours = () => adminRequest("/api/admin/opening-hours");

export const saveOpeningHours = (week) =>
  adminRequest("/api/admin/opening-hours", { method: "PUT", body: week });

export const saveBrand = (brand) =>
  adminRequest("/api/admin/brand", { method: "PUT", body: brand });

// key: "logo" or "dish-<id>"; image: a Blob already made smaller
export const uploadImage = (key, image) =>
  adminRequest(`/api/admin/images/${key}`, { method: "PUT", body: image });

export const removeImage = (key) =>
  adminRequest(`/api/admin/images/${key}`, { method: "DELETE" });

// { categories: [{ id, name, dishCount, extras: [{ id, name, price }] }], allergens: [names],
//   dishes: [{ id, categoryId, name, description, price, allergens: [names],
//   ingredients, imageUrl, isVisible }] }, hidden dishes and empty categories too
export const getAdminMenu = () => adminRequest("/api/admin/menu");

export const addCategory = (name) =>
  adminRequest("/api/admin/categories", { method: "POST", body: { name } });

export const renameCategory = (id, name) =>
  adminRequest(`/api/admin/categories/${id}`, { method: "PUT", body: { name } });

// ids of all the categories, in the order of the menu tabs
export const saveCategoryOrder = (ids) =>
  adminRequest("/api/admin/categories/order", { method: "PUT", body: { ids } });

export const removeCategory = (id) =>
  adminRequest(`/api/admin/categories/${id}`, { method: "DELETE" });

// extra: { name, price }, valid for all the dishes of the category
export const addExtra = (categoryId, extra) =>
  adminRequest(`/api/admin/categories/${categoryId}/extras`, {
    method: "POST",
    body: extra,
  });

export const saveExtra = (id, extra) =>
  adminRequest(`/api/admin/extras/${id}`, { method: "PUT", body: extra });

export const removeExtra = (id) =>
  adminRequest(`/api/admin/extras/${id}`, { method: "DELETE" });

// dish: { categoryId, name, description, price, ingredients, allergens: [names], isVisible };
// returns { id }
export const addDish = (dish) =>
  adminRequest("/api/admin/dishes", { method: "POST", body: dish });

export const saveDish = (id, dish) =>
  adminRequest(`/api/admin/dishes/${id}`, { method: "PUT", body: dish });

export const setDishVisible = (id, isVisible) =>
  adminRequest(`/api/admin/dishes/${id}`, {
    method: "PATCH",
    body: { isVisible },
  });

export const removeDish = (id) =>
  adminRequest(`/api/admin/dishes/${id}`, { method: "DELETE" });

// { pizzeriaAddress, pizzeriaLat, pizzeriaLon, radiusKm, minOrder, fees }
export const getAdminDelivery = () => adminRequest("/api/admin/delivery");

export const saveAdminDelivery = (delivery) =>
  adminRequest("/api/admin/delivery", { method: "PUT", body: delivery });

// { pizzasPerHour, maxDishesPerOrder, maxOrdersPerPhone, minNoticeMinutes }
export const getKitchen = () => adminRequest("/api/admin/kitchen");

export const saveKitchen = (kitchen) =>
  adminRequest("/api/admin/kitchen", { method: "PUT", body: kitchen });

// { phone, address, lat, lon, acceptsCash, acceptsCard } of the restaurant
export const getAdminPlace = () => adminRequest("/api/admin/place");

export const saveAdminPlace = (place) =>
  adminRequest("/api/admin/place", { method: "PUT", body: place });

// Closing periods not over yet: [{ id, firstDay, lastDay, reason }]
export const getClosures = () => adminRequest("/api/admin/closures");

export const addClosure = (closure) =>
  adminRequest("/api/admin/closures", { method: "POST", body: closure });

export const removeClosure = (id) =>
  adminRequest(`/api/admin/closures/${id}`, { method: "DELETE" });

// Every order of a day ("YYYY-MM-DD"), cancelled ones too
export const getTakings = (day) =>
  adminRequest(`/api/admin/takings?day=${day}`);

export const getDrivers = () => adminRequest("/api/admin/drivers");

export const addDriver = (name) =>
  adminRequest("/api/admin/drivers", { method: "POST", body: { name } });

export const setDriverActive = (id, isActive) =>
  adminRequest(`/api/admin/drivers/${id}`, {
    method: "PATCH",
    body: { isActive },
  });

export const removeDriver = (id) =>
  adminRequest(`/api/admin/drivers/${id}`, { method: "DELETE" });

// What cook, cash desk and riders see of the orders, by role; the admin sees everything
export const staffRoleLabels = {
  cuoco: "Cucina",
  cassa: "Cassa",
  rider: "Rider",
};

// Accounts of the staff: [{ id, username, role }], without the admin ones
export const getAccounts = () => adminRequest("/api/admin/accounts");

export const addAccount = (username, password, role) =>
  adminRequest("/api/admin/accounts", {
    method: "POST",
    body: { username, password, role },
  });

export const setAccountPassword = (id, password) =>
  adminRequest(`/api/admin/accounts/${id}/password`, {
    method: "PUT",
    body: { password },
  });

export const removeAccount = (id) =>
  adminRequest(`/api/admin/accounts/${id}`, { method: "DELETE" });

export const getTablets = () => adminRequest("/api/admin/tablets");

export const registerThisDevice = async (tableNumber) => {
  const tablet = await adminRequest("/api/admin/tablets", {
    method: "POST",
    body: { tableNumber },
  });
  writeStorage(TABLET_KEY, tablet);
  return tablet;
};

export const removeTablet = async (id) => {
  await adminRequest(`/api/admin/tablets/${id}`, { method: "DELETE" });
  if (getTablet()?.id === id) {
    writeStorage(TABLET_KEY, null);
  }
};
