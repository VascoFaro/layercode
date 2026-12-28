// Test-only helper. Builds synthetic boards and applies edits on request from its own UI.
penpot.ui.open('LayerCode test helper', 'ui.html', { width: 320, height: 200 });

function board(name, x, y, w, h) {
  const b = penpot.createBoard();
  b.name = name;
  b.x = x;
  b.y = y;
  b.resize(w, h);
  return b;
}
function text(parent, name, value) {
  const t = penpot.createText(value);
  t.name = name;
  parent.appendChild(t);
  return t;
}
function walk(node, visit) {
  visit(node);
  (node.children || []).forEach((c) => walk(c, visit));
}

const PNG_BYTES = [
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0,
  0, 144, 119, 83, 222, 0, 0, 0, 12, 73, 68, 65, 84, 120, 156, 99, 248, 207, 192, 0, 0, 3, 1, 1, 0,
  201, 254, 146, 239, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
];

const actions = {
  build() {
    const login = board('Login form', 100, 100, 320, 260);
    login.addFlexLayout();
    login.flex.dir = 'column';
    login.flex.rowGap = 12;
    login.flex.horizontalPadding = 16;
    login.flex.verticalPadding = 16;
    text(login, 'Heading', 'Sign in');
    text(login, 'Label', 'Email address');
    const button = board('Button/Primary', 0, 0, 120, 36);
    button.fills = [{ fillColor: '#1a73e8', fillOpacity: 1 }];
    text(button, 'Label', 'Submit');
    login.appendChild(button);

    const list = board('Inventory', 500, 100, 360, 200);
    list.addFlexLayout();
    list.flex.dir = 'column';
    list.flex.rowGap = 4;
    for (let i = 1; i <= 4; i += 1) {
      const row = board('Inventory row', 0, 0, 360, 40);
      row.addFlexLayout();
      row.flex.dir = 'row';
      row.flex.columnGap = 12;
      text(row, 'name', 'Item ' + i);
      text(row, 'quantity', String(i * 3));
      list.appendChild(row);
    }
    return 'built';
  },
  retext() {
    let changed = 0;
    walk(penpot.root, (s) => {
      if (s.type === 'text' && s.name === 'Heading') {
        s.characters = 'Welcome back';
        changed += 1;
      }
    });
    return 'retexted ' + changed;
  },
  resize() {
    let changed = 0;
    walk(penpot.root, (s) => {
      if (s.name === 'Login form') {
        s.resize(400, 260);
        changed += 1;
      }
    });
    return 'resized ' + changed;
  },
  grid() {
    const grid = board('Card grid', 100, 450, 360, 200);
    const layout = grid.addGridLayout();
    layout.addColumn('flex', 1);
    layout.addColumn('flex', 1);
    layout.addRow('flex', 1);
    layout.addRow('flex', 1);
    layout.rowGap = 8;
    layout.columnGap = 8;
    for (let i = 1; i <= 4; i += 1) {
      const cell = board('Card ' + i, 0, 0, 100, 60);
      text(cell, 'Title', 'Card ' + i);
      grid.appendChild(cell);
    }
    return 'grid built';
  },
  component() {
    const source = board('Badge', 500, 450, 120, 32);
    source.fills = [{ fillColor: '#0b8043', fillOpacity: 1 }];
    text(source, 'Label', 'New');
    const component = penpot.library.local.createComponent([source]);
    component.name = 'Badge';
    const host = board('Badge host', 700, 450, 200, 80);
    const instance = component.instance();
    host.appendChild(instance);
    return 'component built';
  },
  async image() {
    const bytes = new Uint8Array(PNG_BYTES);
    const media = await penpot.uploadMediaData('pixel', bytes, 'image/png');
    const frame = board('Image card', 100, 700, 200, 140);
    const rect = penpot.createRectangle();
    rect.name = 'Photo';
    rect.resize(160, 100);
    rect.fills = [{ fillOpacity: 1, fillImage: media }];
    frame.appendChild(rect);
    return 'image built';
  },
  token() {
    const catalog = penpot.library.local.tokens;
    const set = catalog.addSet({ name: 'Brand', active: true });
    const token = set.addToken({ type: 'color', name: 'brand.primary', value: '#1a73e8' });
    const target = board('Token card', 400, 700, 160, 80);
    target.applyToken(token, ['fill']);
    return 'token applied';
  },
  // The real-world equipment dashboard (tests/realworld-fixtures.ts), built natively: four
  // rows with alternating backgrounds and status colours, add and remove buttons on the same
  // entity, a "Remove device" confirmation, a search box, a status filter and a reset button.
  realworld() {
    const flexBoard = (name, w, h, dir, opts = {}) => {
      const b = board(name, 0, 0, w, h);
      b.addFlexLayout();
      b.flex.dir = dir;
      b.flex.alignItems = opts.align || 'center';
      if (opts.gap) {
        b.flex.rowGap = opts.gap;
        b.flex.columnGap = opts.gap;
      }
      if (opts.pad) {
        b.flex.horizontalPadding = opts.pad[1];
        b.flex.verticalPadding = opts.pad[0];
      }
      if (opts.fill) b.fills = [{ fillColor: opts.fill, fillOpacity: 1 }];
      return b;
    };
    const colored = (parent, name, value, color) => {
      const t = text(parent, name, value);
      if (color) t.fills = [{ fillColor: color, fillOpacity: 1 }];
      return t;
    };
    const button = (name, caption, primary, w = 136) => {
      const b = flexBoard(name, w, 36, 'row', {
        pad: [8, 16],
        fill: primary ? '#1a73e8' : '#ffffff',
      });
      b.flex.justifyContent = 'center';
      colored(b, 'Label', caption, primary ? '#ffffff' : '#1a1a1a');
      return b;
    };
    const box = (name, placeholder, w) => {
      const b = board(name, 0, 0, w, 36);
      b.fills = [{ fillColor: '#ffffff', fillOpacity: 1 }];
      b.strokes = [
        { strokeColor: '#c4c7c5', strokeOpacity: 1, strokeWidth: 1, strokeAlignment: 'inner' },
      ];
      const t = colored(b, 'Placeholder', placeholder, '#5f6368');
      t.x = b.x + 12;
      t.y = b.y + 8;
      return b;
    };
    const columns = [
      ['Device ID', 120],
      ['Name', 200],
      ['Type', 140],
      ['Location', 160],
      ['Status', 140],
    ];
    const status = { Online: '#137333', Offline: '#c5221f', Maintenance: '#b06000' };
    const devices = [
      ['DEV-001', 'Pump controller', 'Controller', 'Building A', 'Online'],
      ['DEV-002', 'Air handler', 'HVAC', 'Building B', 'Offline'],
      ['DEV-003', 'Door sensor', 'Sensor', 'Building A', 'Online'],
      ['DEV-004', 'Backup generator', 'Power', 'Yard', 'Maintenance'],
    ];
    const row = (name, values, fill) => {
      const r = flexBoard(name, 760, 44, 'row', { fill });
      columns.forEach(([col, w], c) => {
        const cell = flexBoard(col, w, 44, 'row', { pad: [0, 12] });
        colored(cell, col, values[c], col === 'Status' ? status[values[c]] : '#1a1a1a');
        r.appendChild(cell);
      });
      return r;
    };

    const root = flexBoard('Equipment dashboard', 800, 620, 'column', {
      align: 'start',
      gap: 16,
      pad: [20, 20],
      fill: '#ffffff',
    });
    root.x = 1000;
    root.y = 100;
    const header = flexBoard('Header', 760, 40, 'row', { gap: 12 });
    colored(header, 'Heading/H1', 'Equipment', '#1a1a1a');
    header.appendChild(button('Button/Add device', 'Add device', true));
    header.appendChild(button('Button/Remove device', 'Remove device', false));
    root.appendChild(header);
    const filters = flexBoard('Filters', 760, 40, 'row', { gap: 12 });
    filters.appendChild(box('Input/Search', 'Search devices', 280));
    filters.appendChild(box('Select/Status', 'All statuses', 180));
    filters.appendChild(button('Button/Reset filters', 'Reset filters', false));
    root.appendChild(filters);
    const table = flexBoard('Table/Equipment', 760, 220, 'column', { align: 'start' });
    table.appendChild(
      row(
        'Row/Header',
        columns.map(([c]) => c),
        '#f1f3f4',
      ),
    );
    devices.forEach((d, i) =>
      table.appendChild(row('Device row', d, i % 2 ? '#f8f9fa' : '#ffffff')),
    );
    root.appendChild(table);
    const dialog = flexBoard('Dialog/Remove device', 400, 220, 'column', {
      align: 'start',
      gap: 12,
      pad: [24, 24],
      fill: '#ffffff',
    });
    colored(dialog, 'Heading/H2', 'Remove device?', '#1a1a1a');
    colored(dialog, 'Message', 'The selected device is removed from the list.', '#1a1a1a');
    const actionsRow = flexBoard('Actions', 352, 40, 'row', { gap: 12 });
    actionsRow.appendChild(button('Button/Cancel', 'Cancel', false, 96));
    actionsRow.appendChild(button('Button/Remove', 'Remove', true, 120));
    dialog.appendChild(actionsRow);
    root.appendChild(dialog);
    return 'realworld built';
  },
  page() {
    const p = penpot.createPage();
    p.name = 'Second page';
    penpot.openPage(p);
    return 'page opened';
  },
};

penpot.ui.onMessage(async (message) => {
  const run = actions[message];
  if (!run) return;
  let result;
  try {
    result = await run();
  } catch (error) {
    result = 'error: ' + (error && error.message ? error.message : String(error));
  }
  penpot.ui.sendMessage(result);
});
