import { canvas } from './canvas';
import { canvasButtonChildren } from './canvas-button-children';
import { carouselSettings } from './carousel-settings';
import { codeStylePopover } from './code-style-popover';
import { contextMenu } from './context-menu';
import { edgeCard } from './edge-card';
import { emptyPage } from './empty-page';
import { tables } from './tables';
import type { Scenario } from '../scenario';

/** Register a new scenario here; the index page and `?scenario=` pick it up. */
export const scenarios: ReadonlyArray<Scenario> = [canvas, contextMenu, emptyPage, edgeCard, codeStylePopover, carouselSettings, canvasButtonChildren, tables];

export const findScenario = (name: string | null): Scenario | undefined => scenarios.find((s) => s.name === name);
