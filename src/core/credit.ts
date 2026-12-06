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

/** The build XML with the credit line at the end of its Notes, once. */
export function withCredit(xml: string, pageUrl: string): string {
  const address = creditAddress(pageUrl);
  if (!address) return xml;
  const line = escapeXml(creditLine(address));
  if (xml.includes(line)) return xml;
  if (/<Notes\s*\/>/.test(xml)) return xml.replace(/<Notes\s*\/>/, `<Notes>${line}</Notes>`);
  if (/<\/Notes>/.test(xml)) return xml.replace(/<\/Notes>/, `\n\n${line}</Notes>`);
  return xml.replace(/<\/(PathOfBuilding2?)>\s*$/, `<Notes>${line}</Notes>\n</$1>`);
}
