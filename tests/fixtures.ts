import type { IRDocument, IRNode } from '../src/core/ir';
import { child, doc, flex, node, pad, resetIds, text } from './builders';

const PRIMARY = '#1a73e8';

function button(label: string, variant = 'Primary', o: { x?: number; y?: number } = {}): IRNode {
  return node(
    `Button/${variant}`,
    'board',
    {
      ...o,
      w: 120,
      h: 40,
      fill: PRIMARY,
      radius: [6, 6, 6, 6],
      layout: flex({ justifyContent: 'center', alignItems: 'center', padding: pad(8, 16) }),
    },
    [text('Label', label, { color: '#ffffff', t: { weight: 600 } })],
  );
}

function input(variant: string, placeholder: string, o: { x?: number; y?: number } = {}): IRNode {
  return node(
    `Input/${variant}`,
    'board',
    {
      ...o,
      w: 280,
      h: 40,
      fill: '#ffffff',
      radius: [4, 4, 4, 4],
      strokes: [{ color: '#c4c7c5', opacity: 1, width: 1, style: 'solid', alignment: 'inner' }],
    },
    [text('Placeholder', placeholder, { x: 12, y: 10, color: '#5f6368' })],
  );
}

export const fixtures: Record<string, () => IRDocument> = {
  'simple-button': () => {
    resetIds();
    return doc(button('Save changes'));
  },
  'search-field': () => {
    resetIds();
    return doc(input('Search', 'Search tasks'));
  },
  'login-form': () => {
    resetIds();
    return doc(
      node(
        'Form/Login',
        'board',
        {
          w: 360,
          h: 320,
          fill: '#ffffff',
          layout: flex({ direction: 'column', rowGap: 12, padding: pad(24) }),
        },
        [
          node('Heading/H1', 'text', {
            w: 200,
            h: 32,
            fills: [{ color: '#1a1a1a', opacity: 1 }],
            text: {
              characters: 'Sign in',
              typography: { family: 'Inter', size: 24, weight: 700, italic: false, align: 'left' },
              grow: 'auto-width',
            },
          }),
          text('Label/Email', 'Email', { x: 24, y: 80 }),
          input('Email', 'name@example.com', { x: 24, y: 104 }),
          text('Label/Password', 'Password', { x: 24, y: 152 }),
          input('Password', 'Your password', { x: 24, y: 176 }),
          node(
            'Checkbox/Remember',
            'board',
            { w: 160, h: 24, layout: flex({ columnGap: 8, alignItems: 'center' }) },
            [
              node('Box', 'rectangle', {
                w: 16,
                h: 16,
                strokes: [
                  { color: '#5f6368', opacity: 1, width: 1, style: 'solid', alignment: 'inner' },
                ],
              }),
              text('Label', 'Remember me'),
            ],
          ),
          button('Sign in'),
        ],
      ),
    );
  },
  'user-profile': () => {
    resetIds();
    return doc(
      node(
        'Card/Profile',
        'board',
        {
          w: 320,
          h: 120,
          fill: '#ffffff',
          radius: [8, 8, 8, 8],
          shadows: [
            { inset: false, x: 0, y: 2, blur: 8, spread: 0, color: '#000000', opacity: 0.15 },
          ],
          layout: flex({ columnGap: 16, padding: pad(16), alignItems: 'center' }),
        },
        [
          node('Image/Avatar', 'image', { w: 64, h: 64, radius: [32, 32, 32, 32] }),
          node(
            'Info',
            'board',
            { w: 200, h: 60, layout: flex({ direction: 'column', rowGap: 4 }) },
            [
              node('Heading/H3', 'text', {
                w: 160,
                h: 24,
                text: {
                  characters: 'Ada Lovelace',
                  typography: {
                    family: 'Inter',
                    size: 18,
                    weight: 700,
                    italic: false,
                    align: 'left',
                  },
                  grow: 'auto-width',
                },
                fills: [{ color: '#1a1a1a', opacity: 1 }],
              }),
              text('Role', 'Mathematician', { color: '#5f6368' }),
            ],
          ),
        ],
      ),
    );
  },
  'settings-page': () => {
    resetIds();
    const row = (label: string, y: number) =>
      node(
        `Row ${label}`,
        'board',
        {
          y,
          w: 520,
          h: 48,
          layout: flex({ justifyContent: 'space-between', alignItems: 'center' }),
        },
        [
          text('Label', label),
          node('Checkbox/Toggle', 'board', { w: 120, h: 24, layout: flex({ columnGap: 8 }) }, [
            node('Box', 'rectangle', { w: 16, h: 16 }),
            text('Label', 'Enabled'),
          ]),
        ],
      );
    return doc(
      node(
        'Settings',
        'board',
        {
          w: 600,
          h: 400,
          fill: '#f8f9fa',
          layout: flex({ direction: 'column', rowGap: 8, padding: pad(40, 40) }),
        },
        [
          node('Heading/H1', 'text', {
            w: 200,
            h: 36,
            text: {
              characters: 'Settings',
              typography: { family: 'Inter', size: 28, weight: 700, italic: false, align: 'left' },
              grow: 'auto-width',
            },
            fills: [{ color: '#202124', opacity: 1 }],
          }),
          row('Notifications', 60),
          row('Dark mode', 110),
          row('Auto-save', 160),
        ],
      ),
      true,
    );
  },
  'task-dashboard': () => {
    resetIds();
    const task = (title: string, status: string, y: number) =>
      node(
        'Task row',
        'board',
        {
          y,
          w: 520,
          h: 48,
          fill: '#ffffff',
          radius: [6, 6, 6, 6],
          layout: flex({ alignItems: 'center', columnGap: 12, padding: pad(8, 12) }),
        },
        [
          text('Title', title, { w: 300 }),
          node(
            'Badge/Status',
            'board',
            {
              w: 80,
              h: 24,
              fill: '#e6f4ea',
              radius: [12, 12, 12, 12],
              layout: flex({ justifyContent: 'center', alignItems: 'center' }),
            },
            [text('Label', status, { color: '#0d652d', t: { size: 12 } })],
          ),
        ],
      );
    return doc(
      node(
        'Task list',
        'board',
        {
          w: 600,
          h: 360,
          fill: '#f1f3f4',
          layout: flex({ direction: 'column', rowGap: 8, padding: pad(24) }),
        },
        [
          node('Heading/H2', 'text', {
            w: 200,
            h: 28,
            text: {
              characters: 'Today',
              typography: { family: 'Inter', size: 20, weight: 700, italic: false, align: 'left' },
              grow: 'auto-width',
            },
            fills: [{ color: '#202124', opacity: 1 }],
          }),
          task('Write documentation', 'Done', 40),
          task('Review pull request', 'Open', 96),
          task('Plan next sprint', 'Open', 152),
          task('Fix flaky test', 'Blocked', 208),
        ],
      ),
      true,
    );
  },
  'data-table': () => {
    resetIds();
    const cell = (v: string, x: number) =>
      node(
        'Cell',
        'board',
        { x, w: 120, h: 32, layout: flex({ alignItems: 'center', padding: pad(0, 8) }) },
        [text('Value', v)],
      );
    const row = (name: string, a: string, b: string, c: string, y: number) =>
      node(name, 'board', { y, w: 360, h: 32, layout: flex() }, [
        cell(a, 0),
        cell(b, 120),
        cell(c, 240),
      ]);
    return doc(
      node(
        'Table/Default',
        'board',
        { w: 360, h: 96, fill: '#ffffff', layout: flex({ direction: 'column' }) },
        [
          row('Row/Header', 'Name', 'Owner', 'Status', 0),
          row('Row', 'Alpha', 'Sam', 'Open', 32),
          row('Row', 'Beta', 'Kim', 'Done', 64),
        ],
      ),
    );
  },
  'filter-toolbar': () => {
    resetIds();
    return doc(
      node(
        'Header/Toolbar',
        'board',
        {
          w: 640,
          h: 56,
          fill: '#ffffff',
          layout: flex({ alignItems: 'center', columnGap: 12, padding: pad(8, 16) }),
        },
        [
          input('Search', 'Filter tasks', { x: 16, y: 8 }),
          button('Apply', 'Primary', { x: 308, y: 8 }),
          button('Reset', 'Secondary', { x: 440, y: 8 }),
        ],
      ),
    );
  },
  'modal-dialog': () => {
    resetIds();
    return doc(
      node(
        'Dialog/Confirm',
        'board',
        {
          w: 400,
          h: 200,
          fill: '#ffffff',
          radius: [12, 12, 12, 12],
          layout: flex({ direction: 'column', rowGap: 16, padding: pad(24) }),
        },
        [
          node('Heading/H2', 'text', {
            w: 300,
            h: 28,
            text: {
              characters: 'Delete this item?',
              typography: { family: 'Inter', size: 20, weight: 700, italic: false, align: 'left' },
              grow: 'auto-width',
            },
            fills: [{ color: '#202124', opacity: 1 }],
          }),
          text('Body', 'This action cannot be undone.', { w: 340, h: 40 }),
          node(
            'Actions',
            'board',
            { w: 352, h: 40, layout: flex({ justifyContent: 'end', columnGap: 8 }) },
            [button('Cancel', 'Secondary'), button('Delete', 'Primary')],
          ),
        ],
      ),
    );
  },
  'responsive-cards': () => {
    resetIds();
    const card = (t: string) =>
      node(
        'Card/Default',
        'board',
        {
          w: 180,
          h: 120,
          fill: '#ffffff',
          radius: [8, 8, 8, 8],
          childLayout: child({ horizontalSizing: 'fill' }),
          layout: flex({ direction: 'column', padding: pad(16), rowGap: 8 }),
        },
        [
          text('Title', t, { t: { weight: 700 } }),
          text('Body', 'Short description', { color: '#5f6368' }),
        ],
      );
    return doc(
      node('Card grid', 'board', { w: 600, h: 140, layout: flex({ columnGap: 16, wrap: true }) }, [
        card('One'),
        card('Two'),
        card('Three'),
      ]),
    );
  },
  'nested-flex': () => {
    resetIds();
    return doc(
      node(
        'Layout',
        'board',
        { w: 400, h: 200, layout: flex({ direction: 'column', rowGap: 8, padding: pad(8) }) },
        [
          node(
            'Container/Row',
            'board',
            {
              w: 384,
              h: 80,
              childLayout: child({ horizontalSizing: 'fill' }),
              layout: flex({ columnGap: 8, justifyContent: 'space-between' }),
            },
            [
              node('Left', 'board', { w: 100, h: 60, fill: '#e8eaed' }),
              node('Right', 'board', { w: 100, h: 60, fill: '#e8eaed' }),
            ],
          ),
          node(
            'Container/Column',
            'board',
            {
              w: 384,
              h: 80,
              layout: flex({ direction: 'column', rowGap: 4, alignItems: 'center' }),
            },
            [text('A', 'First'), text('B', 'Second')],
          ),
        ],
      ),
    );
  },
  'css-grid': () => {
    resetIds();
    const cell = (n: string, r: number, c: number) =>
      node(n, 'board', {
        w: 90,
        h: 60,
        fill: '#e8eaed',
        childLayout: child({ cell: { row: r, rowSpan: 1, column: c, columnSpan: 1 } }),
      });
    return doc(
      node(
        'Container/Grid',
        'board',
        {
          w: 300,
          h: 140,
          layout: {
            ...flex({ columnGap: 8, rowGap: 8, padding: pad(8) }),
            kind: 'grid',
            columns: [
              { type: 'flex', value: 1 },
              { type: 'flex', value: 1 },
              { type: 'flex', value: 1 },
            ],
            rows: [
              { type: 'fixed', value: 60 },
              { type: 'fixed', value: 60 },
            ],
          },
        },
        [cell('A', 1, 1), cell('B', 1, 2), cell('C', 1, 3), cell('D', 2, 1)],
      ),
    );
  },
  'repeated-components': () => {
    resetIds();
    const item = (t: string, y: number) =>
      node('List item', 'board', { y, w: 300, h: 32, layout: flex({ alignItems: 'center' }) }, [
        text('Name', t),
      ]);
    return doc(
      node('List/Default', 'board', { w: 300, h: 128, layout: flex({ direction: 'column' }) }, [
        item('Alpha', 0),
        item('Beta', 32),
        item('Gamma', 64),
        item('Delta', 96),
      ]),
    );
  },
  'inventory-list': () => {
    resetIds();
    const row = (name: string, qty: string, y: number) =>
      node(
        'Inventory row',
        'board',
        { y, w: 360, h: 40, layout: flex({ alignItems: 'center', columnGap: 12 }) },
        [
          text('Id', name.slice(0, 3).toUpperCase(), { w: 40 }),
          text('Name', name, { w: 140 }),
          text('Quantity', qty, { w: 60 }),
          node('Button/Remove', 'board', { w: 72, h: 28, fill: '#d93025', layout: flex() }, [
            text('Label', 'Remove', { color: '#ffffff' }),
          ]),
        ],
      );
    return doc(
      node('Inventory', 'board', { w: 360, h: 160, layout: flex({ direction: 'column' }) }, [
        row('Cable', '12', 0),
        row('Adapter', '4', 40),
        row('Monitor', '7', 80),
        row('Keyboard', '19', 120),
      ]),
    );
  },
  typography: () => {
    resetIds();
    return doc(
      node(
        'Article',
        'board',
        { w: 420, h: 220, layout: flex({ direction: 'column', rowGap: 8 }) },
        [
          node('Heading/H1', 'text', {
            w: 400,
            h: 40,
            text: {
              characters: 'A long title',
              typography: {
                family: 'Playfair Display',
                size: 32,
                weight: 700,
                italic: false,
                lineHeight: 1.2,
                letterSpacing: -0.5,
                align: 'left',
              },
              grow: 'auto-height',
            },
            fills: [{ color: '#202124', opacity: 1 }],
          }),
          node('Paragraph', 'text', {
            w: 400,
            h: 80,
            text: {
              characters:
                'First line\nSecond line with <b>markup</b> and {{ 1 + 1 }} and @if (x) { y }',
              typography: {
                family: 'Inter',
                size: 16,
                weight: 400,
                italic: true,
                lineHeight: 1.5,
                align: 'justify',
                transform: 'capitalize',
                decoration: 'underline',
              },
              grow: 'auto-height',
            },
            fills: [{ color: '#3c4043', opacity: 1 }],
          }),
        ],
      ),
    );
  },
  'large-selection': () => {
    resetIds();
    const rows = Array.from({ length: 120 }, (_, i) =>
      node(`Row ${i}`, 'board', { y: i * 20, w: 300, h: 20 }, [text('T', `Item ${i}`)]),
    );
    return doc(
      node('Large', 'board', { w: 300, h: 2400, layout: flex({ direction: 'column' }) }, rows),
    );
  },
  'empty-board': () => {
    resetIds();
    return doc(node('Empty', 'board', { w: 100, h: 100 }));
  },
  'hostile-input': () => {
    resetIds();
    return doc(
      node(
        'Form/"><script>alert(1)</script>',
        'board',
        { w: 300, h: 200, layout: flex({ direction: 'column', rowGap: 8 }) },
        [
          text('Heading/H1', "{{ constructor.constructor('alert(1)')() }}", { w: 280 }),
          text('Label/@if (true) {', '</p><img src=x onerror=alert(1)> @for (a of b; track a) {', {
            w: 280,
          }),
          node('Input/Email', 'board', { w: 280, h: 40, fill: '#ffffff' }, [
            text('P', '"; DROP TABLE users; -- \\u2028 ${process.env.SECRET}', { x: 8, y: 10 }),
          ]),
          node('Image/"onerror="x', 'image', { w: 40, h: 40 }),
          node('Button/Primary', 'board', { w: 100, h: 40, fill: '#1a73e8' }, [
            text('L', "Save' + alert(1) + '", { color: '#ffffff' }),
          ]),
        ],
      ),
    );
  },
  'unsupported-elements': () => {
    resetIds();
    return doc(
      node('Misc', 'board', { w: 200, h: 200, fill: '#ffffff' }, [
        node('Vector 1', 'path', {
          x: 0,
          y: 0,
          w: 24,
          h: 24,
          fills: [{ color: '#000000', opacity: 1 }],
        }),
        node('Mystery', 'unknown', { x: 50, y: 50, w: 40, h: 40 }),
        node('Group', 'group', { x: 100, y: 100, w: 50, h: 50 }, [
          node('Rectangle 4', 'rectangle', {
            w: 50,
            h: 50,
            fills: [
              { color: '#ff0000', opacity: 0.5 },
              { color: '#00ff00', opacity: 1 },
            ],
          }),
        ]),
      ]),
    );
  },
};

export const fixtureNames = Object.keys(fixtures);
