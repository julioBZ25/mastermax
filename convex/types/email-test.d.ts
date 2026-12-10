import type { AnyTestConvex } from './auth-test';

export type SentEmail = {
  from: string;
  to: string[];
  subject?: string;
  html?: string;
  text?: string;
};
export function registerEmail(t: AnyTestConvex, name?: string): void;
export function registerResendStub(t: AnyTestConvex, name?: string): void;
export function sentEmails(t: AnyTestConvex, name?: string): Promise<SentEmail[]>;
