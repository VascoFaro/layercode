import type { Penpot } from '@penpot/plugin-types';
import { createPlugin, type PenpotApi } from './plugin';

declare const penpot: Penpot;

// The Penpot object is structurally compatible with the subset in PenpotApi.
createPlugin(penpot as unknown as PenpotApi);
