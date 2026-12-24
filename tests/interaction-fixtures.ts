import type { IRDocument, IRNode } from '../src/core/ir';
import { doc, flex, node, pad, resetIds, text } from './builders';

/**
 * Synthetic designs that exercise the interaction layer: every component it recognises, with
 * neutral sample content. They are used by unit tests and by the Angular compatibility harness.
 */

const stroke = [
  { color: '#c4c7c5', opacity: 1, width: 1, style: 'solid' as const, alignment: 'inner' as const },
];

function button(label: string, variant = 'Primary', w = 120): IRNode {
  return node(
    `Button/${variant}`,
    'board',
    {
      w,
      h: 36,
      fill: variant === 'Primary' ? '#1a73e8' : '#ffffff',
      radius: [6, 6, 6, 6],
      strokes: variant === 'Primary' ? [] : stroke,
      layout: flex({ justifyContent: 'center', alignItems: 'center', padding: pad(8, 16) }),
    },
    [text('Label', label, { color: variant === 'Primary' ? '#ffffff' : '#1a1a1a' })],
  );
}

function field(variant: string, placeholder: string, w = 240): IRNode {
  return node(
    `Input/${variant}`,
    'board',
    { w, h: 36, fill: '#ffffff', radius: [4, 4, 4, 4], strokes: stroke },
    [text('Placeholder', placeholder, { x: 12, y: 8, color: '#5f6368' })],
  );
}

function select(name: string, placeholder: string, w = 180): IRNode {
  return node(name, 'board', { w, h: 36, fill: '#ffffff', radius: [4, 4, 4, 4], strokes: stroke }, [
    text('Placeholder', placeholder, { x: 12, y: 8, color: '#5f6368' }),
  ]);
}

function column(name: string, w: number, h: number, children: IRNode[], gap = 12): IRNode {
  return node(
    name,
    'board',
    { w, h, layout: flex({ direction: 'column', rowGap: gap }) },
    children,
  );
}

function row(name: string, w: number, h: number, children: IRNode[], gap = 12): IRNode {
  return node(
    name,
    'board',
    { w, h, layout: flex({ alignItems: 'center', columnGap: gap }) },
    children,
  );
}

