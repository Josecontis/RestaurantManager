import { WEEKDAYS, formatPeriod, paymentLabels } from "../../api";
import { Modal } from "../Modal/Modal";
import "./PlaceInfo.css";

// ["contanti", "carta"] -> "contanti, carta o bancomat"
const paymentsText = (methods) =>
  methods.map((method) => paymentLabels[method].toLowerCase()).join(", ");

// The restaurant as the admin described it in the Locale section: address, phone,
// payments, weekly hours and the next closing days. Closes with a tap anywhere.
export const PlaceInfo = ({ name, info, onClose }) => (
  <Modal open title={name} onClose={onClose}>
    <div className="place-info">
      {info.address && (
        <div className="place-info-row">
          <span className="place-info-label">Indirizzo</span>
          <span>{info.address}</span>
        </div>
      )}
      {info.phone && (
        <div className="place-info-row">
          <span className="place-info-label">Telefono</span>
          <a className="place-info-phone" href={`tel:+39${info.phone}`}>
            {info.phone}
          </a>
        </div>
      )}
      <div className="place-info-row">
        <span className="place-info-label">Pagamento</span>
        <span>
          Al tavolo si paga in cassa; per ritiro e consegna:{" "}
          {paymentsText(info.paymentMethods)}.
        </span>
      </div>
      <div className="place-info-label place-info-title">
        Orari per ritiro e consegna
      </div>
      <ul className="place-info-hours">
        {info.openingHours.map((day) => (
          <li key={day.weekday}>
            <span>{WEEKDAYS[day.weekday - 1]}</span>
            <span>
              {day.isOpen ? `${day.firstSlot} - ${day.lastSlot}` : "Chiuso"}
            </span>
          </li>
        ))}
      </ul>
      {info.closures.length !== 0 && (
        <>
          <div className="place-info-label place-info-title">
            Prossime chiusure
          </div>
          <ul className="place-info-closures">
            {info.closures.map((closure) => (
              <li key={closure.id}>
                {formatPeriod(closure.firstDay, closure.lastDay)}
                {closure.reason && `: ${closure.reason}`}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  </Modal>
);
