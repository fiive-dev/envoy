// The credit line uploads add to a build's Notes (fiive-dev/envoy#11):
// "Shared via envoy from <page>", with only the page's origin and path.

import { escapeXml } from './xml';

/** The page address that goes in the credit: origin and path, no query or fragment. */
export function creditAddress(pageUrl: string): string | null {
  try {
    const u = new URL(pageUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.origin + u.pathname;
  } catch {
    return null;
  }
}

export const creditLine = (address: string) => `Shared via envoy from ${address}`;

export class CreditError extends Error {}

/** The build XML with the credit line at the end of its Notes, once. Throws
 * CreditError when it can't place the line (the reader expects it there). */
export function withCredit(xml: string, pageUrl: string): string {
  const address = creditAddress(pageUrl);
  if (!address) throw new CreditError('the page address can\'t be credited');
  const plain = creditLine(address);
  const line = escapeXml(plain);
  if (xml.includes(line) || xml.includes(plain)) return xml;
  if (/<Notes\s*\/>/.test(xml)) return xml.replace(/<Notes\s*\/>/, `<Notes>${line}</Notes>`);
  const notes = xml.match(/<Notes>([\s\S]*?)<\/Notes>/);
  if (notes) {
    // Inside CDATA the line goes in as plain text, before the section ends.
    // (A URL's path percent-encodes ">", so the line can't contain "]]>".)
    const body = notes[1]!;
    const end = body.lastIndexOf(']]>');
    const next = end >= 0 && body.trimEnd().endsWith(']]>')
      ? `${body.slice(0, end)}\n\n${plain}]]>${body.slice(end + 3)}`
      : `${body}\n\n${line}`;
    return xml.replace(notes[0], () => `<Notes>${next}</Notes>`);
  }
  const root = /<\/(PathOfBuilding2?)>\s*$/;
  if (!root.test(xml)) throw new CreditError('the build has no place for notes');
  return xml.replace(root, (_m, name: string) => `<Notes>${line}</Notes>\n</${name}>`);
}
