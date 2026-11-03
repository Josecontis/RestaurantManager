import { useEffect, useState } from "react";
import { imageSrc, removeImage, saveBrand, uploadImage } from "../../api";
import { useBrand } from "../../brand";
import { Button } from "../../Components/Button/Button";
import { ListRow } from "../../Components/ListRow/ListRow";
import { TextField } from "../../Components/TextField/TextField";
import { PickImageButton } from "./PickImageButton";
import { resizeImage } from "./resizeImage";
import { useAdminError } from "./useAdminError";

// Colors dark enough for white text on buttons and badges
const COLORS = [
  { value: "#ec7d6a", label: "Corallo" },
  { value: "#d64535", label: "Rosso pomodoro" },
  { value: "#d9692b", label: "Arancio forno" },
  { value: "#3f9a5a", label: "Verde basilico" },
  { value: "#1f9e8f", label: "Verde acqua" },
  { value: "#2e7dd1", label: "Blu" },
  { value: "#8e5bd6", label: "Viola" },
  { value: "#d6487e", label: "Rosa" },
];

// Logo with its transparency
const LOGO_SIZE = 256;

// Name, main color and logo: the same site for any restaurant.
// Dish photos are in the Menu section.
export const AdminBrand = ({ onUnauthorized }) => {
  const { brand, setBrand } = useBrand();
  const [name, setName] = useState(brand.name);
  const [accentColor, setAccentColor] = useState(brand.accentColor);
  // Logo being sent or removed
  const [isLogoBusy, setIsLogoBusy] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [error, setError, handleError] = useAdminError(onUnauthorized);
  const colors = COLORS.some((color) => color.value === accentColor)
    ? COLORS
    : [...COLORS, { value: accentColor, label: "Colore attuale" }];

  // The saved values can arrive from the server after the section opens
  useEffect(() => {
    setName(brand.name);
    setAccentColor(brand.accentColor);
  }, [brand.name, brand.accentColor]);

  const save = async (event) => {
    event.preventDefault();
    setError(null);
    try {
      setBrand(await saveBrand({ name, accentColor }));
      setIsSaved(true);
    } catch (saveError) {
      handleError(saveError);
    }
  };

  const changeLogo = async (file) => {
    setError(null);
    setIsLogoBusy(true);
    try {
      const image = await resizeImage(file, LOGO_SIZE, "image/png");
      const { url } = await uploadImage("logo", image);
      setBrand({ ...brand, logoUrl: url });
    } catch (imageError) {
      handleError(imageError);
    } finally {
      setIsLogoBusy(false);
    }
  };

  const deleteLogo = async () => {
    setError(null);
    setIsLogoBusy(true);
    try {
      await removeImage("logo");
      setBrand({ ...brand, logoUrl: null });
    } catch (imageError) {
      handleError(imageError);
    } finally {
      setIsLogoBusy(false);
    }
  };

  return (
    <div className="admin-section admin-brand">
      <div className="admin-note">
        Nome, colore e logo valgono per tutto il sito, anche nella scheda del
        browser: così lo stesso sito si può usare per un altro locale. Le foto
        dei piatti sono nella scheda Menu.
      </div>
      {error && <div className="admin-error">{error}</div>}
      <form onSubmit={save}>
        <ul className="admin-list">
          <ListRow title="Nome del locale">
            <TextField
              className="admin-brand-name"
              required
              minLength={2}
              maxLength={60}
              aria-label="Nome del locale"
              value={name}
              onChange={(event) => {
                setIsSaved(false);
                setName(event.target.value);
              }}
            />
          </ListRow>
          <ListRow
            title="Colore principale"
            note={colors.find((color) => color.value === accentColor).label}
          >
            <div className="admin-colors">
              {colors.map((color) => (
                <button
                  key={color.value}
                  type="button"
                  title={color.label}
                  aria-label={color.label}
                  aria-pressed={color.value === accentColor}
                  className={
                    "admin-color" +
                    (color.value === accentColor ? " selected" : "")
                  }
                  style={{ backgroundColor: color.value }}
                  onClick={() => {
                    setIsSaved(false);
                    setAccentColor(color.value);
                  }}
                />
              ))}
            </div>
          </ListRow>
        </ul>
        <div className="admin-toolbar">
          <div className="admin-note">{isSaved && "Nome e colore salvati."}</div>
          <Button type="submit">Salva nome e colore</Button>
        </div>
      </form>

      <div className="admin-list-title">Logo</div>
      <ul className="admin-list">
        <ListRow
          title={
            brand.logoUrl ? (
              <img
                className="admin-brand-logo"
                src={imageSrc(brand.logoUrl)}
                alt="Logo attuale"
              />
            ) : (
              "Nessun logo"
            )
          }
          note="Accanto al nome nel menu e come icona della scheda del browser. Meglio quadrato, con lo sfondo trasparente."
        >
          <PickImageButton
            label={brand.logoUrl ? "Cambia logo" : "Carica logo"}
            disabled={isLogoBusy}
            onPick={changeLogo}
          />
          {brand.logoUrl && (
            <Button
              variant="secondary"
              disabled={isLogoBusy}
              onClick={deleteLogo}
            >
              Togli
            </Button>
          )}
        </ListRow>
      </ul>
    </div>
  );
};
