import { useState } from "react";
import { changeAdminPassword } from "../../api";
import { Button } from "../../Components/Button/Button";
import { TextField } from "../../Components/TextField/TextField";
import { useAdminError } from "./useAdminError";

// Same limits as the server
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200;

// Errors to show under the two fields of the new password
const checkPasswords = ({ current, next, repeated }) => {
  if (next.length < MIN_PASSWORD || next.length > MAX_PASSWORD) {
    return { next: `Usa da ${MIN_PASSWORD} a ${MAX_PASSWORD} caratteri` };
  }
  if (next === current) {
    return { next: "Deve essere diversa da quella attuale" };
  }
  if (repeated !== next) {
    return { repeated: "Le due password non coincidono" };
  }
  return {};
};

// Panel under the header, opened by its "Cambia password" button
export const AdminPassword = ({ onClose, onUnauthorized }) => {
  const [values, setValues] = useState({ current: "", next: "", repeated: "" });
  const [fieldErrors, setFieldErrors] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [error, setError, handleError] = useAdminError(onUnauthorized);

  const change = (field, value) =>
    setValues((current) => ({ ...current, [field]: value }));

  const save = async (event) => {
    event.preventDefault();
    setError(null);
    const wrongFields = checkPasswords(values);
    setFieldErrors(wrongFields);
    if (Object.keys(wrongFields).length !== 0) {
      return;
    }
    setIsSaving(true);
    try {
      await changeAdminPassword(values.current, values.next);
      setIsSaved(true);
    } catch (saveError) {
      handleError(saveError);
      setIsSaving(false);
    }
  };

  if (isSaved) {
    return (
      <div className="admin-card admin-password">
        <div className="admin-card-main">Password cambiata</div>
        <div className="admin-note">
          Da ora si accede con la nuova password. Questo dispositivo resta
          collegato, sugli altri bisogna accedere di nuovo.
        </div>
        <div className="admin-dish-actions-main">
          <Button variant="secondary" onClick={onClose}>
            Chiudi
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form className="admin-card admin-password" onSubmit={save}>
      <div className="admin-card-main">Cambia password</div>
      <div className="admin-field">
        <label className="admin-field-label" htmlFor="current-password">
          Password attuale
        </label>
        <TextField
          id="current-password"
          type="password"
          required
          autoComplete="current-password"
          value={values.current}
          onChange={(event) => change("current", event.target.value)}
        />
      </div>
      <div className="admin-field">
        <label className="admin-field-label" htmlFor="new-password">
          Nuova password (almeno {MIN_PASSWORD} caratteri)
        </label>
        <TextField
          id="new-password"
          type="password"
          required
          autoComplete="new-password"
          error={fieldErrors.next}
          value={values.next}
          onChange={(event) => change("next", event.target.value)}
        />
      </div>
      <div className="admin-field">
        <label className="admin-field-label" htmlFor="repeated-password">
          Ripeti la nuova password
        </label>
        <TextField
          id="repeated-password"
          type="password"
          required
          autoComplete="new-password"
          error={fieldErrors.repeated}
          value={values.repeated}
          onChange={(event) => change("repeated", event.target.value)}
        />
      </div>
      {error && <div className="admin-error">{error}</div>}
      <div className="admin-dish-actions-main">
        <Button variant="secondary" disabled={isSaving} onClick={onClose}>
          Annulla
        </Button>
        <Button type="submit" disabled={isSaving}>
          {isSaving ? "Salvataggio..." : "Salva"}
        </Button>
      </div>
    </form>
  );
};
