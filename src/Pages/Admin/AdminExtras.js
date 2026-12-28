import { useState } from "react";
import {
  addExtra,
  formatExtraPrice,
  removeExtra,
  saveExtra,
} from "../../api";
import { Button } from "../../Components/Button/Button";
import { ListRow } from "../../Components/ListRow/ListRow";
import { TextField } from "../../Components/TextField/TextField";
import { useAdminError } from "./useAdminError";

// Name and price of a new extra (extra missing) or of an existing one.
// The error stays next to the fields: the list can be longer than the screen.
const ExtraForm = ({ extra, onSave, onCancel, onUnauthorized }) => {
  const [name, setName] = useState(extra?.name ?? "");
  // A text: with a number field a browser in English reads "0,50" as 50
  const [price, setPrice] = useState(
    extra ? extra.price.toFixed(2).replace(".", ",") : ""
  );
  const [error, setError, handleError] = useAdminError(onUnauthorized);

  const save = async (event) => {
    event.preventDefault();
    setError(null);
    try {
      // Only spaces would become 0: the server refuses NaN with its message
      await onSave({
        name,
        price: Number(price.trim().replace(",", ".") || NaN),
      });
      // Ready for the next one; the form of an existing extra is closed instead
      if (!extra) {
        setName("");
        setPrice("");
      }
    } catch (saveError) {
      handleError(saveError);
    }
  };

  return (
    <form onSubmit={save}>
      <div className="admin-row admin-menu-add">
        <TextField
          placeholder="Nome, per esempio Doppia mozzarella"
          aria-label="Nome dell'aggiunta"
          required
          minLength={2}
          maxLength={40}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <TextField
          className="admin-extras-price"
          placeholder="Euro"
          aria-label="Prezzo in euro, con il meno se costa meno"
          required
          value={price}
          onChange={(event) => setPrice(event.target.value)}
        />
        <Button type="submit">{extra ? "Salva" : "Aggiungi"}</Button>
        {extra && (
          <Button variant="secondary" onClick={onCancel}>
            Annulla
          </Button>
        )}
      </div>
      {error && <div className="admin-error">{error}</div>}
    </form>
  );
};

// Extras of a category, valid for all its dishes. onChange reloads the menu.
export const AdminExtras = ({ category, onChange, onUnauthorized }) => {
  const [editingId, setEditingId] = useState(null);
  const [error, setError, handleError] = useAdminError(onUnauthorized);

  const remove = async (id) => {
    setError(null);
    try {
      await removeExtra(id);
    } catch (removeError) {
      handleError(removeError);
    }
    onChange();
  };

  return (
    <div className="admin-card">
      <div className="admin-note">
        Aggiunte e varianti che il cliente può scegliere per ogni piatto di{" "}
        {category.name}. Il prezzo si somma a quello del piatto: scrivilo con il
        meno se costa meno, 0 se non cambia.
      </div>
      {error && <div className="admin-error">{error}</div>}
      <ul className="admin-list">
        {category.extras.map((extra) =>
          editingId === extra.id ? (
            <li key={extra.id} className="admin-menu-editing">
              <ExtraForm
                extra={extra}
                onSave={(values) =>
                  saveExtra(extra.id, values)
                    .then(() => setEditingId(null))
                    .finally(onChange)
                }
                onCancel={() => setEditingId(null)}
                onUnauthorized={onUnauthorized}
              />
            </li>
          ) : (
            <ListRow
              key={extra.id}
              title={extra.name}
              note={formatExtraPrice(extra.price) || "Stesso prezzo"}
            >
              <Button variant="secondary" onClick={() => setEditingId(extra.id)}>
                Modifica
              </Button>
              <Button variant="secondary" onClick={() => remove(extra.id)}>
                Elimina
              </Button>
            </ListRow>
          )
        )}
      </ul>
      <ExtraForm
        onSave={(values) => addExtra(category.id, values).finally(onChange)}
        onUnauthorized={onUnauthorized}
      />
    </div>
  );
};
