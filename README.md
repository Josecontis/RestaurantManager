# RestaurantManager

Ordering web app for a pizzeria. Customers order from a tablet at the table, or for pickup and delivery from their own phone or PC; the staff follow the orders in an admin area divided by role (kitchen, cash desk, riders). The app is **white label**: name, color, logo, menu, contacts, opening hours and payments are all set from the admin area, so the same code works for any restaurant.

Personal project that reproduces a real restaurant, designed to run at zero cost (GitHub Pages, Render and Neon free plans). The interface is in Italian.

![Customer menu](doc/menu_screenshot.png)

![Admin area, kitchen view](doc/admin_screenshot.png)

## Features

### Customers
- Menu with categories, search (also by ingredient), photos, ingredients and allergens (the 14 that EU law requires to declare)
- Three order types: at the table, pickup and delivery
- Table number filled in automatically on tablets registered by the admin, typed by hand elsewhere
- Pickup and delivery times in 15 minute slots, computed from the kitchen capacity, the riders on duty, the minimum notice and the closing days
- Delivery zone, delivery fee by distance and minimum order; address suggestions while typing (Photon, OpenStreetMap data)
- Choice of the payment method (cash or card) for pickup and delivery
- "Info" window with address, phone, weekly hours and next closing days
- Italian phone numbers checked while typing, thank you screen after the order

### Admin area
| Section | What it does |
|---|---|
| Ordini | orders split into Kitchen, Cash desk and Rider views; one tap moves an order to the next status; sound for new orders; orders can be cancelled |
| Menu | categories and dishes: prices, descriptions, ingredients, allergens, photos, hidden dishes |
| Incassi | takings of any day: collected, still to collect and cancelled, by order type and payment method |
| Consegne | map of today's deliveries, delivery zone, fees and minimum order |
| Driver | riders and who is on duty |
| Cucina | pizzas per hour, minimum notice, limits per order and per phone number |
| Tablet | registers the device of a table |
| Ristorante | name, main color and logo |
| Locale | phone, address, accepted payments, weekly hours and closing days |

The admin login locks after 5 wrong passwords. The admin area is reached at `/#/Admin`; its icon appears in the side menu only on devices where an admin has logged in.

## Technology Stack

| Part | Technologies |
|---|---|
| App | React 17, React Router 6 (hash routes for GitHub Pages), Create React App, Leaflet 1.9.4 for the map |
| Server | Node.js 22, Express 5, `pg` |
| Database | PostgreSQL (Neon); images are stored in the database |
| External services | Photon for address suggestions, OpenStreetMap map tiles |
| Hosting | GitHub Pages (app, published by GitHub Actions), Render (server), Neon (database) |

## Project Structure

```
src/                 React app
  Pages/Home/        customer menu
  Pages/Admin/       admin area, one file per section
  Components/        shared components (button, text field, dropdown, cart...)
  api.js             all the calls to the server
server/              Express server
  index.js           API
  slots.js           pickup and delivery time slots
  delivery.js        distance, zone and delivery fee
  db/schema.sql      tables, created or updated at every start
  db/seed.sql        starter menu, loaded on an empty database
doc/                 project documentation (Italian)
```

## Running Locally

Requirements: Node.js 22 and a PostgreSQL database (for example a free Neon project).

```bash
# Server
cd server
cp .env.example .env          # then set DATABASE_URL
npm install
npm run create-admin -- <username> <password>
npm run dev                   # http://localhost:4000

# App, in another terminal from the project folder
npm install
npm start                     # http://localhost:3000
```

On first start the server creates the tables and loads the starter menu with its photos. Then, in the admin area (`http://localhost:3000/#/Admin`), set the pizzeria address in **Locale**: deliveries stay off until it is set.

## Documentation

`doc/piano-server-database.md` (Italian) describes the architecture, every business rule, the API, the data model, how to put the project online, the next steps and the table of all the decisions taken.
