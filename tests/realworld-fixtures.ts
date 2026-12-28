import type { IRDocument, IRNode, IRStroke } from '../src/core/ir';
import { doc, flex, node, pad, resetIds, text } from './builders';

/**
 * Synthetic designs shaped like real dashboards: auto-width text whose width follows its
 * content, alternating row backgrounds, status colours, add and remove actions on the same
 * entity, and filters. Content is neutral sample data. Used by unit tests and the Angular
 * compatibility harness.
 */

const stroke: IRStroke[] = [
  { color: '#c4c7c5', opacity: 1, width: 1, style: 'solid', alignment: 'inner' },
];

/** Auto-width text sized like Penpot sizes it: the width follows the characters. */
function label(name: string, characters: string, color = '#1a1a1a', size = 14): IRNode {
  return text(name, characters, {
    w: Math.round(characters.length * size * 0.55),
    h: Math.round(size * 1.4),
    color,
    t: { size },
  });
}

function button(name: string, caption: string, primary = false, w = 136): IRNode {
  return node(
    name,
    'board',
    {
      w,
      h: 36,
      fill: primary ? '#1a73e8' : '#ffffff',
      radius: [6, 6, 6, 6],
      strokes: primary ? [] : stroke,
      layout: flex({ justifyContent: 'center', alignItems: 'center', padding: pad(8, 16) }),
    },
    [label('Label', caption, primary ? '#ffffff' : '#1a1a1a')],
  );
}

function box(name: string, placeholder: string, w: number): IRNode {
  return node(name, 'board', { w, h: 36, fill: '#ffffff', radius: [4, 4, 4, 4], strokes: stroke }, [
    {
      ...label('Placeholder', placeholder, '#5f6368'),
      box: { x: 12, y: 8, width: 120, height: 20 },
    },
  ]);
}

function hbox(name: string, w: number, h: number, children: IRNode[], gap = 12): IRNode {
  return node(
    name,
    'board',
    { w, h, layout: flex({ alignItems: 'center', columnGap: gap }) },
    children,
  );
}

const STATUS_COLOR: Record<string, string> = {
  Online: '#137333',
  Offline: '#c5221f',
  Maintenance: '#b06000',
};

const COLUMNS: [string, number][] = [
  ['Device ID', 120],
  ['Name', 200],
  ['Type', 140],
  ['Location', 160],
  ['Status', 140],
];

function cell(name: string, value: string, w: number, color?: string): IRNode {
  return node(
    name,
    'board',
    { w, h: 44, layout: flex({ alignItems: 'center', padding: pad(0, 12) }) },
    [label(name, value, color)],
  );
}

/**
 * The equipment dashboard that showed the defects: four equipment rows with alternating
 * backgrounds and status colours, "Add device" and "Remove device" buttons, a "Remove device"
 * confirmation dialog, a search box, a status filter and a reset button.
 */
function equipmentDashboard(): IRDocument {
  resetIds();
  const devices: [string, string, string, string, string][] = [
    ['DEV-001', 'Pump controller', 'Controller', 'Building A', 'Online'],
    ['DEV-002', 'Air handler', 'HVAC', 'Building B', 'Offline'],
    ['DEV-003', 'Door sensor', 'Sensor', 'Building A', 'Online'],
    ['DEV-004', 'Backup generator', 'Power', 'Yard', 'Maintenance'],
  ];
  const deviceRow = (values: string[], i: number) =>
    node(
      'Device row',
      'board',
      {
        w: 760,
        h: 44,
        fill: i % 2 === 0 ? '#ffffff' : '#f8f9fa',
        layout: flex({ alignItems: 'center' }),
      },
      COLUMNS.map(([col, w], c) =>
        cell(
          col,
          values[c] as string,
          w,
          col === 'Status' ? STATUS_COLOR[values[c] as string] : undefined,
        ),
      ),
    );
  return doc(
    node(
      'Equipment dashboard',
      'board',
      {
        w: 800,
        h: 620,
        fill: '#ffffff',
        layout: flex({ direction: 'column', rowGap: 16, padding: pad(20) }),
      },
      [
        hbox('Header', 760, 40, [
          label('Heading/H1', 'Equipment', '#1a1a1a', 24),
          button('Button/Add device', 'Add device', true),
          button('Button/Remove device', 'Remove device'),
        ]),
        hbox('Filters', 760, 40, [
          box('Input/Search', 'Search devices', 280),
          box('Select/Status', 'All statuses', 180),
          button('Button/Reset filters', 'Reset filters'),
        ]),
        node(
          'Table/Equipment',
          'board',
          { w: 760, h: 220, strokes: stroke, layout: flex({ direction: 'column' }) },
          [
            node(
              'Row/Header',
              'board',
              { w: 760, h: 44, fill: '#f1f3f4', layout: flex({ alignItems: 'center' }) },
              COLUMNS.map(([col, w]) => cell(`${col} head`, col, w)),
            ),
            ...devices.map(deviceRow),
          ],
        ),
        node(
          'Dialog/Remove device',
          'board',
          {
            w: 380,
            h: 170,
            fill: '#ffffff',
            layout: flex({ direction: 'column', rowGap: 12, padding: pad(24) }),
          },
          [
            label('Heading/H2', 'Remove device?', '#1a1a1a', 20),
            label('Body', 'The selected devices are removed from the list.'),
            hbox('Actions', 332, 40, [
              button('Button/Cancel', 'Cancel', false, 96),
              button('Button/Remove', 'Remove', true, 96),
            ]),
          ],
        ),
      ],
    ),
  );
}

export const realWorldFixtures: Record<string, () => IRDocument> = {
  'equipment-dashboard': equipmentDashboard,
};

export const realWorldFixtureNames = Object.keys(realWorldFixtures);
