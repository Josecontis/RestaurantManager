import { useEffect, useState } from "react";
import { getAdminPlace, isValidPhone, saveAdminPlace } from "../../api";
import { AddressField } from "../../Components/AddressField/AddressField";
import { Button } from "../../Components/Button/Button";
import { ListRow } from "../../Components/ListRow/ListRow";
import { TextField } from "../../Components/TextField/TextField";
import { AdminClosures } from "./AdminClosures";
import { AdminHours } from "./AdminHours";
import { useAdminError } from "./useAdminError";

// Empty fields instead of null, so the inputs always have a text
const toForm = (place) => ({
  ...place,
  phone: place.phone || "",
  address: place.address || "",
});

// What the customers read about the restaurant: contacts, payments, hours and
// closing days, chosen by each restaurant that uses the site
export const AdminPlace = ({ onUnauthorized }) => {
  const [form, setForm] = useState(null);
  const [isPhoneChecked, setIsPhoneChecked] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError, handleError] = useAdminError(onUnauthorized);
  const center =
    form && form.lat !== null ? { lat: form.lat, lon: form.lon } : null;
  const phoneError =
    isPhoneChecked && form.phone.trim() && !isValidPhone(form.phone)
      ? "Numero non valido: scrivi un cellulare o un fisso italiano"
      : null;

  useEffect(() => {
    getAdminPlace()
      .then((place) => setForm(toForm(place)))
      .catch(handleError);
  }, [handleError]);

  const change = (fields) => {
    setIsSaved(false);
    setForm((current) => ({ ...current, ...fields }));
  };

  const save = async (event) => {
    event.preventDefault();
    if (form.phone.trim() && !isValidPhone(form.phone)) {
      setIsPhoneChecked(true);
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      const saved = await saveAdminPlace({
        phone: form.phone,
        address: form.address,
        lat: form.lat,
        lon: form.lon,
        acceptsCash: form.acceptsCash,
        acceptsCard: form.acceptsCard,
      });
      setForm(toForm(saved));
      setIsSaved(true);
    } catch (saveError) {
      handleError(saveError);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="admin-section admin-place">
      <div className="admin-note">
        Le informazioni del locale che i clienti leggono nella finestra "Info"
        del menu e nel carrello. Si scelgono per ogni pizzeria che usa il sito.
      </div>
      {error && <div className="admin-error">{error}</div>}
      {form === null && !error && (
        <div className="admin-note">Caricamento...</div>
      )}
      {form && (
        <form onSubmit={save}>
          <div className="admin-list-title">Contatti e pagamenti</div>
          <ul className="admin-list">
            <ListRow
              title="Telefono"
              note="Compare nella finestra Info e nei messaggi che invitano a chiamare."
            >
              <TextField
                className="admin-place-phone"
                type="tel"
                placeholder="080 123 4567"
                aria-label="Telefono della pizzeria"
                value={form.phone}
                error={phoneError}
                onChange={(event) => change({ phone: event.target.value })}
                onBlur={() => form.phone.trim() && setIsPhoneChecked(true)}
              />
            </ListRow>
            <li className="admin-place-address">
              <div className="list-row-title">Indirizzo della pizzeria</div>
              <div className="list-row-note">
                Scegli l'indirizzo tra i suggerimenti: è anche il centro della
                zona di consegna. Senza indirizzo le consegne sono ferme.
              </div>
              <AddressField
                placeholder="Via, numero e città della pizzeria"
                value={form.address}
                center={center}
                onChange={(text) => change({ address: text, lat: null, lon: null })}
                onSelect={(place) => change({ lat: place.lat, lon: place.lon })}
              />
            </li>
            <ListRow
              title="Pagamenti accettati"
              note="Per ritiro e consegna il cliente sceglie tra questi; al tavolo si paga in cassa."
            >
              <label className="admin-check">
                <input
                  type="checkbox"
                  checked={form.acceptsCash}
                  onChange={(event) =>
                    change({ acceptsCash: event.target.checked })
                  }
                />
                Contanti
              </label>
              <label className="admin-check">
                <input
                  type="checkbox"
                  checked={form.acceptsCard}
                  onChange={(event) =>
                    change({ acceptsCard: event.target.checked })
                  }
                />
                Carta o bancomat
              </label>
            </ListRow>
          </ul>
          <div className="admin-toolbar">
            <div className="admin-note">
              {isSaved && "Contatti e pagamenti salvati."}
            </div>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? "Salvataggio..." : "Salva contatti e pagamenti"}
            </Button>
          </div>
        </form>
      )}
      <AdminHours onUnauthorized={onUnauthorized} />
      <AdminClosures onUnauthorized={onUnauthorized} />
    </div>
  );
};
