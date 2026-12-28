import { useCallback, useEffect, useState } from "react";
import {
  addAccount,
  getAccounts,
  removeAccount,
  setAccountPassword,
  staffRoleLabels,
} from "../../api";
import { Button } from "../../Components/Button/Button";
import { DropdownField } from "../../Components/DropdownField/DropdownField";
import { ListRow } from "../../Components/ListRow/ListRow";
import { TextField } from "../../Components/TextField/TextField";
import { useAdminError } from "./useAdminError";

const ROLES = Object.keys(staffRoleLabels);

// Usernames and passwords of cook, cash desk and riders, each with its own orders
export const AdminAccounts = ({ onUnauthorized }) => {
  const [accounts, setAccounts] = useState(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState(ROLES[0]);
  // Account whose password is being changed: { id, password }
  const [changing, setChanging] = useState(null);
  // Account waiting for the second tap that removes it
  const [removingId, setRemovingId] = useState(null);
  const [error, setError, handleError] = useAdminError(onUnauthorized);

  const load = useCallback(async () => {
    try {
      setAccounts(await getAccounts());
    } catch (loadError) {
      handleError(loadError);
    }
  }, [handleError]);

  useEffect(() => {
    load();
  }, [load]);

  // Every action reloads the list, so the screen always shows the saved state
  const run = async (action) => {
    setError(null);
    try {
      await action();
    } catch (actionError) {
      handleError(actionError);
    }
    load();
  };

  const add = (event) => {
    event.preventDefault();
    run(async () => {
      await addAccount(username, password, role);
      setUsername("");
      setPassword("");
    });
  };

  const savePassword = () =>
    run(async () => {
      await setAccountPassword(changing.id, changing.password);
      setChanging(null);
    });

  const remove = (id) => {
    setRemovingId(null);
    run(() => removeAccount(id));
  };

  const accountRow = (account) => {
    if (changing?.id === account.id) {
      return (
        <ListRow
          key={account.id}
          title={
            <TextField
              type="password"
              autoFocus
              autoComplete="new-password"
              maxLength={200}
              placeholder="Nuova password"
              aria-label={`Nuova password di ${account.username}`}
              value={changing.password}
              onChange={(event) =>
                setChanging({ ...changing, password: event.target.value })
              }
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  savePassword();
                } else if (event.key === "Escape") {
                  setChanging(null);
                }
              }}
            />
          }
          note={`${account.username}: chi è collegato dovrà accedere di nuovo`}
        >
          <Button onClick={savePassword}>Salva</Button>
          <Button variant="secondary" onClick={() => setChanging(null)}>
            Annulla
          </Button>
        </ListRow>
      );
    }
    if (removingId === account.id) {
      return (
        <ListRow
          key={account.id}
          title={account.username}
          note="Rimuovere l'accesso? Chi lo sta usando viene scollegato."
        >
          <Button onClick={() => remove(account.id)}>Sì, rimuovi</Button>
          <Button variant="secondary" onClick={() => setRemovingId(null)}>
            No
          </Button>
        </ListRow>
      );
    }
    return (
      <ListRow
        key={account.id}
        title={account.username}
        note={staffRoleLabels[account.role]}
      >
        <Button
          variant="secondary"
          onClick={() => {
            setError(null);
            setChanging({ id: account.id, password: "" });
          }}
        >
          Cambia password
        </Button>
        <Button variant="secondary" onClick={() => setRemovingId(account.id)}>
          Rimuovi
        </Button>
      </ListRow>
    );
  };

  return (
    <div className="admin-section">
      <div className="admin-card admin-device">
        <div className="admin-card-main">Nuovo accesso</div>
        <div className="admin-note">
          Chi entra con questi dati vede solo la sua parte degli ordini: Cucina,
          Cassa o Rider. Menu, incassi e impostazioni restano all'admin. Lo
          stesso accesso si può usare su più dispositivi.
        </div>
        <form onSubmit={add}>
          <TextField
            placeholder="Nome utente"
            autoComplete="off"
            required
            minLength={2}
            maxLength={40}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
          <TextField
            type="password"
            placeholder="Password (almeno 8 caratteri)"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={200}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <DropdownField
            options={ROLES.map((item) => staffRoleLabels[item])}
            selectedIndex={ROLES.indexOf(role)}
            onChange={(label, index) => setRole(ROLES[index])}
          />
          <Button type="submit">Crea accesso</Button>
        </form>
      </div>
      {error && <div className="admin-error">{error}</div>}
      <div className="admin-list-title">Accessi</div>
      {accounts && accounts.length === 0 && (
        <div className="admin-note">Nessun accesso creato.</div>
      )}
      <ul className="admin-list">{accounts && accounts.map(accountRow)}</ul>
    </div>
  );
};
