"use client";

import {
  type JSX,
  type ReactNode,
  type RefObject,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { Icon } from "../picker/icon.tsx";
import { MassDialog } from "./mass-dialog.tsx";
import { type Item, LEVEL_NAMES, topicId, topicNote } from "./model.ts";
import { SkillNote } from "./skill-note.tsx";
import type { SheetPop, SheetState } from "./use-sheet.ts";
import type { Tips } from "./use-tips.ts";
const EDGE = 8;

interface Box {
  readonly left: number;
  readonly top: number;
}

/**
The hint of a button stands above it, below when there is no room, and never moves a row:
it floats over the page.
*/
function boxOf(anchor: DOMRect, width: number, height: number): Box {
  const left = Math.max(
    EDGE,
    Math.min(anchor.left + anchor.width / 2 - width / 2, innerWidth - width - EDGE),
  );
  const above = anchor.top - height - EDGE;
  const wanted = above < EDGE ? anchor.bottom + EDGE : above;
  const top = Math.max(EDGE, Math.min(wanted, innerHeight - height - EDGE));
  return { left: Math.round(left), top: Math.round(top) };
}

interface PopFrameProperties {
  readonly className: string;
  readonly label: string;
  readonly anchor: HTMLElement;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

function tipPlace(anchor: HTMLElement, node: HTMLElement): Box {
  const bounds = anchor.getBoundingClientRect();
  const row = anchor.closest(".row")?.getBoundingClientRect() ?? bounds;
  const above = row.top - 2 * EDGE;
  const below = innerHeight - row.bottom - 2 * EDGE;
  node.style.setProperty("max-height", `${String(Math.max(above, below, 0))}px`);
  const { left } = boxOf(bounds, node.offsetWidth, node.offsetHeight);
  const top =
    above >= node.offsetHeight || above > below
      ? row.top - EDGE - node.offsetHeight
      : row.bottom + EDGE;
  return { left, top };
}

function placeBy(anchor: HTMLElement, node: HTMLElement): void {
  const place = node.classList.contains("tip")
    ? tipPlace(anchor, node)
    : boxOf(anchor.getBoundingClientRect(), node.offsetWidth, node.offsetHeight);
  node.style.setProperty("left", `${String(place.left)}px`);
  node.style.setProperty("top", `${String(place.top)}px`);
}

/**
A key may still be carrying the canvas on when the name is pressed: the explanation keeps to its
anchor through that scroll and closes only once the anchor has left the window.
*/
function useAnchored(anchor: HTMLElement, onClose: () => void): RefObject<HTMLDivElement | null> {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (box.current !== null) placeBy(anchor, box.current);
  }, [anchor]);
  useEffect(() => {
    const follow = (): void => {
      const { top, bottom } = anchor.getBoundingClientRect();
      if (!anchor.isConnected || bottom < 0 || top > window.innerHeight) onClose();
      else if (box.current !== null) placeBy(anchor, box.current);
    };
    // The box grows when a line appears in it, and it must not grow out of the window.
    const growth = new ResizeObserver(follow);
    if (box.current !== null) growth.observe(box.current);
    globalThis.addEventListener("resize", follow);
    globalThis.addEventListener("scroll", follow, { passive: true });
    return () => {
      growth.disconnect();
      globalThis.removeEventListener("resize", follow);
      globalThis.removeEventListener("scroll", follow);
    };
  }, [anchor, onClose]);
  return box;
}

const FOCUSABLE = [
  "a[href]",
  "button:not(:disabled)",
  "input:not(:disabled)",
  "select:not(:disabled)",
  "textarea:not(:disabled)",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

function focusableIn(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((node) =>
    node.checkVisibility(),
  );
}

function edgeOf(items: readonly HTMLElement[], isBack: boolean): HTMLElement | null {
  return items.at(isBack ? -1 : 0) ?? null;
}

function isBoundary(box: HTMLElement, items: readonly HTMLElement[], isBack: boolean): boolean {
  const current = document.activeElement;
  if (current === box || !box.contains(current)) return true;
  const boundary: Element | null = edgeOf(items, !isBack);
  return current === boundary;
}

function nextFocus(event: KeyboardEvent, box: HTMLElement): HTMLElement | null {
  const items = focusableIn(box);
  if (items.length === 0) return box;
  return isBoundary(box, items, event.shiftKey) ? (edgeOf(items, event.shiftKey) ?? box) : null;
}

function trapTab(event: KeyboardEvent, box: HTMLElement | null): void {
  if (box === null || event.key !== "Tab") return;
  const target = nextFocus(event, box);
  if (target === null) return;
  event.preventDefault();
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: "nearest" });
}

function initialTarget(box: HTMLElement): HTMLElement {
  const field = box.querySelector<HTMLElement>("textarea, input, select");
  return field ?? focusableIn(box)[0] ?? box;
}

