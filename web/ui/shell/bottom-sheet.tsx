"use client";

import "./bottom-sheet.css";

import {
  type JSX,
  type ReactNode,
  type RefObject,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from "react";

import { Icon, type IconShape } from "../picker/icon.tsx";

/**
The page behind an open modal takes no focus, so whatever opened the window gets it back at the end.
*/
function useModal(): RefObject<HTMLDialogElement | null> {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    box.current?.showModal();
    return () => {
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);
  return box;
}

/**
A turned phone may become wide enough to hide the button: its window goes with it, or a hidden modal would still
hold the page.
*/
function useWidth(button: Properties["button"], onClose: () => void): void {
  const leave = useEffectEvent((): void => {
    if (button.current?.getClientRects().length === 0) onClose();
  });
  useEffect(() => {
    const listen = (): void => {
      leave();
    };
    globalThis.addEventListener("resize", listen);
    return () => {
      globalThis.removeEventListener("resize", listen);
    };
  }, []);
}

interface Properties {
  readonly title: string;
  /**
  What has opened the window.
  */
  readonly button: RefObject<HTMLButtonElement | null>;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/**
Closes by its cross, by Escape and by a press beside it.
*/
function BottomSheet({ title, button, onClose, children }: Properties): JSX.Element {
  const box = useModal();
  const id = useId();
  useWidth(button, onClose);
  return (
    <dialog
      ref={box}
      className="low"
      aria-labelledby={id}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="low-body">
        <div className="low-head">
          <h2 id={id}>{title}</h2>
          <button type="button" aria-label="Закрыть" onClick={onClose}>
            <Icon shape="close" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

interface ButtonProperties {
  readonly className?: string;
  /**
  Read aloud in place of the sign.
  */
  readonly label: string;
  readonly shape: IconShape;
  readonly title: string;
  readonly children: (close: () => void) => ReactNode;
}

/**
A button with a sign alone; its choices stand in the window it opens.
*/
export function SheetButton(properties: ButtonProperties): JSX.Element {
  const { className, label, shape, title, children } = properties;
  const button = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const close = (): void => {
    setIsOpen(false);
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        className={className}
        aria-haspopup="dialog"
        aria-label={label}
        onClick={() => {
          setIsOpen(true);
        }}
      >
        <Icon shape={shape} />
      </button>
      {isOpen && (
        <BottomSheet title={title} button={button} onClose={close}>
          {children(close)}
        </BottomSheet>
      )}
    </>
  );
}