/** Navigation, disclosure, overlay and feedback components on one page. */
function showcase(): IRDocument {
  resetIds();
  const tab = (label: string) =>
    node(
      'Tab',
      'board',
      { w: 96, h: 36, layout: flex({ alignItems: 'center', padding: pad(0, 12) }) },
      [text('Label', label)],
    );
  const panel = (title: string, body: string) =>
    column(
      'Panel',
      640,
      64,
      [text('Heading/H3', title, { w: 200 }), text('Body', body, { w: 600 })],
      4,
    );
  const section = (title: string, body: string) =>
    column(
      'Section',
      640,
      64,
      [text('Heading/H4', title, { w: 200 }), text('Body', body, { w: 600 })],
      4,
    );
  const link = (label: string) => text(`Link/${label}`, label, { w: 80 });
  return doc(
    node(
      'Workspace',
      'board',
      {
        w: 960,
        h: 1200,
        fill: '#ffffff',
        layout: flex({ direction: 'column', rowGap: 16, padding: pad(24) }),
      },
      [
        row('Header', 912, 48, [
          button('Toggle sidebar', 'Secondary', 140),
          node(
            'Nav/Main',
            'board',
            { w: 400, h: 36, layout: flex({ columnGap: 16, alignItems: 'center' }) },
            [link('Overview'), link('Reports'), link('Settings')],
          ),
          node('ActionMenu', 'board', { w: 200, h: 36, layout: flex({ columnGap: 8 }) }, [
            button('Actions', 'Secondary', 96),
            node('Menu', 'board', { w: 160, h: 96, layout: flex({ direction: 'column' }) }, [
              button('Duplicate', 'Secondary', 160),
              button('Archive', 'Secondary', 160),
            ]),
          ]),
        ]),
        row('Content', 912, 900, [
          column('Sidebar/Filters', 200, 200, [
            text('Heading/H4', 'Filters'),
            text('Body', 'Narrow the results.'),
          ]),
          column('Main', 680, 900, [
            node('Tabs', 'board', { w: 640, h: 36, layout: flex({ columnGap: 4 }) }, [
              tab('Summary'),
              tab('Details'),
              tab('History'),
            ]),
            panel('Summary', 'A short overview of the workspace.'),
            column('Panel', 640, 40, [
              text('Body', 'Every attribute of the workspace.', { w: 600 }),
            ]),
            column(
              'Panel',
              640,
              96,
              [
                text('Heading/H3', 'History', { w: 200 }),
                text('Body', 'Recent changes to the workspace.', { w: 600 }),
                text('Caption', 'Updated daily.', { w: 200 }),
              ],
              4,
            ),
            node(
              'Accordion',
              'board',
              { w: 640, h: 140, layout: flex({ direction: 'column', rowGap: 4 }) },
              [
                section('Getting started', 'Create the first record.'),
                section('Sharing', 'Invite people to the workspace.'),
              ],
            ),
            node(
              'Collapsible/Advanced',
              'board',
              { w: 640, h: 64, layout: flex({ direction: 'column', rowGap: 4 }) },
              [
                text('Heading/H4', 'Advanced options', { w: 200 }),
                text('Body', 'Options for experienced users.', { w: 600 }),
              ],
            ),
            node(
              'Alert/Error',
              'board',
              {
                w: 640,
                h: 48,
                fill: '#fce8e6',
                layout: flex({ alignItems: 'center', columnGap: 12, padding: pad(8, 12) }),
              },
              [
                text('Message', 'The record could not be saved.', { w: 400 }),
                button('Dismiss', 'Secondary', 96),
              ],
            ),
            node('Spinner', 'board', { w: 24, h: 24, radius: [12, 12, 12, 12], strokes: stroke }),
            node(
              'Progress',
              'board',
              { w: 240, h: 8, fill: '#e8eaed', radius: [4, 4, 4, 4], layout: flex() },
              [node('Fill', 'rectangle', { w: 120, h: 8, fill: '#1a73e8' })],
            ),
            row('Help', 640, 36, [
              button('Help', 'Secondary', 72),
              node(
                'Tooltip',
                'board',
                {
                  w: 220,
                  h: 32,
                  fill: '#3c4043',
                  layout: flex({ alignItems: 'center', padding: pad(4, 8) }),
                },
                [text('Text', 'Opens the documentation.', { color: '#ffffff', w: 200 })],
              ),
            ]),
            row('Controls', 640, 64, [
              select('Select/Status', 'Choose a status'),
              select('Select/Multiple', 'Choose tags'),
              field('Search', 'Search records'),
            ]),
            button('Delete workspace', 'Primary', 180),
            node(
              'Toast',
              'board',
              {
                w: 320,
                h: 48,
                fill: '#202124',
                layout: flex({ alignItems: 'center', padding: pad(8, 16) }),
              },
              [text('Message', 'Changes saved.', { color: '#ffffff', w: 280 })],
            ),
          ]),
        ]),
        node(
          'Dialog/Delete workspace',
          'board',
          {
            w: 400,
            h: 180,
            fill: '#ffffff',
            layout: flex({ direction: 'column', rowGap: 12, padding: pad(24) }),
          },
          [
            text('Heading/H2', 'Delete workspace?', { w: 300 }),
            text('Body', 'Every record in the workspace is removed.', { w: 340 }),
            row('Actions', 352, 40, [button('Cancel', 'Secondary'), button('Delete', 'Primary')]),
          ],
        ),
      ],
    ),
    true,
  );
}

