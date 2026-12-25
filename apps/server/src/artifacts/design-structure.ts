import { isTag } from "domhandler";
import { DomUtils, parseDocument } from "htmlparser2";
import { AppError } from "../errors.ts";
import { elementsOf, isSeen, parse, render } from "./design-dom.ts";

type Document = ReturnType<typeof parse>;
type Element = Parameters<typeof DomUtils.getAttributeValue>[0];
type Parent = Parameters<typeof DomUtils.appendChild>[0];
type Move = Extract<StructureOp, { op: "move" }>;
type Insert = Extract<StructureOp, { op: "insert" }>;

export type StructureOp =
  | { op: "remove"; id: number }
  | { op: "duplicate"; id: number }
  | { op: "hide"; id: number; hidden: boolean }
  | { op: "rename"; id: number; name: string }
  | { op: "move"; id: number; parent: number; index: number }
  | {
      op: "insert";
      kind: "text" | "rect" | "frame" | "drawing";
      parent: number;
      index: number;
      name: string;
      text?: string | undefined;
      drawing?: Drawing | undefined;
    };

/** A line drawn with the pencil: its path inside its box, on the board. */
export type Drawing = {
  d: string;
  x: number;
  y: number;
  w: number;
  h: number;
  stroke: string;
  width: number;
};

export type Layer = {
  id: number;
  tag: string;
  name: string;
  hidden: boolean;
  parent: number | null;
};

/** The body, as a parent number: `data-cg` only numbers its elements. */
const bodyNumber = -1;

function missing(id: number): AppError {
  return new AppError("ARTIFACT_NO_ELEMENT", "artifacts:errors.noElement", {
    params: { id },
  });
}

function elementAt(
  document: Document,
  elements: Element[],
  id: number,
): Element {
  if (id === bodyNumber) {
    const body = DomUtils.findOne((node) => node.name === "body", document);
    if (!body) throw missing(id);
    return body;
  }
  const element = elements[id];
  if (!element) throw missing(id);
  return element;
}

/** A parent's children that are layers: indexes count as the layers do. */
function elementChildren(parent: Parent): Element[] {
  return parent.children.filter(
    (node): node is Element => isTag(node) && isSeen(node),
  );
}

/** Inserts `element` as the `index`-th layer child of `parent`. */
function insertChild(parent: Parent, index: number, element: Element): void {
  const children = elementChildren(parent);
  const at = Math.min(Math.max(index, 0), children.length);
  const before = children[at];
  if (before) DomUtils.prepend(before, element);
  else DomUtils.appendChild(parent, element);
}

function cleanName(name: string): string {
  const clean = name.trim();
  if (clean.length < 1 || clean.length > 60) {
    throw new AppError("ARTIFACT_BAD_NAME", "artifacts:errors.badName");
  }
  return clean;
}

