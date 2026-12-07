import type { EditorElement } from '@webbuilder/site-runtime/types/global.type';
import { StageHost } from '../stage';
import { PAGE_ID, seedEditor } from '../seed';
import type { Scenario } from '../scenario';

const base = { content: '', pageId: PAGE_ID, styles: {} } as const;

const OPEN_STYLE = "{ width: 1180, maxWidth: '96vw', padding: 0 }";

/** Section > anchor Button + Popover whose code-bound style (1180px) disagrees with its w-[473px] class. */
function codeStylePopoverTree(): EditorElement[] {
  return [
    {
      ...base,
      id: 'section',
      type: 'Section',
      settings: null,
      tailwindStyles: 'p-6',
      elements: [
        { ...base, id: 'anchor', type: 'Button', parentId: 'section', content: 'Menu', settings: null },
        {
          ...base,
          id: 'popover',
          type: 'Popover',
          parentId: 'section',
          tailwindStyles: 'max-w-[96vw] p-0 bg-white w-[473px]',
          settings: {
            anchorId: 'anchor',
            side: 'bottom',
            align: 'start',
            codeProps: [
              'open={isMenuOpen}',
              `style={isMenuOpen ? ${OPEN_STYLE} : ${OPEN_STYLE}}`,
            ],
          },
          elements: [
            { ...base, id: 'popover-text', type: 'Text', parentId: 'popover', content: 'Popover body', settings: null },
          ],
        },
      ],
    } as unknown as EditorElement,
  ];
}

export const codeStylePopover: Scenario = {
  name: 'code-style-popover',
  description: 'Popover with a code-bound style={...} width; selected so it opens on the canvas.',
  seed: () => seedEditor({ elements: codeStylePopoverTree(), selectedElementId: 'popover' }),
  render: () => <StageHost />,
};
