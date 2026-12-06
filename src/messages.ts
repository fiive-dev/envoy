import type { PageFinds } from './core/find';

/** Content script → background: what this tab's page holds now. */
export interface FoundMessage {
  type: 'found';
  finds: PageFinds;
}

export const isFoundMessage = (m: unknown): m is FoundMessage =>
  typeof m === 'object' && m !== null && (m as { type?: unknown }).type === 'found' &&
  typeof (m as { finds?: unknown }).finds === 'object';

/** Popup → background: the code behind a found build's link. */
export interface CodeBehindMessage {
  type: 'code-behind';
  link: string;
  /** How to build planner builds (#27): with gear and skills, or trees only. */
  planners?: 'on' | 'trees';
}

export const isCodeBehindMessage = (m: unknown): m is CodeBehindMessage =>
  typeof m === 'object' && m !== null && (m as { type?: unknown }).type === 'code-behind' &&
  typeof (m as { link?: unknown }).link === 'string';

/** Popup → background: upload this build to pobb.in (only ever on a click). */
export interface UploadMessage {
  type: 'upload';
  code: string;
  creditPage?: string;
}

export const isUploadMessage = (m: unknown): m is UploadMessage =>
  typeof m === 'object' && m !== null && (m as { type?: unknown }).type === 'upload' &&
  typeof (m as { code?: unknown }).code === 'string' &&
  ['string', 'undefined'].includes(typeof (m as { creditPage?: unknown }).creditPage);
