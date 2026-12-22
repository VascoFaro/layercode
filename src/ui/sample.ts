import { IR_VERSION, type IRDocument, type IRNode } from '../core/ir';

const layout = (direction: 'row' | 'column', gap: number, padding: number) => ({
  kind: 'flex' as const,
  direction,
  wrap: false,
  rowGap: gap,
  columnGap: gap,
  padding: { top: padding, right: padding, bottom: padding, left: padding },
});

const base = (
  id: string,
  name: string,
  kind: IRNode['kind'],
  x: number,
  y: number,
  w: number,
  h: number,
): IRNode => ({
  id,
  name,
  kind,
  box: { x, y, width: w, height: h },
  opacity: 1,
  radius: [0, 0, 0, 0],
  fills: [],
  strokes: [],
  shadows: [],
  children: [],
});

const label = (
  id: string,
  name: string,
  characters: string,
  x: number,
  y: number,
  color: string,
  size = 14,
  weight = 400,
): IRNode => ({
  ...base(id, name, 'text', x, y, 120, 20),
  fills: [{ color, opacity: 1 }],
  text: {
    characters,
    grow: 'auto-width',
    typography: { family: 'Inter', size, weight, italic: false, align: 'left' },
  },
});

const field = (id: string, variant: string, placeholder: string, y: number): IRNode => ({
  ...base(id, `Input/${variant}`, 'board', 24, y, 312, 40),
  fills: [{ color: '#ffffff', opacity: 1 }],
  radius: [6, 6, 6, 6],
  strokes: [{ color: '#c4c7c5', opacity: 1, width: 1, style: 'solid', alignment: 'inner' }],
  children: [label(`${id}t`, 'Placeholder', placeholder, 12, 10, '#5f6368')],
});

/** Sample shown only when the UI runs outside Penpot (preview mode). */
export function sampleDocument(): IRDocument {
  const root: IRNode = {
    ...base('sample', 'Form/Login', 'board', 0, 0, 360, 360),
    fills: [{ color: '#ffffff', opacity: 1 }],
    radius: [12, 12, 12, 12],
    layout: layout('column', 12, 24),
    children: [
      label('h', 'Heading/H1', 'Sign in', 24, 24, '#1a1a1a', 24, 700),
      label('l1', 'Label/Email', 'Email', 24, 68, '#1a1a1a'),
      field('i1', 'Email', 'name@example.com', 92),
      label('l2', 'Label/Password', 'Password', 24, 144, '#1a1a1a'),
      field('i2', 'Password', 'Your password', 168),
      {
        ...base('b', 'Button/Primary', 'board', 24, 224, 312, 44),
        fills: [{ color: '#3b3fd8', opacity: 1 }],
        radius: [8, 8, 8, 8],
        layout: { ...layout('row', 0, 8), alignItems: 'center', justifyContent: 'center' },
        children: [label('bt', 'Label', 'Sign in', 0, 0, '#ffffff', 14, 600)],
      },
    ],
  };
  return { version: IR_VERSION, root, rootIsScreen: false, truncatedNodes: 0 };
}
