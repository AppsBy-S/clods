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
  const tipP = loginTipFor && state.profiles.find((x) => x.id === loginTipFor);
  if (tipP) {
    $('#login-name').textContent = `"${tipP.name}"`;
    banner.hidden = false;
  } else {
    banner.hidden = true;
  }
}

let loginTipFor = null;
function showLoginTip(p) { loginTipFor = p.id; render(); }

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
    // Primera vez en una carpeta propia: mostramos cómo iniciar sesión de forma segura.
    if (!p.useDefault && !p.hasData && !p.open) showLoginTip(p);
    await call('open', p.id);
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
    if (act === 'login') showLoginTip(p);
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

// ---- Tema: antracita (oscuro) o crema (claro) ----
const ICON_SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const ICON_MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>';
function applyTheme(theme) {
  const t = theme === 'light' ? 'light' : 'dark';
  document.body.dataset.theme = t;
  $('#logo').src = `icon-${t}.png`;
  const btn = $('#theme');
  btn.innerHTML = t === 'dark' ? ICON_SUN : ICON_MOON;
  btn.title = t === 'dark' ? 'Cambiar a tema crema' : 'Cambiar a tema antracita';
}
applyTheme(new URLSearchParams(location.search).get('theme'));
$('#theme').addEventListener('click', async () => {
  const next = document.body.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  await call('setTheme', next).catch(() => {});
});

$('#add').addEventListener('click', () => editDialog(null));
$('#log').addEventListener('click', () => call('openLog').catch(() => {}));
$('#login-cancel').addEventListener('click', () => { loginTipFor = null; render(); });
window.clods.onStateChanged(() => refresh());

(async () => {
  colors = await call('colors').catch(() => ['#FFB05C', '#5CD6BA']);
  await refresh();
  setInterval(() => { if (!document.hidden) refresh(); }, 3000);
})();
