// A minimal runtime for the mockup boards (`*.dc.html`), so the export script can render them in a plain browser
// page (KO-014). The boards are private design source and are not in the repository; this file is ours. It
// understands what the boards use: a `<helmet>` block for the head, `{{ path }}` bindings in text and attributes,
// `<sc-if value>` and `<sc-for list as>`, React-style `onClick` handlers, and a `Component extends DCLogic` class with
// `state`, `setState()` and `renderVals()`.

const VOID_ELEMENTS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "wbr",
]);
const RAW_TEXT = new Set(["style", "script"]);
const PREFIX = "x--";
const EVENTS = {
  onclick: ["onClick", "click"],
  oncontextmenu: ["onContextMenu", "contextmenu"],
  onmouseenter: ["onMouseEnter", "mouseenter"],
  onmouseleave: ["onMouseLeave", "mouseleave"],
  onsubmit: ["onSubmit", "submit"],
  oninput: ["onInput", "input"],
  onchange: ["onChange", "change"],
  onkeydown: ["onKeyDown", "keydown"],
  onfocus: ["onFocus", "focus"],
  onblur: ["onBlur", "blur"],
};
const WHOLE = /^\s*\{\{\s*([\w$.]+)\s*\}\}\s*$/;
const ANY = /\{\{\s*([\w$.]+)\s*\}\}/g;

class DCLogic {
  constructor(props) {
    this.props = props;
    this.state = {};
  }
  setState(update) {
    const next = typeof update === "function" ? update(this.state, this.props) : update;
    this.state = { ...this.state, ...next };
    window.__mockup?.render();
  }
}

/** Every tag gets a prefix before parsing, so the HTML parser keeps the template's tree as written (no foster
 * parenting of `<sc-for>` out of a table, no `<p>` closed by a `<div>`); void elements stay void. */
function protect(html) {
  return html.replace(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)(?=[\s>/])/g, (whole, slash, name) =>
    VOID_ELEMENTS.has(name.toLowerCase()) ? whole : `<${slash}${PREFIX}${name}`,
  );
}

function lookup(scope, path) {
  let value = scope;
  for (const part of path.split(".")) {
    if (value === null || value === undefined) return undefined;
    value = value[part];
  }
  return value;
}

const blank = (value) => value === null || value === undefined || value === false;

function evaluate(text, scope) {
  const whole = WHOLE.exec(text);
  if (whole) return lookup(scope, whole[1]);
  return text.replace(ANY, (_, path) => {
    const value = lookup(scope, path);
    return blank(value) ? "" : String(value);
  });
}

function buildChildren(node, scope, parent) {
  for (const child of node.childNodes) build(child, scope, parent);
}

function buildFor(node, scope, parent) {
  const list = evaluate(node.getAttribute("list") ?? "", scope);
  const alias = node.getAttribute("as") ?? "item";
  for (const [index, item] of (Array.isArray(list) ? list : []).entries()) {
    const inner = Object.create(scope);
    inner[alias] = item;
    inner.index = index;
    buildChildren(node, inner, parent);
  }
}

function listen(element, attribute, handler) {
  const [key, type] = EVENTS[attribute];
  // A capture shows the board's preset: hover handlers would let the resting pointer change it (an edge under the
  // pointer reveals a bar, leaving a bar hides it again).
  const still = window.__mockupStill && (key === "onMouseEnter" || key === "onMouseLeave");
  if (typeof handler !== "function" || still) return;
  element.addEventListener(type, (event) => {
    if (key === "onSubmit") event.preventDefault();
    handler(event);
  });
}

function setAttribute(element, attribute, value) {
  if (blank(value)) return;
  const tag = element.localName;
  if (attribute === "value" && (tag === "input" || tag === "textarea")) {
    element.value = String(value);
    if (tag === "textarea") element.textContent = String(value);
    return;
  }
  element.setAttribute(attribute, value === true ? "" : String(value));
}

const SVG_NS = "http://www.w3.org/2000/svg";
// The HTML parser lowercases attribute names; an SVG element wants these two as written.
const SVG_ATTRIBUTES = { viewbox: "viewBox", preserveaspectratio: "preserveAspectRatio" };

function buildElement(node, name, scope, parent) {
  const inSvg = name === "svg" || parent.namespaceURI === SVG_NS;
  const element = inSvg ? document.createElementNS(SVG_NS, name) : document.createElement(name);
  for (const { name: written, value: raw } of node.attributes) {
    if (written.startsWith("hint-")) continue;
    const attribute = inSvg ? (SVG_ATTRIBUTES[written] ?? written) : written;
    const value = raw.includes("{{") ? evaluate(raw, scope) : raw;
    if (EVENTS[attribute]) listen(element, attribute, value);
    else setAttribute(element, attribute, value);
  }
  if (RAW_TEXT.has(name)) element.textContent = node.textContent;
  else buildChildren(node, scope, element);
  parent.appendChild(element);
}

function build(node, scope, parent) {
  if (node.nodeType === Node.TEXT_NODE) {
    // Text keeps the spaces around a binding ("<b>Title</b> {{ detail }}"): only an attribute takes the raw value.
    const text = node.nodeValue;
    const value = text.includes("{{")
      ? text.replace(ANY, (_, path) => {
          const found = lookup(scope, path);
          return blank(found) ? "" : String(found);
        })
      : text;
    parent.appendChild(document.createTextNode(value));
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const name = node.localName.startsWith(PREFIX)
    ? node.localName.slice(PREFIX.length)
    : node.localName;
  if (name === "sc-if") {
    if (evaluate(node.getAttribute("value") ?? "", scope)) buildChildren(node, scope, parent);
  } else if (name === "sc-for") buildFor(node, scope, parent);
  else buildElement(node, name, scope, parent);
}

/** The board's component, with its declared prop defaults and the props the export script sets. */
function createComponent(script) {
  if (!script) return null;
  const props = {};
  for (const [key, definition] of Object.entries(JSON.parse(script.dataset.props || "{}"))) {
    if (!key.startsWith("$") && definition && "default" in definition)
      props[key] = definition.default;
  }
  Object.assign(props, window.__mockupProps ?? {});
  const Component = new Function("DCLogic", `${script.textContent}\nreturn Component;`)(DCLogic);
  return new Component(props);
}

function start() {
  // The export script moves the `<x-dc>` block into a raw-text script, so the browser has not parsed it yet.
  const source = document.querySelector('script[type="text/x-dc-template"]').textContent;
  const helmet = /<helmet>([\s\S]*?)<\/helmet>/i.exec(source);
  if (helmet) document.head.insertAdjacentHTML("beforeend", helmet[1]);
  const body = source.replace(/<helmet>[\s\S]*?<\/helmet>/i, "");
  const template = new DOMParser().parseFromString(
    `<body>${protect(body)}</body>`,
    "text/html",
  ).body;
  const root = document.createElement("div");
  root.style.display = "contents";
  document.body.prepend(root);
  const component = createComponent(document.querySelector("script[data-dc-script]"));
  const render = () => {
    const fragment = document.createDocumentFragment();
    buildChildren(template, component ? component.renderVals() : {}, fragment);
    root.replaceChildren(fragment);
  };
  window.__mockup = { render, component };
  render();
  component?.componentDidMount?.();
  document.documentElement.dataset.mockupReady = "true";
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
else start();