/** A table with a header row, a filter select and enough rows to page. */
function table(): IRDocument {
  resetIds();
  const cell = (name: string, value: string, w: number) =>
    node(name, 'board', { w, h: 32, layout: flex({ alignItems: 'center', padding: pad(0, 8) }) }, [
      text('Value', value),
    ]);
  const header = node('Row/Header', 'board', { w: 520, h: 32, layout: flex() }, [
    cell('Head', 'Name', 200),
    cell('Head', 'Owner', 160),
    cell('Head', 'Stage', 160),
  ]);
  const record = (name: string, owner: string, status: string) =>
    node('Record', 'board', { w: 520, h: 32, layout: flex() }, [
      node(
        'Name',
        'board',
        { w: 200, h: 32, layout: flex({ alignItems: 'center', padding: pad(0, 8) }) },
        [text('Name', name)],
      ),
      node(
        'Owner',
        'board',
        { w: 160, h: 32, layout: flex({ alignItems: 'center', padding: pad(0, 8) }) },
        [text('Owner', owner)],
      ),
      node(
        'Stage',
        'board',
        { w: 160, h: 32, layout: flex({ alignItems: 'center', padding: pad(0, 8) }) },
        [text('Stage', status)],
      ),
    ]);
  return doc(
    node(
      'Records',
      'board',
      {
        w: 560,
        h: 400,
        fill: '#ffffff',
        layout: flex({ direction: 'column', rowGap: 8, padding: pad(20) }),
      },
      [
        row('Toolbar', 520, 40, [
          select('Select/Stage', 'Any stage'),
          button('Delete selected', 'Secondary', 160),
        ]),
        node('Table', 'board', { w: 520, h: 256, layout: flex({ direction: 'column' }) }, [
          header,
          record('Alpha', 'Sam', 'Open'),
          record('Beta', 'Kim', 'Done'),
          record('Gamma', 'Lee', 'Open'),
          record('Delta', 'Ana', 'Blocked'),
          record('Epsilon', 'Max', 'Done'),
          record('Zeta', 'Ivy', 'Open'),
          record('Eta', 'Noa', 'Done'),
        ]),
      ],
    ),
  );
}

/** A form with validation rules expressed through the design: types and required labels. */
function form(): IRDocument {
  resetIds();
  const labelled = (label: string, control: IRNode) =>
    column('Group', 320, 64, [text(`Label/${label}`, label, { w: 200 }), control], 4);
  return doc(
    node(
      'Form/Account',
      'board',
      {
        w: 400,
        h: 640,
        fill: '#ffffff',
        layout: flex({ direction: 'column', rowGap: 12, padding: pad(24) }),
      },
      [
        text('Heading/H2', 'Create account', { w: 300 }),
        labelled('Full name *', field('Text', 'Full name', 320)),
        labelled('Email *', field('Email', 'name@example.com', 320)),
        row('Password group', 352, 64, [
          labelled('Password *', field('Password', 'At least 8 characters', 240)),
          button('Show password', 'Secondary', 96),
        ]),
        labelled('Start date', field('Date', 'Start date', 320)),
        labelled('Seats', field('Number', '1', 320)),
        labelled('Attachment', field('File', 'Choose a file', 320)),
        node(
          'Alert/Error',
          'board',
          {
            w: 352,
            h: 40,
            fill: '#fce8e6',
            layout: flex({ alignItems: 'center', padding: pad(8, 12) }),
          },
          [text('Message', 'Check the highlighted fields.', { w: 320 })],
        ),
        node(
          'Alert/Success',
          'board',
          {
            w: 352,
            h: 40,
            fill: '#e6f4ea',
            layout: flex({ alignItems: 'center', padding: pad(8, 12) }),
          },
          [text('Message', 'The account was created.', { w: 320 })],
        ),
        row('Actions', 352, 40, [
          button('Reset', 'Secondary'),
          button('Create account', 'Primary', 160),
        ]),
      ],
    ),
  );
}

