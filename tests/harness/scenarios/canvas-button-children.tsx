import { StageHost } from '../stage';
import { seedEditor } from '../seed';
import { buttonChildrenTree } from '../trees';
import type { Scenario } from '../scenario';

export const canvasButtonChildren: Scenario = {
  name: 'canvas-button-children',
  description: 'CanvasStage: a Button holding an Icon and a Span (as page code builds it) next to a plain-label Button.',
  seed: () => seedEditor({ elements: buttonChildrenTree() }),
  render: () => <StageHost />,
};
