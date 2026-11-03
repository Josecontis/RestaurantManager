import { useEffect, useRef, useState } from "react";
import {
  addDish,
  imageSrc,
  removeDish,
  removeImage,
  saveDish,
  uploadImage,
} from "../../api";
import { Button } from "../../Components/Button/Button";
import { DropdownField } from "../../Components/DropdownField/DropdownField";
import { TextField } from "../../Components/TextField/TextField";
import { PickImageButton } from "./PickImageButton";
import { resizeImage } from "./resizeImage";
import { useAdminError } from "./useAdminError";

// Dish photos as JPEG, enough for a full screen phone
const PHOTO_SIZE = 800;

// Form of a new dish (dish null) or of an existing one. Nothing is sent before
// "Salva", the photo too. onClose is called after saving, deleting or cancelling.
export const AdminDishForm = ({
  dish,
  categories,
  allergens,
  onClose,
  onUnauthorized,
}) => {
  const [values, setValues] = useState(() => ({
    name: dish?.name ?? "",
    categoryId: dish?.categoryId ?? categories[0].id,
    price: dish ? dish.price.toFixed(2) : "",
    description: dish?.description ?? "",
    ingredients: dish?.ingredients ?? "",
    allergens: dish?.allergens ?? [],
    isVisible: dish?.isVisible ?? true,
  }));
  // Photo chosen and not sent yet: { image, url }; null removes the saved one
  const [photo, setPhoto] = useState(undefined);
  const [isPhotoBusy, setIsPhotoBusy] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [error, setError, handleError] = useAdminError(onUnauthorized);
  // A new dish created when sending its photo failed: "Salva" again does not create it twice
  const savedId = useRef(dish?.id ?? null);
  const isBusy = isPhotoBusy || isSaving;
  const photoSrc =
    photo === undefined ? imageSrc(dish?.imageUrl) : photo?.url ?? null;
  const categoryIndex = categories.findIndex(
    (category) => category.id === values.categoryId
  );

  // The preview of a chosen photo is freed when it changes or the form closes
  useEffect(
    () => () => {
      if (photo?.url) {
        URL.revokeObjectURL(photo.url);
      }
    },
    [photo]
  );

  const change = (field, value) =>
    setValues((current) => ({ ...current, [field]: value }));

  const toggleAllergen = (allergen) =>
    change(
      "allergens",
      values.allergens.includes(allergen)
        ? values.allergens.filter((other) => other !== allergen)
        : [...values.allergens, allergen]
    );

  const pickPhoto = async (file) => {
    setError(null);
    setIsPhotoBusy(true);
    try {
      const image = await resizeImage(file, PHOTO_SIZE, "image/jpeg");
      setPhoto({ image, url: URL.createObjectURL(image) });
    } catch (photoError) {
      handleError(photoError);
    } finally {
      setIsPhotoBusy(false);
    }
  };

  const save = async (event) => {
    event.preventDefault();
    setError(null);
    setIsSaving(true);
    const body = { ...values, price: parseFloat(values.price) };
    try {
      if (savedId.current) {
        await saveDish(savedId.current, body);
      } else {
        savedId.current = (await addDish(body)).id;
      }
      const key = `dish-${savedId.current}`;
      if (photo) {
        await uploadImage(key, photo.image);
      } else if (photo === null) {
        await removeImage(key);
      }
      onClose();
    } catch (saveError) {
      handleError(saveError);
      setIsSaving(false);
    }
  };

  const remove = async () => {
    setError(null);
    setIsSaving(true);
    try {
      await removeDish(dish.id);
      onClose();
    } catch (deleteError) {
      handleError(deleteError);
      setIsSaving(false);
      setIsConfirmingDelete(false);
    }
  };

  return (
    <form className="admin-card admin-dish-form" onSubmit={save}>
      <div className="admin-card-main">
        {dish ? `Modifica ${dish.name}` : "Nuovo piatto"}
      </div>
      <label className="admin-field">
        <span className="admin-field-label">Nome</span>
        <TextField
          required
          minLength={2}
          maxLength={60}
          value={values.name}
          onChange={(event) => change("name", event.target.value)}
        />
      </label>
      <div className="admin-dish-grid">
        <div className="admin-field">
          <span className="admin-field-label">Categoria</span>
          <DropdownField
            options={categories.map((category) => category.name)}
            selectedIndex={categoryIndex}
            onChange={(name, index) => change("categoryId", categories[index].id)}
          />
        </div>
        <label className="admin-field">
          <span className="admin-field-label">Prezzo in euro</span>
          <TextField
            type="number"
            min="0.10"
            max="500"
            step="0.01"
            required
            value={values.price}
            onChange={(event) => change("price", event.target.value)}
          />
        </label>
      </div>
      <label className="admin-field">
        <span className="admin-field-label">Descrizione</span>
        <TextField
          multiline
          rows={3}
          maxLength={300}
          value={values.description}
          onChange={(event) => change("description", event.target.value)}
        />
      </label>
      <label className="admin-field">
        <span className="admin-field-label">Ingredienti, separati da virgola</span>
        <TextField
          maxLength={500}
          placeholder="pomodoro, mozzarella, basilico"
          value={values.ingredients}
          onChange={(event) => change("ingredients", event.target.value)}
        />
      </label>
      <div className="admin-field" role="group" aria-label="Allergeni">
        <span className="admin-field-label">Allergeni</span>
        <div className="admin-allergens">
          {allergens.map((allergen) => (
            <label key={allergen} className="admin-check">
              <input
                type="checkbox"
                checked={values.allergens.includes(allergen)}
                onChange={() => toggleAllergen(allergen)}
              />
              {allergen}
            </label>
          ))}
        </div>
      </div>
      <div className="admin-field">
        <span className="admin-field-label">Foto</span>
        <div className="admin-dish-photo">
          {photoSrc ? (
            <img className="admin-photo admin-photo--big" src={photoSrc} alt="" />
          ) : (
            <span className="admin-photo admin-photo--big admin-photo--empty" />
          )}
          <PickImageButton
            label={
              isPhotoBusy ? "Preparazione..." : photoSrc ? "Cambia foto" : "Carica foto"
            }
            variant="secondary"
            disabled={isBusy}
            onPick={pickPhoto}
          />
          {photoSrc && (
            <Button
              variant="secondary"
              disabled={isBusy}
              onClick={() => setPhoto(dish?.imageUrl ? null : undefined)}
            >
              Togli
            </Button>
          )}
        </div>
        <span className="admin-note">
          Senza foto il menu mostra la pizza disegnata. La foto viene
          rimpicciolita e inviata con "Salva".
        </span>
      </div>
      <label className="admin-check">
        <input
          type="checkbox"
          checked={values.isVisible}
          onChange={(event) => change("isVisible", event.target.checked)}
        />
        Visibile nel menu dei clienti
      </label>
      {error && <div className="admin-error">{error}</div>}
      <div className="admin-dish-actions">
        {dish && !isConfirmingDelete && (
          <Button
            variant="secondary"
            disabled={isBusy}
            onClick={() => setIsConfirmingDelete(true)}
          >
            Elimina piatto
          </Button>
        )}
        {dish && isConfirmingDelete && (
          <div className="admin-dish-confirm">
            <span className="admin-note">
              Eliminare {dish.name}? Non si può annullare.
            </span>
            <Button disabled={isBusy} onClick={remove}>
              Sì, elimina
            </Button>
            <Button
              variant="secondary"
              disabled={isBusy}
              onClick={() => setIsConfirmingDelete(false)}
            >
              No
            </Button>
          </div>
        )}
        <div className="admin-dish-actions-main">
          <Button variant="secondary" disabled={isSaving} onClick={onClose}>
            Annulla
          </Button>
          <Button type="submit" disabled={isBusy}>
            {isSaving ? "Salvataggio..." : "Salva"}
          </Button>
        </div>
      </div>
    </form>
  );
};