function useDialogFocus(box: RefObject<HTMLDivElement | null>): void {
  useEffect(() => {
    const node = box.current;
    if (node === null) return;
    initialTarget(node).focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent): void => {
      trapTab(event, box.current);
    };
    node.addEventListener("keydown", onKey);
    return () => {
      node.removeEventListener("keydown", onKey);
    };
  }, [box]);
}

function PopHead({
  titleId,
  label,
  onClose,
}: {
  readonly titleId: string;
  readonly label: string;
  readonly onClose: () => void;
}): JSX.Element {
  return (
    <div className="pop-head">
      <h2 id={titleId}>{label}</h2>
      <button type="button" className="pop-close" aria-label="Закрыть" onClick={onClose}>
        <Icon shape="close" />
      </button>
    </div>
  );
}

function PopFrame(properties: PopFrameProperties): JSX.Element {
  const { className, label, anchor, onClose, children } = properties;
  const box = useAnchored(anchor, onClose);
  const titleId = useId();
  useDialogFocus(box);
  const dismiss = (): void => {
    onClose();
    anchor.focus({ preventScroll: true });
  };
  return (
    <>
      <div className="pop-veil" onClick={dismiss} />
      <div
        ref={box}
        className={className}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <PopHead titleId={titleId} label={label} onClose={dismiss} />
        {children}
      </div>
    </>
  );
}

function orNothing(about = ""): string {
  return about === "" ? "Пояснения пока нет." : about;
}

/**
One skill of the open popover: the screen and the id the popover stands on.
*/
interface ItemProperties {
  readonly state: SheetState;
  readonly itemId: string;
}

function itemOf(state: SheetState, itemId: string): Item | undefined {
  return state.items.find((each) => each.id === itemId);
}

function TopicPop({
  state,
  pop,
}: {
  readonly state: SheetState;
  readonly pop: Extract<SheetPop, { kind: "topic" }>;
}): JSX.Element {
  const topic = state.topics.find((each) => each.name === pop.name);
  const about = state.topicAbout.find((each) => each.topic === pop.name)?.about;
  return (
    <PopFrame
      className="pop big"
      label={pop.name}
      anchor={pop.anchor}
      onClose={() => {
        state.closePop();
      }}
    >
      <p>{orNothing(about)}</p>
      {topic !== undefined && topic.total > 0 && <p className="sub small">{topicNote(topic)}</p>}
    </PopFrame>
  );
}

function Explanation({ item }: { readonly item: Item }): JSX.Element {
  return <p className="explanation">{orNothing(item.about)}</p>;
}

export function SkillDetails({
  state,
  item,
}: {
  readonly state: SheetState;
  readonly item: Item;
}): JSX.Element {
  return (
    <div id={`details-${item.id}`} className="skill-details">
      <Explanation item={item} />
      {state.isLead && !item.sent && <RefuseRow state={state} itemId={item.id} />}
      <SkillNote item={item} state={state} />
    </div>
  );
}

function RefuseRow({ state, itemId }: ItemProperties): JSX.Element | null {
  const item = itemOf(state, itemId);
  if (item === undefined) return null;
  return (
    <>
      <button
        type="button"
        className="lv"
        aria-pressed={item.cannotRate}
        onClick={() => {
          state.editor.toggleCannot(item);
        }}
      >
        <span>
          <b>Не могу оценить</b>
          Оценки не будет, нужна причина.
        </span>
      </button>
    </>
  );
}

/**
The lead's mass refusal: the reason is asked once here and then stands on every skill of the head.
*/
interface ReasonBoxState {
  readonly reason: string;
  readonly setReason: (reason: string) => void;
}

interface CannotScope {
  readonly state: SheetState;
  readonly scope: "sheet" | "group" | "topic";
  readonly name: string | null;
  readonly anchor: HTMLElement;
}

function CannotForm(properties: CannotScope & ReasonBoxState): JSX.Element {
  const { state, scope, name, anchor, reason, setReason } = properties;
  return (
    <div className="cannot">
      <p className="sub">Причина попадёт ко всем навыкам раздела разом.</p>
      <textarea
        className="inp"
        name="cannot-reason"
        rows={3}
        placeholder="Почему не можете оценить…"
        aria-label="Почему не можете оценить"
        value={reason}
        onChange={(event) => {
          setReason(event.target.value);
        }}
      />
      <CannotSend state={state} scope={scope} name={name} anchor={anchor} reason={reason} />
    </div>
  );
}

function CannotSend(properties: CannotScope & { readonly reason: string }): JSX.Element {
  const { state, scope, name, anchor, reason } = properties;
  return (
    <button
      type="button"
      className="btn p"
      disabled={reason.trim() === ""}
      onClick={() => {
        // Restore focus before closing; if bulkCannot opens a confirmation, its effect takes focus.
        if (anchor.isConnected) anchor.focus({ preventScroll: true });
        state.bulkCannot(scope, name, reason.trim());
        state.closePop();
      }}
    >
      {`Не могу оценить · ${String(state.countIn(scope, name))}`}
    </button>
  );
}

