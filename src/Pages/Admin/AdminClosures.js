import { useCallback, useEffect, useState } from "react";
import {
  addClosure,
  formatPeriod,
  getClosures,
  removeClosure,
  todayInRome,
} from "../../api";
import { Button } from "../../Components/Button/Button";
import { ListRow } from "../../Components/ListRow/ListRow";
import { TextField } from "../../Components/TextField/TextField";
import { useAdminError } from "./useAdminError";

// Holidays and closing days: no pickup or delivery on those days.
// Past periods are not shown: the server drops them from the list.
export const AdminClosures = ({ onUnauthorized }) => {
  const [closures, setClosures] = useState(null);
  const [firstDay, setFirstDay] = useState(todayInRome);
  const [lastDay, setLastDay] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError, handleError] = useAdminError(onUnauthorized);

  const load = useCallback(async () => {
    try {
      setClosures(await getClosures());
    } catch (loadError) {
      handleError(loadError);
    }
  }, [handleError]);

  useEffect(() => {
    load();
  }, [load]);

  const add = async (event) => {
    event.preventDefault();
    setError(null);
    try {
      // Without the last day the closure is a single day
      setClosures(
        await addClosure({ firstDay, lastDay: lastDay || firstDay, reason })
      );
      setLastDay("");
      setReason("");
    } catch (addError) {
      handleError(addError);
    }
  };

  const remove = async (id) => {
    setError(null);
    try {
      await removeClosure(id);
    } catch (removeError) {
      handleError(removeError);
    }
    load();
  };

  return (
    <div className="admin-closures">
      <div className="admin-list-title">Chiusure</div>
      <div className="admin-note">
        Ferie e festivi: in quei giorni non si può ordinare per il ritiro o la
        consegna e il cliente legge "Oggi siamo chiusi" con il motivo. Gli
        ordini al tavolo restano possibili, come per gli orari.
      </div>
      {error && <div className="admin-error">{error}</div>}
      <form onSubmit={add}>
        <div className="admin-closures-form">
          <label className="admin-field">
            <span className="admin-field-label">Dal</span>
            <TextField
              type="date"
              required
              min={todayInRome()}
              value={firstDay}
              onChange={(event) => setFirstDay(event.target.value)}
            />
          </label>
          <label className="admin-field">
            <span className="admin-field-label">Al (vuoto per un giorno)</span>
            <TextField
              type="date"
              min={firstDay || todayInRome()}
              value={lastDay}
              onChange={(event) => setLastDay(event.target.value)}
            />
          </label>
          <label className="admin-field admin-closures-reason">
            <span className="admin-field-label">Motivo (facoltativo)</span>
            <TextField
              maxLength={60}
              placeholder="Natale, ferie, inventario..."
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <Button type="submit">Aggiungi chiusura</Button>
        </div>
      </form>
      {closures && closures.length === 0 && (
        <div className="admin-note admin-closures-empty">
          Nessuna chiusura in programma.
        </div>
      )}
      <ul className="admin-list">
        {closures &&
          closures.map((closure) => (
            <ListRow
              key={closure.id}
              title={formatPeriod(closure.firstDay, closure.lastDay)}
              note={closure.reason || "Senza motivo"}
            >
              <Button variant="secondary" onClick={() => remove(closure.id)}>
                Togli
              </Button>
            </ListRow>
          ))}
      </ul>
    </div>
  );
};
