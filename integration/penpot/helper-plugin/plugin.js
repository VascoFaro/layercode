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
  page() {
    const p = penpot.createPage();
    p.name = 'Second page';
    penpot.openPage(p);
    return 'page opened';
  },
};

penpot.ui.onMessage((message) => {
  const run = actions[message];
  let result;
  try {
    if (!run) return;
    result = run();
  } catch (error) {
    result = 'error: ' + (error && error.message ? error.message : String(error));
  }
  penpot.ui.sendMessage(result);
});
