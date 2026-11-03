import React from "react";
import { useState } from "react";

import "./Modal.css";

// image, when set, is shown big above the title; ingredients only when written.
// children, when given, replace description, ingredients and allergens.
export const Modal = ({
  title,
  onClose,
  description,
  ingredients,
  info,
  open,
  image,
  children,
}) => {
  const [isOpen] = useState(open);
  return (
    isOpen && (
      <div className="modal-background" onClick={onClose}>
        <div className={"modal-container" + (image ? " modal-container--image" : "")}>
          {image && <img className="modal-image" src={image} alt={title} />}
          <div className="modal-title">{title}</div>
          {children || (
            <>
              <div className="modal-description">{description}</div>
              {ingredients && (
                <div className="modal-info">Ingredienti: {ingredients}</div>
              )}
              <div className="modal-info">Intolleranze: {info}</div>
            </>
          )}
        </div>
      </div>
    )
  );
};
