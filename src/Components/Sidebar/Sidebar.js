import "./Sidebar.css";
import { getAdmin } from "../../api";
import { ClocheIcon } from "../Assets/ClocheIcon";
import { SettingsIcon } from "../Assets/SettingsIcon";
import { useLocation, useNavigate } from "react-router-dom";

export const Sidebar = () => {
  // The active item follows the address, also with the browser back button
  const location = useLocation();
  const isActive = location.pathname.split("/")[1] || "Orders";
  const navigate = useNavigate();
  // White on the colored square of the open page, colored on the others
  const iconColor = (element) =>
    isActive === element ? "#ffffff" : "var(--accent)";
  const IconList = [
    <ClocheIcon size={24} color={iconColor("Orders")} />,
    <SettingsIcon size={24} color={iconColor("Admin")} />,
  ];
  // Customers do not see the admin area: only a device where the admin logged in.
  // The first time it is opened with /#/Admin at the end of the site address.
  const menuList =
    getAdmin() || isActive === "Admin" ? ["Orders", "Admin"] : ["Orders"];
  return (
    <>
      <div className="navigation">
        <ul>
          {menuList &&
            menuList.map((element, index) => {
              return (
                <li
                  key={index}
                  onClick={() => {
                    navigate(`/${element}`);
                  }}
                  className={isActive === element ? "list active" : "list"}
                >
                  <b></b>
                  <b></b>
                  <div className="button">
                    <div className="icon-list">{IconList[index]}</div>
                    <span className="title">{element}</span>
                  </div>
                </li>
              );
            })}
        </ul>
      </div>
    </>
  );
};
