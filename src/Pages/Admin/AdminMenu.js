import { Fragment, useCallback, useEffect, useState } from "react";
import {
  addCategory,
  getAdminMenu,
  imageSrc,
  removeCategory,
  renameCategory,
  saveCategoryOrder,
  setDishVisible,
} from "../../api";
import { ArrowDownIcon } from "../../Components/Assets/ArrowDownIcon";
import { ArrowUpIcon } from "../../Components/Assets/ArrowUpIcon";
import { Button } from "../../Components/Button/Button";
import { ListRow } from "../../Components/ListRow/ListRow";
import { TextField } from "../../Components/TextField/TextField";
import { AdminDishForm } from "./AdminDishForm";
import { AdminExtras } from "./AdminExtras";
import { useAdminError } from "./useAdminError";

const formatPrice = (price) =>
  price.toLocaleString("it-IT", { style: "currency", currency: "EUR" });

const dishCountLabel = (count) =>
  count === 0 ? "Nessun piatto" : count === 1 ? "1 piatto" : `${count} piatti`;

// Categories and dishes of the customers' menu, hidden dishes too
export const AdminMenu = ({ onUnauthorized }) => {
  const [menu, setMenu] = useState(null);
  const [newCategory, setNewCategory] = useState("");
  // Category being renamed: { id, name }
  const [renaming, setRenaming] = useState(null);
  // Category whose extras are open
  const [extrasId, setExtrasId] = useState(null);
  // Dish open in the form: "new", the id of a dish, or null
  const [editingId, setEditingId] = useState(null);
  const [error, setError, handleError] = useAdminError(onUnauthorized);

  const load = useCallback(async () => {
    try {
      setMenu(await getAdminMenu());
    } catch (loadError) {
      handleError(loadError);
    }
  }, [handleError]);

  useEffect(() => {
    load();
  }, [load]);

  // Every action reloads the menu, so the screen always shows the saved state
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
      await addCategory(newCategory);
      setNewCategory("");
    });
  };

  const saveName = () =>
    run(async () => {
      await renameCategory(renaming.id, renaming.name);
      setRenaming(null);
    });

  // step -1 moves the category one place up, 1 one place down
  const move = (index, step) => {
    const ids = menu.categories.map((category) => category.id);
    [ids[index], ids[index + step]] = [ids[index + step], ids[index]];
    run(() => saveCategoryOrder(ids));
  };

  // An old error of the page would look like an error of the form
  const openForm = (id) => {
    setError(null);
    setEditingId(id);
  };

  const closeForm = () => {
    setEditingId(null);
    load();
  };

  const dishForm = (dish) => (
    <AdminDishForm
      dish={dish}
      categories={menu.categories}
      allergens={menu.allergens}
      onClose={closeForm}
      onUnauthorized={onUnauthorized}
    />
  );

  return (
    <div className="admin-section admin-menu">
      <div className="admin-note">
        Categorie e piatti del menu dei clienti. Una categoria compare nel menu
        solo se ha almeno un piatto visibile.
      </div>
      {error && <div className="admin-error">{error}</div>}
      {menu === null && !error && (
        <div className="admin-note">Caricamento del menu...</div>
      )}
      {menu && (
        <>
          <div className="admin-list-title">Categorie</div>
          <div className="admin-note">
            L'ordine è quello delle schede del menu. Si può eliminare solo una
            categoria senza piatti.
          </div>
          <ul className="admin-list">
            {menu.categories.map((category, index) =>
              renaming?.id === category.id ? (
                <ListRow
                  key={category.id}
                  title={
                    <TextField
                      autoFocus
                      minLength={2}
                      maxLength={40}
                      aria-label="Nuovo nome della categoria"
                      value={renaming.name}
                      onChange={(event) =>
                        setRenaming({ ...renaming, name: event.target.value })
                      }
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          saveName();
                        } else if (event.key === "Escape") {
                          setRenaming(null);
                        }
                      }}
                    />
                  }
                >
                  <Button onClick={saveName}>Salva</Button>
                  <Button variant="secondary" onClick={() => setRenaming(null)}>
                    Annulla
                  </Button>
                </ListRow>
              ) : (
                <Fragment key={category.id}>
                <ListRow
                  title={category.name}
                  note={dishCountLabel(category.dishCount)}
                >
                  <Button
                    variant="secondary"
                    className="admin-icon-button"
                    title="Sposta su"
                    aria-label={`Sposta su ${category.name}`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUpIcon size={20} />
                  </Button>
                  <Button
                    variant="secondary"
                    className="admin-icon-button"
                    title="Sposta giù"
                    aria-label={`Sposta giù ${category.name}`}
                    disabled={index === menu.categories.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDownIcon size={20} />
                  </Button>
                  <Button
                    variant="secondary"
                    aria-expanded={extrasId === category.id}
                    onClick={() =>
                      setExtrasId(extrasId === category.id ? null : category.id)
                    }
                  >
                    Aggiunte ({category.extras.length})
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setError(null);
                      setRenaming({ id: category.id, name: category.name });
                    }}
                  >
                    Rinomina
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => run(() => removeCategory(category.id))}
                  >
                    Elimina
                  </Button>
                </ListRow>
                {extrasId === category.id && (
                  <li className="admin-menu-editing">
                    <AdminExtras
                      category={category}
                      onChange={load}
                      onUnauthorized={onUnauthorized}
                    />
                  </li>
                )}
                </Fragment>
              )
            )}
          </ul>
          <form onSubmit={add}>
            <div className="admin-row admin-menu-add">
              <TextField
                placeholder="Nome della nuova categoria"
                required
                minLength={2}
                maxLength={40}
                value={newCategory}
                onChange={(event) => setNewCategory(event.target.value)}
              />
              <Button type="submit">Aggiungi categoria</Button>
            </div>
          </form>

          <div className="admin-menu-dishes-header">
            <div className="admin-list-title">Piatti</div>
            {editingId !== "new" && (
              <Button
                disabled={menu.categories.length === 0}
                onClick={() => openForm("new")}
              >
                Aggiungi piatto
              </Button>
            )}
          </div>
          <div className="admin-note">
            Un piatto tolto dal menu resta qui e negli ordini già fatti. Si può
            eliminare solo un piatto mai ordinato.
          </div>
          {menu.categories.length === 0 && (
            <div className="admin-note">Per aggiungere un piatto serve prima una categoria.</div>
          )}
          {editingId === "new" && dishForm(null)}
          {menu.categories.map((category) => {
            const dishes = menu.dishes.filter(
              (dish) => dish.categoryId === category.id
            );
            return (
              dishes.length !== 0 && (
                <div key={category.id}>
                  <div className="admin-menu-category">{category.name}</div>
                  <ul className="admin-list">
                    {dishes.map((dish) =>
                      editingId === dish.id ? (
                        <li key={dish.id} className="admin-menu-editing">
                          {dishForm(dish)}
                        </li>
                      ) : (
                        <ListRow
                          key={dish.id}
                          title={
                            <span className="admin-photo-title">
                              {dish.imageUrl ? (
                                <img
                                  className="admin-photo"
                                  src={imageSrc(dish.imageUrl)}
                                  alt=""
                                />
                              ) : (
                                <span className="admin-photo admin-photo--empty" />
                              )}
                              <span>
                                {dish.name}
                                {!dish.isVisible && (
                                  <span className="admin-badge">Non nel menu</span>
                                )}
                                <span className="list-row-note">
                                  {[formatPrice(dish.price), dish.allergens.join(", ")]
                                    .filter(Boolean)
                                    .join(" - ")}
                                </span>
                              </span>
                            </span>
                          }
                        >
                          <Button
                            variant="secondary"
                            onClick={() =>
                              run(() => setDishVisible(dish.id, !dish.isVisible))
                            }
                          >
                            {dish.isVisible ? "Togli dal menu" : "Rimetti nel menu"}
                          </Button>
                          <Button
                            variant="secondary"
                            onClick={() => openForm(dish.id)}
                          >
                            Modifica
                          </Button>
                        </ListRow>
                      )
                    )}
                  </ul>
                </div>
              )
            );
          })}
        </>
      )}
    </div>
  );
};
