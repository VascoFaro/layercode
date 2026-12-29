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
function equipmentDashboard(withSummary = false): IRDocument {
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
        ...(withSummary
          ? [
              hbox(
                'Overview',
                760,
                60,
                (
                  [
                    ['4', 'Total devices'],
                    ['2', 'Online'],
                    ['1', 'Offline'],
                    ['1', 'Maintenance'],
                    ['7', 'Open alerts'],
                  ] as const
                ).map(([n, caption]) =>
                  node(
                    `${caption} card`,
                    'board',
                    { w: 140, h: 60, layout: flex({ direction: 'column' }) },
                    [label('Value', n, '#1a1a1a', 20), label('Caption', caption, '#444444')],
                  ),
                ),
              ),
            ]
          : []),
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
        ...(withSummary
          ? [
              hbox('Pagination', 760, 36, [
                label('Range', 'Showing 1–4 of 4 devices'),
                button('Button/Previous', 'Previous', false, 96),
                label('Page', 'Page 1 of 1'),
                button('Button/Next', 'Next', false, 96),
              ]),
            ]
          : []),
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

function dialog(name: string, title: string, body: IRNode[], confirm: string): IRNode {
  return node(
    name,
    'board',
    {
      w: 400,
      h: 220,
      fill: '#ffffff',
      layout: flex({ direction: 'column', rowGap: 12, padding: pad(24) }),
    },
    [
      label('Heading/H2', title, '#1a1a1a', 20),
      ...body,
      hbox('Actions', 352, 40, [
        button('Button/Cancel', 'Cancel', false, 96),
        button(`Button/${confirm}`, confirm, true, 120),
      ]),
    ],
  );
}

function field(labelText: string, variant: string, placeholder: string, w = 320): IRNode {
  return node('Group', 'board', { w, h: 64, layout: flex({ direction: 'column', rowGap: 4 }) }, [
    label(`Label/${labelText}`, labelText),
    box(`Input/${variant}`, placeholder, w),
  ]);
}

/** Users with add, edit and remove actions, each with its own dialog. */
function crudInterface(): IRDocument {
  resetIds();
  const users: [string, string, string][] = [
    ['Alex Doe', 'alex@example.com', 'Admin'],
    ['Sam Roe', 'sam@example.com', 'Editor'],
    ['Kim Poe', 'kim@example.com', 'Viewer'],
  ];
  const userRow = ([name, email, role]: [string, string, string]) =>
    node('User row', 'board', { w: 720, h: 44, layout: flex({ alignItems: 'center' }) }, [
      cell('Name', name, 220),
      cell('Email', email, 240),
      cell('Role', role, 120),
      node(
        'Actions',
        'board',
        { w: 140, h: 44, layout: flex({ alignItems: 'center', columnGap: 8 }) },
        [button('Button/Edit', 'Edit', false, 64)],
      ),
    ]);
  return doc(
    node(
      'User management',
      'board',
      {
        w: 760,
        h: 900,
        fill: '#ffffff',
        layout: flex({ direction: 'column', rowGap: 16, padding: pad(20) }),
      },
      [
        hbox('Toolbar', 720, 40, [
          label('Heading/H1', 'Users', '#1a1a1a', 24),
          button('Button/Add user', 'Add user', true),
          button('Button/Edit user', 'Edit user'),
          button('Button/Delete user', 'Delete user'),
        ]),
        node('Table/Users', 'board', { w: 720, h: 180, layout: flex({ direction: 'column' }) }, [
          node(
            'Row/Header',
            'board',
            { w: 720, h: 44, fill: '#f1f3f4', layout: flex({ alignItems: 'center' }) },
            [
              cell('Name head', 'Name', 220),
              cell('Email head', 'Email', 240),
              cell('Role head', 'Role', 120),
              cell('Actions head', 'Actions', 140),
            ],
          ),
          ...users.map(userRow),
        ]),
        dialog(
          'Dialog/Add user',
          'Add user',
          [field('Name *', 'Text', 'Full name'), field('Email *', 'Email', 'name@example.com')],
          'Save',
        ),
        dialog('Dialog/Edit user', 'Edit user', [field('Name *', 'Text', 'Full name')], 'Save'),
        dialog(
          'Dialog/Delete user',
          'Delete user?',
          [label('Body', 'The user loses access at once.')],
          'Delete',
        ),
      ],
    ),
  );
}

/** A searchable, filterable data table with a type filter and empty state. */
function dataTable(): IRDocument {
  resetIds();
  const rowsData: [string, string, string][] = [
    ['ORD-1001', 'Paper', 'Supplies'],
    ['ORD-1002', 'Monitor', 'Hardware'],
    ['ORD-1003', 'Stapler', 'Supplies'],
    ['ORD-1004', 'Keyboard', 'Hardware'],
    ['ORD-1005', 'License renewal for the reporting tool', 'Software'],
    ['ORD-1006', 'Toner', 'Supplies'],
  ];
  return doc(
    node(
      'Orders',
      'board',
      {
        w: 640,
        h: 480,
        fill: '#ffffff',
        layout: flex({ direction: 'column', rowGap: 12, padding: pad(16) }),
      },
      [
        hbox('Filters', 600, 40, [
          box('Input/Search', 'Search orders', 260),
          box('Select/Category', 'All categories', 180),
          button('Button/Clear filters', 'Clear filters'),
        ]),
        node('Table/Orders', 'board', { w: 600, h: 300, layout: flex({ direction: 'column' }) }, [
          node(
            'Row/Header',
            'board',
            { w: 600, h: 40, fill: '#f1f3f4', layout: flex({ alignItems: 'center' }) },
            [
              cell('Order ID head', 'Order ID', 140),
              cell('Item head', 'Item', 300),
              cell('Category head', 'Category', 160),
            ],
          ),
          ...rowsData.map(([id, item, category], i) =>
            node(
              'Order row',
              'board',
              {
                w: 600,
                h: 40,
                fill: i % 2 ? '#fafafa' : '#ffffff',
                layout: flex({ alignItems: 'center' }),
              },
              [cell('Order ID', id, 140), cell('Item', item, 300), cell('Category', category, 160)],
            ),
          ),
        ]),
      ],
    ),
  );
}

/** A form with required fields, an email, a password and messages. */
function validatedForm(): IRDocument {
  resetIds();
  return doc(
    node(
      'Form/Register device',
      'board',
      {
        w: 420,
        h: 520,
        fill: '#ffffff',
        layout: flex({ direction: 'column', rowGap: 12, padding: pad(24) }),
      },
      [
        label('Heading/H2', 'Register a device', '#1a1a1a', 20),
        field('Device name *', 'Text', 'Device name', 372),
        field('Contact email *', 'Email', 'name@example.com', 372),
        field('Serial number', 'Text', 'Serial number', 372),
        node(
          'Alert/Error',
          'board',
          {
            w: 372,
            h: 40,
            fill: '#fce8e6',
            layout: flex({ alignItems: 'center', padding: pad(8, 12) }),
          },
          [label('Message', 'Check the highlighted fields.')],
        ),
        hbox('Actions', 372, 40, [
          button('Button/Reset', 'Reset', false, 96),
          button('Button/Register', 'Register', true, 120),
        ]),
      ],
    ),
  );
}

/** Nested auto layouts: a header, a side panel and cards that should wrap on small screens. */
function nestedLayout(): IRDocument {
  resetIds();
  const card = (title: string, value: string) =>
    node(
      'Card',
      'board',
      {
        w: 220,
        h: 96,
        fill: '#ffffff',
        strokes: stroke,
        radius: [8, 8, 8, 8],
        layout: flex({ direction: 'column', rowGap: 4, padding: pad(16) }),
      },
      [label('Title', title, '#5f6368', 12), label('Value', value, '#1a1a1a', 24)],
    );
  return doc(
    node(
      'Overview',
      'board',
      {
        w: 1024,
        h: 600,
        fill: '#f8f9fa',
        layout: flex({ direction: 'column', rowGap: 16, padding: pad(24) }),
      },
      [
        hbox('Header', 976, 48, [label('Heading/H1', 'Site overview', '#1a1a1a', 24)]),
        node('Body', 'board', { w: 976, h: 480, layout: flex({ columnGap: 16 }) }, [
          node(
            'Side panel',
            'board',
            {
              w: 240,
              h: 480,
              fill: '#ffffff',
              layout: flex({ direction: 'column', rowGap: 8, padding: pad(16) }),
            },
            [
              label('Heading/H3', 'Sites', '#1a1a1a', 16),
              label(
                'Body',
                'A site name that is far too long to fit in the side panel of this layout',
              ),
            ],
          ),
          node(
            'Cards',
            'board',
            { w: 720, h: 480, layout: flex({ columnGap: 16, rowGap: 16, wrap: true }) },
            [card('Devices online', '128'), card('Devices offline', '4'), card('Open alerts', '7')],
          ),
        ]),
      ],
    ),
  );
}

/** Status indicators, an alert, a progress bar, a spinner and a toast. */
function statusPanel(): IRDocument {
  resetIds();
  const indicator = (name: string, text: string, color: string) =>
    node(
      'Status',
      'board',
      {
        w: 160,
        h: 28,
        radius: [14, 14, 14, 14],
        fill: '#f1f3f4',
        layout: flex({ alignItems: 'center', padding: pad(4, 12) }),
      },
      [label(name, text, color)],
    );
  return doc(
    node(
      'System status',
      'board',
      {
        w: 480,
        h: 360,
        fill: '#ffffff',
        layout: flex({ direction: 'column', rowGap: 12, padding: pad(20) }),
      },
      [
        label('Heading/H2', 'System status', '#1a1a1a', 20),
        hbox('Indicators', 440, 28, [indicator('Label', 'All systems normal', '#137333')]),
        node(
          'Alert/Warning',
          'board',
          {
            w: 440,
            h: 40,
            fill: '#fef7e0',
            layout: flex({ alignItems: 'center', padding: pad(8, 12) }),
          },
          [label('Message', 'Two devices need maintenance.')],
        ),
        node('Progress', 'board', { w: 440, h: 8, fill: '#e8eaed', radius: [4, 4, 4, 4] }, [
          node('Bar', 'rectangle', { w: 300, h: 8, fill: '#1a73e8' }),
        ]),
        node('Spinner', 'ellipse', { w: 24, h: 24, strokes: stroke }),
        node(
          'Toast',
          'board',
          {
            w: 320,
            h: 44,
            fill: '#202124',
            layout: flex({ alignItems: 'center', padding: pad(8, 16) }),
          },
          [label('Message', 'Settings saved.', '#ffffff')],
        ),
      ],
    ),
  );
}

/**
 * Long values and unusual names: a non-ASCII screen name, columns named after reserved
 * words, an unbroken 40-character serial number, long text, a layer name starting with a
 * digit and quotes in labels. Nothing here may break compilation, escaping or the layout.
 */
function longValues(): IRDocument {
  resetIds();
  const columns: [string, number][] = [
    ['Serial number', 180],
    ['class', 220],
    ['constructor', 160],
    ['Status', 160],
  ];
  const assets: [string, string, string, string][] = [
    [
      'SN-0000000000000000000000000000000000001',
      'Ångström sensor – très long nom',
      'Team "North"',
      'Active',
    ],
    ['SN-2', 'A', "O'Brien & Sons", 'Awaiting calibration by the external vendor'],
    ['SN-3', 'Temperature probe for the cold storage room on level minus two', '—', 'Active'],
  ];
  const assetRow = (values: string[], i: number) =>
    node(
      'Asset row',
      'board',
      {
        w: 720,
        h: 44,
        fill: i % 2 ? '#f8f9fa' : '#ffffff',
        layout: flex({ alignItems: 'center' }),
      },
      columns.map(([col, w], c) =>
        cell(
          col,
          values[c] as string,
          w,
          col === 'Status' && c === 3 && values[c] !== 'Active' ? '#b06000' : undefined,
        ),
      ),
    );
  return doc(
    node(
      'Résumé — Assets (v2) / 2026',
      'board',
      {
        w: 760,
        h: 560,
        fill: '#ffffff',
        layout: flex({ direction: 'column', rowGap: 16, padding: pad(20) }),
      },
      [
        hbox('Header', 720, 40, [
          label('Heading/H1', 'Assets & "tools" <beta>', '#1a1a1a', 24),
          button('Button/Add asset', 'Add asset', true),
          button('Button/Delete asset', 'Delete asset'),
        ]),
        label(
          '2nd line',
          'Values longer than their column wrap instead of overflowing.',
          '#5f6368',
        ),
        node(
          'Table/Assets',
          'board',
          { w: 720, h: 180, strokes: stroke, layout: flex({ direction: 'column' }) },
          [
            node(
              'Row/Header',
              'board',
              { w: 720, h: 44, fill: '#f1f3f4', layout: flex({ alignItems: 'center' }) },
              columns.map(([col, w]) => cell(`${col} head`, col, w)),
            ),
            ...assets.map(assetRow),
          ],
        ),
        dialog(
          'Dialog/Delete asset',
          'Delete asset?',
          [label('Message', 'The asset is deleted permanently.')],
          'Delete',
        ),
      ],
    ),
  );
}

/** Summary cards with a caption, a value and a description, over two independent collections. */
function kpiTwoLists(): IRDocument {
  resetIds();
  const devices = [
    ['DEV-001', 'Pump controller', 'Online'],
    ['DEV-002', 'Air handler', 'Offline'],
    ['DEV-003', 'Door sensor', 'Online'],
  ];
  const alerts = [
    ['AL-1', 'Pressure high', 'Open'],
    ['AL-2', 'Door open', 'Closed'],
    ['AL-3', 'Battery low', 'Open'],
    ['AL-4', 'Link lost', 'Closed'],
  ];
  const table = (name: string, head: string[], rows: string[][]): IRNode =>
    node(
      name,
      'board',
      { w: 600, h: 200, strokes: stroke, layout: flex({ direction: 'column' }) },
      [
        node(
          'Row/Header',
          'board',
          { w: 600, h: 40, fill: '#f1f3f4', layout: flex({ alignItems: 'center' }) },
          head.map((h) => cell(`${h} head`, h, 200)),
        ),
        ...rows.map((values, i) =>
          node(
            `${name} row`,
            'board',
            {
              w: 600,
              h: 40,
              fill: i % 2 === 0 ? '#ffffff' : '#f8f9fa',
              layout: flex({ alignItems: 'center' }),
            },
            values.map((value, c) => cell(head[c] as string, value, 200)),
          ),
        ),
      ],
    );
  return doc(
    node(
      'KPI dashboard',
      'board',
      {
        w: 700,
        h: 640,
        fill: '#ffffff',
        layout: flex({ direction: 'column', rowGap: 16, padding: pad(20) }),
      },
      [
        hbox('Header', 660, 40, [
          label('Heading/H1', 'Operations', '#1a1a1a', 24),
          button('Button/Remove device', 'Remove device'),
        ]),
        hbox(
          'Overview',
          660,
          80,
          (
            [
              ['Total devices', '3', 'Registered in the system'],
              ['Online', '2', 'Reporting in the last hour'],
              ['Offline', '1', 'No signal'],
            ] as const
          ).map(([caption, n, description]) =>
            node(
              `${caption} card`,
              'board',
              { w: 200, h: 80, layout: flex({ direction: 'column' }) },
              [
                label('Caption', caption, '#444444'),
                label('Value', n, '#1a1a1a', 20),
                label('Description', description, '#5f6368', 12),
              ],
            ),
          ),
        ),
        table('Device table', ['Device ID', 'Name', 'Status'], devices),
        table('Alert table', ['Alert ID', 'Message', 'State'], alerts),
        dialog(
          'Dialog/Remove device',
          'Remove device?',
          [label('Body', 'Removes the selection.')],
          'Remove',
        ),
      ],
    ),
  );
}

/** Twelve rows without Auto Layout (absolute positions), with unusual characters in the data. */
function plainLargeList(): IRDocument {
  resetIds();
  const names = [
    'R&D <Lab> "Unit"',
    '{{ braces }} @if',
    'Päth\\name \u2028 tab',
    '`tick` ${x}',
    "Single 'quote'",
    'Plain one',
    'Plain two',
    'Plain three',
    'Plain four',
    'Plain five',
    'Plain six',
    'Plain seven',
  ];
  const rows = names.map((name, i) =>
    node(
      'Item row',
      'board',
      { x: 0, y: 44 + i * 36, w: 520, h: 36, fill: i % 2 === 0 ? '#ffffff' : '#f4f4f4' },
      [
        {
          ...label('Id', `ITEM-${String(i + 1).padStart(3, '0')}`),
          box: { x: 8, y: 8, width: 90, height: 20 },
        },
        { ...label('Name', name), box: { x: 120, y: 8, width: 240, height: 20 } },
        { ...label('Qty', String(i + 1)), box: { x: 400, y: 8, width: 40, height: 20 } },
      ],
    ),
  );
  return doc(
    node('Plain inventory', 'board', { w: 560, h: 560, fill: '#ffffff' }, [
      { ...box('Input/Search', 'Search items', 280), box: { x: 0, y: 0, width: 280, height: 36 } },
      node('Table/Items', 'board', { x: 0, y: 60, w: 520, h: 480, strokes: stroke }, [
        node('Row/Header', 'board', { x: 0, y: 0, w: 520, h: 36, fill: '#e8eaed' }, [
          { ...label('Id head', 'Item ID'), box: { x: 8, y: 8, width: 90, height: 20 } },
          { ...label('Name head', 'Name'), box: { x: 120, y: 8, width: 240, height: 20 } },
          { ...label('Qty head', 'Quantity'), box: { x: 400, y: 8, width: 60, height: 20 } },
        ]),
        ...rows,
      ]),
    ]),
  );
}

export const realWorldFixtures: Record<string, () => IRDocument> = {
  'equipment-dashboard': () => equipmentDashboard(),
  'equipment-inventory': () => equipmentDashboard(true),
  'crud-interface': crudInterface,
  'orders-table': dataTable,
  'validated-form': validatedForm,
  'nested-layout': nestedLayout,
  'status-panel': statusPanel,
  'long-values': longValues,
  'kpi-two-lists': kpiTwoLists,
  'plain-large-list': plainLargeList,
};

export const realWorldFixtureNames = Object.keys(realWorldFixtures);
