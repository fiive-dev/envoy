// A small XML reader for Path of Building documents. The core can't use
// DOMParser: Chrome runs the background script as a service worker, which has
// no DOM. PoB writes plain XML (elements, attributes, text, the five standard
// entities), so this reads that and skips comments, processing instructions,
// CDATA markers and doctypes.

export interface XmlElement {
  name: string;
  attrs: Record<string, string>;
  children: XmlElement[];
  text: string;
}

export class XmlError extends Error {}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|\w+);/g, (whole, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
    }
    return Object.hasOwn(ENTITIES, e) ? ENTITIES[e]! : whole;
  });
}

export function escapeXml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

const NAME = /[A-Za-z_][\w.:-]*/y;
const ATTR = /\s*([A-Za-z_][\w.:-]*)\s*=\s*("([^"]*)"|'([^']*)')/y;

/** Parses a whole document and returns its root element. Throws XmlError. */
export function parseXml(xml: string): XmlElement {
  let i = 0;
  const stack: XmlElement[] = [];
  let root: XmlElement | null = null;

  const skipTo = (end: string) => {
    const j = xml.indexOf(end, i);
    if (j < 0) throw new XmlError(`unclosed ${end}`);
    i = j + end.length;
  };

  while (i < xml.length) {
    const lt = xml.indexOf('<', i);
    const textEnd = lt < 0 ? xml.length : lt;
    if (textEnd > i) {
      const text = xml.slice(i, textEnd);
      if (stack.length) stack[stack.length - 1]!.text += decodeEntities(text);
      else if (text.trim()) throw new XmlError('text outside the root element');
    }
    if (lt < 0) break;
    i = lt;

    if (xml.startsWith('<!--', i)) { skipTo('-->'); continue; }
    if (xml.startsWith('<?', i)) { skipTo('?>'); continue; }
    if (xml.startsWith('<![CDATA[', i)) {
      const j = xml.indexOf(']]>', i);
      if (j < 0) throw new XmlError('unclosed CDATA');
      if (stack.length) stack[stack.length - 1]!.text += xml.slice(i + 9, j);
      i = j + 3;
      continue;
    }
    if (xml.startsWith('<!', i)) { skipTo('>'); continue; }

    if (xml[i + 1] === '/') {
      NAME.lastIndex = i + 2;
      const m = NAME.exec(xml);
      const open = stack.pop();
      if (!m || !open || open.name !== m[0]) throw new XmlError(`unexpected </${m?.[0] ?? ''}>`);
      i = NAME.lastIndex;
      skipTo('>');
      continue;
    }

    NAME.lastIndex = i + 1;
    const m = NAME.exec(xml);
    if (!m) throw new XmlError('bad element name');
    i = NAME.lastIndex;
    const el: XmlElement = { name: m[0], attrs: {}, children: [], text: '' };
    for (;;) {
      ATTR.lastIndex = i;
      const a = ATTR.exec(xml);
      if (!a) break;
      el.attrs[a[1]!] = decodeEntities(a[3] ?? a[4] ?? '');
      i = ATTR.lastIndex;
    }
    while (xml[i] === ' ' || xml[i] === '\n' || xml[i] === '\r' || xml[i] === '\t') i++;
    const selfClosing = xml.startsWith('/>', i);
    if (!selfClosing && xml[i] !== '>') throw new XmlError(`bad tag <${el.name}>`);
    i += selfClosing ? 2 : 1;

    if (stack.length) stack[stack.length - 1]!.children.push(el);
    else if (root) throw new XmlError('more than one root element');
    else root = el;
    if (!selfClosing) stack.push(el);
  }

  if (stack.length) throw new XmlError(`unclosed <${stack[stack.length - 1]!.name}>`);
  if (!root) throw new XmlError('no root element');
  return root;
}

export const child = (el: XmlElement | undefined, name: string) =>
  el?.children.find((c) => c.name === name);
export const childrenNamed = (el: XmlElement | undefined, name: string) =>
  el?.children.filter((c) => c.name === name) ?? [];