function escapeText(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function escapeAttribute(value: string): string {
  return escapeText(value).replaceAll('"', "&quot;");
}

/** A drawing as an SVG laid over the board where it was drawn. */
function drawingSnippet(name: string, drawing: Drawing | undefined): string {
  if (!drawing) {
    throw new AppError("ARTIFACT_BAD_DRAWING", "artifacts:errors.badDrawing");
  }
  const { d, x, y, w, h, stroke, width } = drawing;
  const box = `width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"`;
  const place = `position: absolute; left: ${x}px; top: ${y}px; overflow: visible`;
  const line = `fill: none; stroke: ${stroke}; stroke-width: ${width}px; stroke-linecap: round; stroke-linejoin: round`;
  return `<svg data-name="${name}" ${box} style="${escapeAttribute(place)}"><path d="${escapeAttribute(d)}" style="${escapeAttribute(line)}"></path></svg>`;
}

function snippet(op: Insert): string {
  const name = escapeAttribute(cleanName(op.name));
  if (op.kind === "drawing") return drawingSnippet(name, op.drawing);
  if (op.kind === "text") {
    return `<p data-name="${name}">${escapeText(op.text ?? "")}</p>`;
  }
  if (op.kind === "rect") {
    return `<div data-name="${name}" style="width: 120px; height: 80px; background: #d4d4d8; border-radius: 8px"></div>`;
  }
  return `<section data-name="${name}" style="display: flex; flex-direction: column; gap: 12px; padding: 24px; min-height: 120px"></section>`;
}

function elementFromSnippet(html: string): Element {
  const [element] = elementsOf(parseDocument(html, { decodeEntities: false }));
  if (!element) throw new Error("An insert snippet holds an element");
  return element;
}

function insertElement(
  document: Document,
  elements: Element[],
  op: Insert,
): void {
  const parent = elementAt(document, elements, op.parent);
  insertChild(parent, op.index, elementFromSnippet(snippet(op)));
}

/** True when `parent` is `element` itself or one of its descendants. */
function isInside(parent: Parent, element: Element): boolean {
  for (let up: Parent | null = parent; up; up = up.parent) {
    if (up === element) return true;
  }
  return false;
}

function moveElement(document: Document, elements: Element[], op: Move): void {
  const element = elementAt(document, elements, op.id);
  const parent = elementAt(document, elements, op.parent);
  if (isInside(parent, element)) {
    throw new AppError("ARTIFACT_BAD_MOVE", "artifacts:errors.badMove");
  }
  DomUtils.removeElement(element);
  insertChild(parent, op.index, element);
}

function change(
  document: Document,
  elements: Element[],
  op: StructureOp,
): void {
  switch (op.op) {
    case "remove":
      DomUtils.removeElement(elementAt(document, elements, op.id));
      return;
    case "duplicate": {
      const element = elementAt(document, elements, op.id);
      DomUtils.append(element, element.cloneNode(true));
      return;
    }
    case "hide": {
      const element = elementAt(document, elements, op.id);
      if (op.hidden) element.attribs.hidden = "";
      else delete element.attribs.hidden;
      return;
    }
    case "rename":
      elementAt(document, elements, op.id).attribs["data-name"] = cleanName(
        op.name,
      );
      return;
    case "move":
      moveElement(document, elements, op);
      return;
    case "insert":
      insertElement(document, elements, op);
  }
}

/** The board's source after one structural change. */
export function applyStructure(html: string, op: StructureOp): string {
  return applyStructures(html, [op]);
}

/**
 * The board's source after several changes made at once, as one version:
 * every number names an element of the source as it was before any of
 * them, so a removal does not shift the others.
 */
export function applyStructures(html: string, ops: StructureOp[]): string {
  const document = parse(html);
  const elements = elementsOf(document);
  for (const op of ops) change(document, elements, op);
  return render(document);
}

/** The text a page shows: boards are kept as written, `&amp;` included. */
function shown(source: string): string {
  return DomUtils.textContent(parseDocument(source)).trim();
}

function layerName(element: Element): string {
  const named = shown(element.attribs["data-name"] ?? "");
  if (named) return named;
  const text = shown(DomUtils.textContent(element).replace(/\s+/g, " "));
  return text ? text.slice(0, 40) : element.name;
}

function ancestorNumber(
  element: Element,
  numbers: Map<Element, number>,
): number | null {
  for (let up: Parent | null = element.parent; up; up = up.parent) {
    if (!isTag(up)) continue;
    const id = numbers.get(up);
    if (id !== undefined) return id;
  }
  return null;
}

/** The board's elements as layers, in document order (the same `data-cg` numbers). */
export function layersOf(html: string): Layer[] {
  const elements = elementsOf(parse(html));
  const numbers = new Map(
    elements.map((element, id): [Element, number] => [element, id]),
  );
  return elements.map((element, id) => ({
    id,
    tag: element.name,
    name: layerName(element),
    hidden: "hidden" in element.attribs,
    parent: ancestorNumber(element, numbers),
  }));
}
