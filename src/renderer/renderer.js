const $ = (s) => document.querySelector(s);
let state = null;
let colors = [];
let menuFor = null;
let busy = new Set();

function showError(msg) {
  const el = $('#error');
  el.textContent = msg;
  el.hidden = !msg;
  if (msg) setTimeout(() => { if (el.textContent === msg) el.hidden = true; }, 12000);
}

async function call(fn, ...args) {
  const r = await window.clods[fn](...args);
  if (!r.ok) { showError(r.error); throw new Error(r.error); }
  return r.value;
}

function initial(name) {
  return (name.trim()[0] || '?').toUpperCase();
}

function render() {
  const list = $('#list');
  list.textContent = '';
  const st = $('#claude-status');
  if (!state) return;
  if (state.claude.kind === 'msix') { st.textContent = `Claude Desktop ${state.claude.version || ''} (Microsoft Store) detectado`; st.className = 'sub'; }
  else if (state.claude.kind === 'classic') { st.textContent = 'Claude Desktop (instalación clásica) detectado'; st.className = 'sub'; }
  else { st.textContent = 'No encuentro Claude Desktop instalado'; st.className = 'sub bad'; }

  for (const p of state.profiles) {
    const card = document.createElement('div');
    card.className = 'card';
    const main = document.createElement('button');
    main.className = 'main';
    main.disabled = busy.has(p.id);
    main.title = p.open ? 'Traer su ventana al frente' : 'Abrir Claude con esta cuenta';
    const av = document.createElement('div');
    av.className = 'avatar';
    av.style.background = p.color;
    av.textContent = initial(p.name);
    const info = document.createElement('div');
    info.className = 'info';
    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = p.name;
    const meta = document.createElement('div');
    meta.className = 'meta';
    const dot = document.createElement('span');
    dot.className = 'dot' + (p.open ? ' on' : '');
    const txt = document.createElement('span');
    let status = busy.has(p.id) ? 'Abriendo…' : p.open ? 'Abierta ahora' : 'Cerrada';
    if (!p.open && !busy.has(p.id) && !p.useDefault && !p.hasData) status += ' · aún sin iniciar sesión';
    if (p.useDefault) status += ' · configuración habitual';
    if (!state.procsOk) status = 'Estado desconocido';
    txt.textContent = status;
    meta.append(dot, txt);
    info.append(name, meta);
    main.append(av, info);
    main.addEventListener('click', () => openProfile(p));

    const more = document.createElement('button');
    more.className = 'more';
    more.textContent = '⋯';
    more.title = 'Más opciones';
    more.addEventListener('click', (e) => { e.stopPropagation(); showMenu(p, more); });
    card.append(main, more);
    list.append(card);
  }

  const banner = $('#login-banner');
  if (state.login) {
    const p = state.profiles.find((x) => x.id === state.login.profileId);
    $('#login-name').textContent = p ? p.name : state.login.profileId;
    $('#login-left').textContent = Math.max(1, Math.ceil((state.login.expiresAt - Date.now()) / 60000));
    banner.hidden = false;
  } else {
    banner.hidden = true;
  }
}

async function refresh() {
  try {
    state = await call('state');
    render();
  } catch { /* ya mostrado */ }
}

async function openProfile(p) {
  showError('');
  busy.add(p.id); render();
  try {
    // Primera vez en una carpeta propia: activamos el modo de inicio de sesión seguro.
    if (!p.useDefault && !p.hasData && !p.open) await call('login', p.id);
    else await call('open', p.id);
  } catch { /* mostrado */ }
  setTimeout(() => { busy.delete(p.id); refresh(); }, 2500);
}

function showMenu(p, anchor) {
  const m = $('#menu');
  menuFor = p;
  m.querySelector('[data-act=login]').hidden = p.useDefault;
  m.querySelector('[data-act=folder]').hidden = p.useDefault;
  m.hidden = false;
  const r = anchor.getBoundingClientRect();
  const top = Math.min(r.bottom + 4, window.innerHeight - m.offsetHeight - 8);
  m.style.top = `${top}px`;
  m.style.left = `${Math.max(8, r.right - m.offsetWidth)}px`;
}
document.addEventListener('click', () => { $('#menu').hidden = true; });

