import React from "react";
import { useState } from "react";

import "./Modal.css";

// image, when set, is shown big above the title; ingredients only when written.
// children, when given, replace description, ingredients and allergens.
// Any tap closes it; with closeOnInsideTap false only a tap outside, for a window
// with fields: its children need a button that calls onClose.
export const Modal = ({
  title,
  onClose,
  description,
  ingredients,
  info,
  open,
  image,
  children,
  closeOnInsideTap = true,
}) => {
  const [isOpen] = useState(open);
  return (
    isOpen && (
      <div className="modal-background" onClick={onClose}>
        <div
          className={"modal-container" + (image ? " modal-container--image" : "")}
          onClick={
            closeOnInsideTap ? undefined : (event) => event.stopPropagation()
          }
        >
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
