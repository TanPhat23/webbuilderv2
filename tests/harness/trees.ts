import type { EditorElement } from '@webbuilder/site-runtime/types/global.type';
import { PAGE_ID } from './seed';

const base = { content: '', pageId: PAGE_ID, settings: null } as const;

const text = (id: string, content: string): EditorElement => ({
  ...base,
  id,
  type: 'Text',
  content,
  parentId: 'frame',
  styles: {
    default: { color: 'rgb(255, 0, 0)', padding: '16px', margin: '0px', fontSize: '24px' },
    md: { color: 'rgb(0, 0, 255)' },
  },
}) as unknown as EditorElement;

/** Section > grid Frame > two Text children; the grid goes two-column and the text blue from md up. */
export function sectionGridTree(): EditorElement[] {
  return [
    {
      ...base,
      id: 'section',
      type: 'Section',
      styles: { default: { padding: '24px', width: '100%' } },
      elements: [
        {
          ...base,
          id: 'frame',
          type: 'Frame',
          parentId: 'section',
          styles: {
            default: { display: 'grid', gridTemplateColumns: '1fr', gap: '12px', width: '100%' },
            md: { gridTemplateColumns: '1fr 1fr' },
          },
          elements: [text('text-1', 'First text'), text('text-2', 'Second text')],
        },
      ],
    } as unknown as EditorElement,
  ];
}

/** Section > two Buttons: one built from code with an Icon and a Span inside, one plain label. */
export function buttonChildrenTree(): EditorElement[] {
  return [
    {
      ...base,
      id: 'section',
      type: 'Section',
      styles: { default: { padding: '24px', width: '100%', display: 'flex', gap: '12px' } },
      elements: [
        {
          ...base,
          id: 'btn-kids',
          type: 'Button',
          parentId: 'section',
          tailwindStyles: 'inline-flex items-center gap-2 px-4 py-2 border',
          elements: [
            { ...base, id: 'btn-icon', type: 'Icon', parentId: 'btn-kids', settings: { iconName: 'heart', size: 18 } },
            { ...base, id: 'btn-text', type: 'Span', parentId: 'btn-kids', content: 'Yêu thích' },
          ],
        },
        { ...base, id: 'btn-plain', type: 'Button', parentId: 'section', content: 'Plain label', tailwindStyles: 'px-4 py-2 border' },
      ],
    } as unknown as EditorElement,
  ];
}

export const SECTION_GRID_CSS = '#frame-marker{outline:1px solid red}';

/**
 * Section "Menu" > card Frame > cover Frame > caption Text, where each child exactly
 * fills its parent (no padding or margin), so only the innermost one can be clicked.
 */
export function edgeToEdgeCardTree(): EditorElement[] {
  const fill = { width: '100%', height: '100%', padding: '0px', margin: '0px' };
  return [
    {
      ...base,
      id: 'section',
      type: 'Section',
      name: 'Menu',
      styles: { default: { padding: '24px', width: '100%' } },
      elements: [
        {
          ...base,
          id: 'card',
          type: 'Frame',
          parentId: 'section',
          styles: { default: { width: '400px', height: '200px', padding: '0px', margin: '0px' } },
          elements: [
            {
              ...base,
              id: 'cover',
              type: 'Frame',
              parentId: 'card',
              styles: { default: { ...fill, backgroundColor: 'rgb(30, 64, 175)' } },
              elements: [
                {
                  ...base,
                  id: 'caption',
                  type: 'Text',
                  content: 'Cardamom Kouign-Amann',
                  parentId: 'cover',
                  styles: { default: { ...fill, color: 'rgb(255, 255, 255)', fontSize: '20px' } },
                },
              ],
            },
          ],
        },
      ],
    } as unknown as EditorElement,
  ];
}