function CannotAsk(properties: CannotScope): JSX.Element {
  const [reason, setReason] = useState("");
  return <CannotForm {...properties} reason={reason} setReason={setReason} />;
}

function CannotPop({
  state,
  pop,
}: {
  readonly state: SheetState;
  readonly pop: Extract<SheetPop, { kind: "cannot" }>;
}): JSX.Element {
  return (
    <PopFrame
      className="pop big"
      label="Не могу оценить"
      anchor={pop.anchor}
      onClose={() => {
        state.closePop();
      }}
    >
      <CannotAsk state={state} scope={pop.scope} name={pop.name} anchor={pop.anchor} />
    </PopFrame>
  );
}

function PanelPop({
  state,
  pop,
}: {
  readonly state: SheetState;
  readonly pop: Extract<SheetPop, { kind: "panel" }>;
}): JSX.Element {
  return (
    <PopFrame
      className="pop big panel"
      label="Темы"
      anchor={pop.anchor}
      onClose={() => {
        state.closePop();
      }}
    >
      <TocNav state={state} isPanel />
    </PopFrame>
  );
}

function topicHeadingOf(topic: string): HTMLButtonElement | null {
  const section = document.querySelector(`#${CSS.escape(topicId(topic))}`);
  const head = section?.querySelector<HTMLElement>(":scope .row.hd") ?? section;
  head?.scrollIntoView({ block: "start" });
  return (
    section?.querySelector<HTMLButtonElement>(":scope .hd .nr") ??
    section?.querySelector<HTMLButtonElement>(":scope .hd button") ??
    null
  );
}

/**
The list of topics: the panel under the topics button and the column that stands to
the left of the canvas on a wide screen are the same list, written once here. A press opens the
topic and leads the view to it.
*/
export function TocNav({
  state,
  isPanel,
}: {
  readonly state: SheetState;
  readonly isPanel: boolean;
}): JSX.Element {
  const jump = (topic: string): void => {
    state.openTopic(topic);
    state.closePop();
    requestAnimationFrame(() => {
      topicHeadingOf(topic)?.focus({ preventScroll: true });
    });
  };
  return (
    <nav className={isPanel ? "toc in" : "toc"} aria-label="Темы">
      {state.topics.map(({ name, done, total }) => (
        <TopicLink key={name} topic={name} done={done} total={total} onJump={jump} />
      ))}
    </nav>
  );
}

type Jump = (topic: string) => void;

function TopicLink({
  topic,
  done,
  total,
  onJump,
}: {
  readonly topic: string;
  readonly done: number;
  readonly total: number;
  readonly onJump: Jump;
}): JSX.Element {
  return (
    <button
      type="button"
      className={done === total && total > 0 ? "full" : undefined}
      onClick={() => {
        onJump(topic);
      }}
    >
      <span>{topic}</span>
      {total > 0 && (
        <span>
          {String(done)}/{String(total)}
        </span>
      )}
    </button>
  );
}

/**
Escape closes the popover and gives the focus back to the button that opened it.
*/
function useEscape(state: SheetState): void {
  const dismiss = useEffectEvent((event: KeyboardEvent): void => {
    if (event.key !== "Escape" || state.pop === null) return;
    event.preventDefault();
    state.pop.anchor.focus({ preventScroll: true });
    state.tips.close();
    state.closePop();
  });
  // Keep one capture listener across redraws. The dialog gets Escape before the axis below.
  useLayoutEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      dismiss(event);
    };
    globalThis.addEventListener("keydown", onKey, { capture: true });
    return () => {
      globalThis.removeEventListener("keydown", onKey, true);
    };
  }, []);
}

/**
One floating hint for everything on the sheet: the meaning of a value, what a topic or a skill
is, and the panel of topics on a phone.
*/
export function Popovers({ state }: { readonly state: SheetState }): JSX.Element | null {
  useEscape(state);
  const { pop } = state;

  if (pop === null || pop.kind === "skill") return <TipPop tips={state.tips} />;
  return (
    <>
      {pop.kind === "topic" && <TopicPop state={state} pop={pop} />}
      {pop.kind === "mass" && <MassDialog state={state} pop={pop} />}
      {pop.kind === "cannot" && <CannotPop state={state} pop={pop} />}
      {pop.kind === "panel" && <PanelPop state={state} pop={pop} />}
    </>
  );
}

function TipPop({ tips }: { readonly tips: Tips }): JSX.Element | null {
  const { current } = tips;
  return current === null ? null : <TipBox tips={tips} hint={current} />;
}

function TipBox({
  tips,
  hint,
}: {
  readonly tips: Tips;
  readonly hint: NonNullable<Tips["current"]>;
}): JSX.Element {
  const { anchor, content, id } = hint;
  const box = useAnchored(anchor, tips.close);
  return (
    <div
      ref={box}
      id={id}
      role="tooltip"
      className="pop tip"
      onPointerEnter={tips.keep}
      onPointerLeave={tips.close}
    >
      {typeof content === "number" ? LEVEL_NAMES[content] : <Explanation item={content} />}
    </div>
  );
}