$('#menu').addEventListener('click', async (e) => {
  const act = e.target.dataset.act;
  const p = menuFor;
  $('#menu').hidden = true;
  if (!act || !p) return;
  showError('');
  try {
    if (act === 'login') { busy.add(p.id); render(); await call('login', p.id); setTimeout(() => { busy.delete(p.id); refresh(); }, 2500); }
    if (act === 'edit') editDialog(p);
    if (act === 'shortcut') { const path = await call('shortcut', p.id); showInfo(`Acceso directo creado: ${path.split('\\').pop()}`); }
    if (act === 'folder') await call('openFolder', p.id);
    if (act === 'remove') removeDialog(p);
  } catch { busy.delete(p.id); }
});

function showInfo(msg) {
  const st = $('#claude-status');
  const prev = st.textContent;
  st.textContent = msg;
  setTimeout(() => { st.textContent = prev; refresh(); }, 4000);
}

function editDialog(p) {
  const dlg = $('#edit');
  $('#edit-title').textContent = p ? 'Editar cuenta' : 'Añadir cuenta';
  $('#edit-name').value = p ? p.name : '';
  let color = p ? p.color : colors[state.profiles.length % colors.length];
  const wrap = $('#edit-colors');
  wrap.textContent = '';
  for (const c of colors) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch' + (c === color ? ' sel' : '');
    b.style.background = c;
    b.addEventListener('click', () => { color = c; wrap.querySelectorAll('.swatch').forEach((x) => x.classList.toggle('sel', x === b)); });
    wrap.append(b);
  }
  const other = state.profiles.find((x) => x.useDefault && (!p || x.id !== p.id));
  const chk = $('#edit-default');
  chk.checked = !!(p && p.useDefault);
  chk.disabled = !!other;
  $('#edit-default-hint').textContent = other ? `Ya la usa "${other.name}". Las demás cuentas tienen su propia carpeta.` : 'Si no la marcas, la cuenta tendrá su propia carpeta y pedirá iniciar sesión la primera vez.';
  dlg.returnValue = '';
  dlg.showModal();
  dlg.onclose = async () => {
    if (dlg.returnValue !== 'ok') return;
    const data = { name: $('#edit-name').value, color, useDefault: chk.checked };
    try {
      if (p) await call('update', { id: p.id, ...data });
      else await call('add', data);
    } catch { /* mostrado */ }
    refresh();
  };
}

async function removeDialog(p) {
  const dlg = $('#remove');
  $('#remove-name').textContent = `"${p.name}"`;
  $('#remove-data').checked = false;
  $('#remove-data-row').hidden = p.useDefault;
  dlg.returnValue = '';
  dlg.showModal();
  dlg.onclose = async () => {
    if (dlg.returnValue !== 'ok') return;
    let deleteData = !p.useDefault && $('#remove-data').checked;
    try {
      if (deleteData) deleteData = await call('confirmDelete', p.name);
      if ($('#remove-data').checked && !deleteData) return; // canceló el borrado: no quitamos nada
      await call('remove', { id: p.id, deleteData });
    } catch { /* mostrado */ }
    refresh();
  };
}

$('#add').addEventListener('click', () => editDialog(null));
$('#log').addEventListener('click', () => call('openLog').catch(() => {}));
$('#login-cancel').addEventListener('click', async () => { await call('cancelLogin').catch(() => {}); refresh(); });
window.clods.onStateChanged(() => refresh());

(async () => {
  colors = await call('colors').catch(() => ['#FFB05C', '#5CD6BA']);
  await refresh();
  setInterval(() => { if (!document.hidden) refresh(); }, 3000);
})();
