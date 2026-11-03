import { useRef } from "react";
import { Button } from "../../Components/Button/Button";

// Hidden file picker opened by a normal button
export const PickImageButton = ({ label, variant, disabled, onPick }) => {
  const inputRef = useRef(null);
  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const file = event.target.files[0];
          event.target.value = "";
          if (file) {
            onPick(file);
          }
        }}
      />
      <Button
        variant={variant}
        disabled={disabled}
        onClick={() => inputRef.current.click()}
      >
        {label}
      </Button>
    </>
  );
};