/** The stock manager of the example application: a bound table with its dialog and toast. */
function stockManager(): IRDocument {
  resetIds();
  const cell = (name: string, value: string, w: number) =>
    node(name, 'board', { w, h: 36, layout: flex({ alignItems: 'center', padding: pad(0, 8) }) }, [
      text(name, value),
    ]);
  const head = (label: string, w: number) =>
    node(
      `${label} head`,
      'board',
      { w, h: 36, layout: flex({ alignItems: 'center', padding: pad(0, 8) }) },
      [text('Value', label)],
    );
  const stockRow = (name: string, quantity: string, state: string) =>
    node('Stock row', 'board', { w: 600, h: 36, layout: flex({ alignItems: 'center' }) }, [
      cell('Name', name, 240),
      cell('Quantity', quantity, 120),
      cell('State', state, 120),
      node('Actions', 'board', { w: 120, h: 36, layout: flex({ alignItems: 'center' }) }, [
        button('Remove', 'Secondary', 96),
      ]),
    ]);
  return doc(
    node(
      'Stock manager',
      'board',
      {
        w: 640,
        h: 420,
        fill: '#ffffff',
        layout: flex({ direction: 'column', rowGap: 8, padding: pad(20) }),
      },
      [
        row('Toolbar', 600, 40, [select('Select/Status', 'Any status')]),
        node('Table', 'board', { w: 600, h: 148, layout: flex({ direction: 'column' }) }, [
          node('Row/Header', 'board', { w: 600, h: 36, layout: flex() }, [
            head('Name', 240),
            head('Quantity', 120),
            head('Status', 120),
            head('Actions', 120),
          ]),
          stockRow('Cable', '12', 'active'),
          stockRow('Adapter', '4', 'active'),
          stockRow('Monitor', '0', 'archived'),
        ]),
        node(
          'Dialog/Remove item',
          'board',
          {
            w: 360,
            h: 160,
            fill: '#ffffff',
            layout: flex({ direction: 'column', rowGap: 12, padding: pad(24) }),
          },
          [
            text('Heading/H2', 'Remove this item?', { w: 300 }),
            text('Body', 'The item is removed from the list.', { w: 300 }),
            row('Actions', 312, 40, [button('Cancel', 'Secondary'), button('Remove', 'Primary')]),
          ],
        ),
        node(
          'Toast',
          'board',
          {
            w: 320,
            h: 44,
            fill: '#202124',
            layout: flex({ alignItems: 'center', padding: pad(8, 16) }),
          },
          [text('Message', 'Item removed.', { color: '#ffffff', w: 280 })],
        ),
      ],
    ),
  );
}

/** The "add an item" form of the example application. */
function stockForm(): IRDocument {
  resetIds();
  const labelled = (label: string, control: IRNode) =>
    column('Group', 280, 64, [text(`Label/${label}`, label, { w: 200 }), control], 4);
  return doc(
    node(
      'Form/Add stock',
      'board',
      {
        w: 640,
        h: 220,
        fill: '#ffffff',
        layout: flex({ direction: 'column', rowGap: 12, padding: pad(20) }),
      },
      [
        text('Heading/H2', 'Add an item', { w: 300 }),
        row('Fields', 600, 64, [
          labelled('Name *', field('Text', 'Item name', 280)),
          labelled('Quantity', field('Number', '0', 120)),
        ]),
        node(
          'Alert/Success',
          'board',
          {
            w: 600,
            h: 36,
            fill: '#e6f4ea',
            layout: flex({ alignItems: 'center', padding: pad(8, 12) }),
          },
          [text('Message', 'The item was added.', { w: 400 })],
        ),
        row('Actions', 600, 40, [button('Reset', 'Secondary'), button('Add item', 'Primary')]),
      ],
    ),
  );
}

export const interactionFixtures: Record<string, () => IRDocument> = {
  'interaction-showcase': showcase,
  'interaction-table': table,
  'interaction-form': form,
  'stock-manager': stockManager,
  'stock-form': stockForm,
};

export const interactionFixtureNames = Object.keys(interactionFixtures);
