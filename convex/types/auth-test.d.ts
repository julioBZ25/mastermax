/**
 * Los ayudantes de prueba de Convex Auth se publican como código TypeScript
 * (no .d.ts) y no compilan con nuestras opciones estrictas. Estas declaraciones
 * tipan solo lo que usamos (ver `paths` en tsconfig.json); en ejecución,
 * Vitest carga los módulos reales.
 */
import type { TestConvex } from 'convex-test';
import type { GenericSchema, SchemaDefinition } from 'convex/server';

export type AnyTestConvex = TestConvex<SchemaDefinition<GenericSchema, boolean>>;
export function registerCore(t: AnyTestConvex, name?: string): void;
export function sessionIdentity(tokens: { accessToken: string }): { subject: string };
