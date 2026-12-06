import type { PageFinds } from './core/find';

/** Content script → background: what this tab's page holds now. */
export interface FoundMessage {
  type: 'found';
  finds: PageFinds;
}

export const isFoundMessage = (m: unknown): m is FoundMessage =>
  typeof m === 'object' && m !== null && (m as { type?: unknown }).type === 'found' &&
  typeof (m as { finds?: unknown }).finds === 'object';
