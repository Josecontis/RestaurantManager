import { useState } from "react";
import { formatExtraPrice } from "../../api";
import { Button } from "../Button/Button";
import { Modal } from "../Modal/Modal";
import "./ExtrasPicker.css";

// Same limit as the server
const MAX_EXTRAS = 10;

// In cents, like the server: 0.1 + 0.2 in euro is not 0.3
export const priceWithExtras = (dish, extras) =>
  extras.reduce(
    (sum, extra) => sum + Math.round(extra.price * 100),
    Math.round(dish.price * 100)
  ) / 100;

// Window opened by a dish whose category has extras: the customer ticks them, or adds
// the dish as it is. onAdd receives the dish and the chosen extras, in the menu order.
export const ExtrasPicker = ({ dish, onAdd, onClose }) => {
  const [chosenIds, setChosenIds] = useState([]);
  const chosen = dish.extras.filter((extra) => chosenIds.includes(extra.id));
  const price = priceWithExtras(dish, chosen);

  const toggle = (id) =>
    setChosenIds((ids) =>
      ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]
    );

  return (
    <Modal open title={dish.name} onClose={onClose} closeOnInsideTap={false}>
      <div className="extras-picker-list">
        {dish.extras.map((extra) => {
          const isChosen = chosenIds.includes(extra.id);
          return (
            <label key={extra.id} className="extras-picker-item">
              <input
                type="checkbox"
                checked={isChosen}
                disabled={!isChosen && chosenIds.length >= MAX_EXTRAS}
                onChange={() => toggle(extra.id)}
              />
              <span className="extras-picker-name">{extra.name}</span>
              <span className="extras-picker-extra-price">
                {formatExtraPrice(extra.price)}
              </span>
            </label>
          );
        })}
      </div>
      <div className="extras-picker-note">
        Per allergie o intolleranze chiedi conferma al personale.
      </div>
      <div className="extras-picker-price">
        <span>Prezzo</span>
        <span>
          {price.toLocaleString("it-IT", { style: "currency", currency: "EUR" })}
        </span>
      </div>
      {price < 0 && (
        <div className="extras-picker-note">
          Il prezzo non può scendere sotto zero: togli una spunta.
        </div>
      )}
      <Button
        className="extras-picker-button"
        disabled={price < 0}
        onClick={() => onAdd(dish, chosen)}
      >
        Aggiungi
      </Button>
      <Button
        variant="secondary"
        className="extras-picker-button"
        onClick={onClose}
      >
        Annulla
      </Button>
    </Modal>
  );
};
