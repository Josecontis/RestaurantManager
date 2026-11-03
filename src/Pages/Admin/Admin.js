import { useCallback, useState } from "react";
import { adminLogout, getAdmin } from "../../api";
import { Button } from "../../Components/Button/Button";
import { AdminBrand } from "./AdminBrand";
import { AdminDeliveries } from "./AdminDeliveries";
import { AdminDrivers } from "./AdminDrivers";
import { AdminKitchen } from "./AdminKitchen";
import { AdminLogin } from "./AdminLogin";
import { AdminMenu } from "./AdminMenu";
import { AdminOrders } from "./AdminOrders";
import { AdminPlace } from "./AdminPlace";
import { AdminTablets } from "./AdminTablets";
import { AdminTakings } from "./AdminTakings";
import "./Admin.css";

const sections = [
  { label: "Ordini", component: AdminOrders },
  { label: "Menu", component: AdminMenu },
  { label: "Incassi", component: AdminTakings },
  { label: "Consegne", component: AdminDeliveries },
  { label: "Driver", component: AdminDrivers },
  { label: "Cucina", component: AdminKitchen },
  { label: "Tablet", component: AdminTablets },
  { label: "Ristorante", component: AdminBrand },
  { label: "Locale", component: AdminPlace },
];

export const Admin = () => {
  const [admin, setAdmin] = useState(getAdmin());
  const [selectedSection, setSelectedSection] = useState(0);
  const Section = sections[selectedSection].component;
  const handleUnauthorized = useCallback(() => setAdmin(null), []);

  const logout = async () => {
    try {
      await adminLogout();
    } catch {}
    setAdmin(null);
  };

  if (!admin) {
    return (
      <div className="admin-page">
        <AdminLogin onLogin={setAdmin} />
      </div>
    );
  }

  return (
    <div className="admin-page">
      <div className="admin-header">
        <div>
          <div className="admin-title">Area admin</div>
          <div className="admin-subtitle">Accesso come {admin.username}</div>
        </div>
        <Button variant="secondary" onClick={logout}>
          Esci
        </Button>
      </div>
      <ul className="tab-container admin-tabs">
        {sections.map((item, index) => (
          <li
            key={index}
            className={"tab-item " + (selectedSection === index && "active")}
            onClick={() => setSelectedSection(index)}
          >
            {item.label}
          </li>
        ))}
      </ul>
      <Section onUnauthorized={handleUnauthorized} />
    </div>
  );
};
