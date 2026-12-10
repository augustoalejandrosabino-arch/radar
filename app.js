// R.A.D.A.R. web v0.3.0 — todo en el navegador. Datos: localStorage (respaldo JSON exportable).
const TZ = -3 * 36e5, H = 36e5, D = 24 * H, KEY = "radar.v1"; // Argentina: UTC-3 fijo
const OPEN = ["pending", "in_progress"];
const ST = { pending: "Pendiente", in_progress: "En curso", done: "Hecho", discarded: "Descartado" };
const SC = { work: "Trabajo", personal: "Personal" }, PR = { low: "Baja", medium: "Media", high: "Alta" };
const PRK = { high: 0, medium: 1, low: 2 };
const TITLES = { attention: "Necesitan atención", active: "Expedientes activos", upcoming: "Próximos", hidden: "Ocultos temporalmente", records: "Registros" };
const EMPTY = { attention: "Nada requiere atención en este momento.", active: "No hay expedientes abiertos.", upcoming: "No hay deadlines más allá de 48 horas.", hidden: "No hay expedientes ocultos.", records: "Todavía no hay expedientes cerrados." };
const EV = { created: "Expediente abierto", status_changed: "Cambio de estado", snoozed: "Postergado (Volver a ver)", shown_now: "Mostrado ahora", resurfaced: "Reapareció: deadline urgente", edited: "Editado", reopened: "Reabierto" };
const ICON = { attention: "▲", active: "▰", upcoming: "▦", hidden: "◒", records: "▤" };

let db = load(), notice = null, formErr = null;
function load() { try { const r = localStorage.getItem(KEY); if (r) return JSON.parse(r); } catch (e) {} return { entries: [], events: [], next: 1 }; }
function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { flash("No se pudo guardar en este navegador. Exportá un respaldo.", "error"); } }
function flash(m, t = "success") { notice = { m, t }; }

const now = () => Date.now();
const p2 = n => String(n).padStart(2, "0");
const lp = ms => { const d = new Date(ms + TZ); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes() }; };
const fD = ms => { if (!ms) return "—"; const l = lp(ms); return `${p2(l.d)}/${p2(l.m + 1)}/${l.y}`; };
const fDT = ms => { if (!ms) return "Sin deadline"; const l = lp(ms); return `${fD(ms)} ${p2(l.h)}:${p2(l.mi)}`; };
const toUtc = (y, m, d, h, mi) => Date.UTC(y, m, d, h, mi) - TZ;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

// ---- Reglas de dominio ----
function ev(e, type, payload = {}) { db.events.push({ id: crypto.randomUUID(), entry_id: e.id, type, at: now(), payload }); }
const snoozeCount = id => db.events.filter(x => x.entry_id === id && x.type === "snoozed").length;
const isOpen = e => OPEN.includes(e.status);
const visible = e => !e.snoozed_until || e.snoozed_until <= now();

function reasons(e) {
  if (!isOpen(e)) return [];
  const n = now(), r = [];
  if (e.deadline) {
    if (e.deadline <= n) {
      const el = n - e.deadline, d = Math.floor(el / D);
      r.push(d >= 1 ? `Deadline vencido hace ${plural(d, "día", "días")}` : `Deadline vencido hace ${plural(Math.max(1, Math.floor(el / H)), "hora", "horas")}`);
    } else if (e.deadline <= n + 48 * H) {
      const l = lp(e.deadline), tomorrow = Math.floor((e.deadline + TZ) / D) === Math.floor((n + TZ) / D) + 1;
      r.push(tomorrow ? `Vence mañana a las ${p2(l.h)}:${p2(l.mi)}` : `Vence el ${fD(e.deadline)} a las ${p2(l.h)}:${p2(l.mi)}`);
    }
  }
  const c = snoozeCount(e.id); if (c >= 3) r.push(`Postergado ${c} veces`);
  const od = Math.floor((n - e.created) / D); if (od >= 21) r.push(`Abierto hace ${od} días`);
  const id = Math.floor((n - e.last_interaction) / D); if (id >= 10) r.push(`Sin interacción hace ${id} días`);
  return r;
}

function syncVisibility() { // un oculto reaparece solo al volverse urgente
  let ch = false;
  for (const e of db.entries) if (isOpen(e) && e.snoozed_until > now() && e.deadline && e.deadline - 48 * H <= now()) {
    ev(e, "resurfaced", { previous: e.snoozed_until }); e.snoozed_until = null; ch = true;
  }
  if (ch) save();
}

function list(view, scope, rs) {
  const n = now();
  let r = db.entries.filter(e => scope === "all" || e.scope === scope).map(e => ({ ...e, why: reasons(e), cnt: snoozeCount(e.id) }));
  if (view === "active") return r.filter(e => isOpen(e) && visible(e)).sort((a, b) => PRK[a.priority] - PRK[b.priority] || b.created - a.created);
  if (view === "attention") {
    const sev = e => !e.deadline ? 3 : e.deadline <= n ? 0 : e.deadline <= n + 48 * H ? 1 : 2;
    return r.filter(e => isOpen(e) && visible(e) && e.why.length).sort((a, b) => sev(a) - sev(b) || (a.deadline ?? 9e15) - (b.deadline ?? 9e15) || a.created - b.created);
  }
  if (view === "upcoming") return r.filter(e => isOpen(e) && visible(e) && e.deadline > n + 48 * H).sort((a, b) => a.deadline - b.deadline);
  if (view === "hidden") return r.filter(e => isOpen(e) && e.snoozed_until > n).sort((a, b) => a.snoozed_until - b.snoozed_until);
  r = r.filter(e => !isOpen(e) && (rs === "all" || e.status === rs));
  return r.sort((a, b) => (b.completed || b.discarded || b.updated) - (a.completed || a.discarded || a.updated));
}
const counts = scope => Object.fromEntries(Object.keys(TITLES).map(v => [v, list(v, scope, "all").length]));

function calcSnooze(p, amt, unit) {
  const n = now();
  if (p === "1h") return n + H; if (p === "3h") return n + 3 * H; if (p === "3d") return n + 3 * D; if (p === "1w") return n + 7 * D;
  if (p === "tomorrow") { const l = lp(n); return toUtc(l.y, l.m, l.d + 1, 9, 0); }
  if (p === "custom") {
    if (!(amt >= 1 && amt <= 999)) throw new Error("Indicá una cantidad entre 1 y 999");
    const u = { hours: H, days: D, weeks: 7 * D }[unit]; if (!u) throw new Error("Elegí horas, días o semanas");
    return n + amt * u;
  }
  throw new Error("Elegí una opción de Volver a ver");
}

function snooze(e, p, amt, unit) {
  if (!isOpen(e)) throw new Error("Sólo se pueden postergar expedientes abiertos");
  const n = now(), req = calcSnooze(p, amt, unit); let eff = req, cropped = false;
  if (e.deadline) {
    if (e.deadline <= n) throw new Error("El deadline está vencido. Este expediente no puede ocultarse.");
    const u = e.deadline - 48 * H;
    if (u <= n) throw new Error("El deadline entra en las próximas 48 horas. Este expediente debe seguir visible.");
    if (req > u) { eff = u; cropped = true; }
  }
  e.snoozed_until = eff; e.updated = e.last_interaction = n;
  ev(e, "snoozed", { preset: p, requested_until: req, effective_until: eff, cropped_by_deadline: cropped });
  return cropped ? "R.A.D.A.R. lo mostrará antes porque el deadline se vuelve urgente." : "El expediente quedó oculto temporalmente.";
}

function setStatus(e, s) {
  const n = now(), prev = e.status; e.status = s; e.updated = e.last_interaction = n; e.snoozed_until = null;
  if (s === "done") e.completed = n; if (s === "discarded") e.discarded = n;
  ev(e, "status_changed", { from: prev, to: s });
}

// ---- Vistas ----
const route = () => { const [v = "active", a = "all", b = "all"] = location.hash.slice(1).split("/"); return { v, a, b }; };

function card(e, view) {
  const n = e.id, num = String(e.number).padStart(3, "0"), open = isOpen(e), cn = e.character.slice(-3);
  const f = (act, extra, cls, label) => `<button class="button ${cls}" type="button" data-act="${act}" data-id="${n}" ${extra}>${label}</button>`;
  const acts = open ? (view === "hidden" ? f("show", "", "button-ink", "Mostrar ahora") : [
    f("status", `data-s="${e.status === "pending" ? "in_progress" : "pending"}"`, "", e.status === "pending" ? "En curso" : "Pendiente"),
    f("status", 'data-s="done"', "button-done", "Hecho"),
    `<details class="snooze-menu"><summary class="button">Volver a ver</summary><form data-form="snooze" data-id="${n}"><fieldset><legend>Ocultar hasta</legend>
      ${[["1h", "1 hora"], ["3h", "3 horas"], ["tomorrow", "Mañana, 09:00"], ["3d", "3 días"], ["1w", "1 semana"], ["custom", "Personalizado"]].map(([v, l], i) => `<label><input type="radio" name="preset" value="${v}" ${i ? "" : "required"}> ${l}</label>`).join("")}
      <span class="custom-snooze"><input type="number" name="amt" min="1" max="999" aria-label="Cantidad personalizada"><select name="unit" aria-label="Unidad personalizada"><option value="hours">horas</option><option value="days">días</option><option value="weeks">semanas</option></select></span></fieldset>
      <button class="button button-ink" type="submit">Confirmar</button></form></details>`].join("")) +
    `<a class="button" href="#edit/${n}">Editar</a>` + f("status", 'data-s="discarded" data-confirm="1"', "button-quiet", "Descartar")
    : `<a class="button" href="#entry/${n}">Ver historial</a>` + f("reopen", "", "button-ink", "Reabrir");
  return `<article class="entry-card ${e.why.length ? "has-attention" : ""}" id="entry-${n}">
  <div class="portrait-column"><div class="portrait-frame"><img src="characters/${e.character}.png" alt="Silueta identificadora del archivo ${cn}/100" loading="lazy"></div><span class="archive-label">ARCHIVO ${cn}/100</span></div>
  <div class="entry-document"><header class="entry-meta"><span><b>ID:</b> ${num}</span><span><b>Apertura:</b> ${fD(e.created)}</span><span><b>Origen:</b> Operador</span><span><b>Estado:</b> ${ST[e.status]}</span></header>
  <div class="entry-body"><div class="entry-copy"><h2><a href="#entry/${n}">${esc(e.title)}</a></h2><p class="entry-notes">${esc(e.notes) || "Sin notas adicionales."}</p>
  ${e.why.length ? `<ul class="attention-reasons" aria-label="Motivos de atención">${e.why.map(r => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}
  ${view === "hidden" && e.snoozed_until ? `<p class="return-date"><b>Reaparece:</b> ${fDT(e.snoozed_until)}</p>` : ""}</div>
  <dl class="entry-facts"><div><dt>Ámbito</dt><dd>${SC[e.scope]}</dd></div><div><dt>Prioridad</dt><dd>${PR[e.priority]}</dd></div>
  <div><dt>Deadline</dt><dd class="${e.why.length && e.deadline ? "deadline-alert" : ""}">${fDT(e.deadline)}</dd></div><div><dt>Postergaciones</dt><dd>${e.cnt}</dd></div></dl></div>
  <footer class="entry-actions">${acts}</footer></div>
  ${e.why.length ? '<span class="attention-stamp" aria-hidden="true">Atención</span>' : ""}
  ${e.status === "done" ? '<span class="status-stamp stamp-done" aria-hidden="true">Hecho</span>' : ""}${e.status === "discarded" ? '<span class="status-stamp stamp-discarded" aria-hidden="true">Descartado</span>' : ""}</article>`;
}

function shell(view, scope, body) {
  const c = counts(scope);
  const nav = Object.keys(TITLES).map(v => `<a class="nav-item ${v === "attention" ? "nav-attention" : ""} ${v === view ? "is-active" : ""}" href="#${v}/${scope}/all" ${v === view ? 'aria-current="page"' : ""}>
    <span class="nav-icon ${v === "attention" ? "attention-triangle" : ""}" aria-hidden="true">${v === "attention" ? "!" : ICON[v]}</span><span>${TITLES[v]}</span><strong>${c[v]}</strong></a>`).join("");
  return `<a class="skip-link" href="#contenido">Saltar al contenido</a><div class="app-shell"><aside class="sidebar" aria-label="Navegación principal">
  <a class="brand" href="#active/${scope}/all" aria-label="R.A.D.A.R., inicio"><span class="radar-mark" aria-hidden="true"><i></i></span><span class="wordmark">R<span>.</span>A<span>.</span>D<span>.</span>A<span>.</span>R<span>.</span></span><small>Registro Activo de<br>Asuntos Relevantes</small></a>
  <nav class="view-nav">${nav}</nav>
  <footer class="sidebar-meta"><span>Archivo central R.A.D.A.R.</span><span>Versión web 0.3.0</span><span>Siluetas disponibles: 100/100</span>
  <button class="button" type="button" data-act="export">Exportar respaldo</button><label class="button">Importar respaldo<input type="file" accept="application/json" data-import hidden></label></footer></aside>
  <main id="contenido" class="main-content">${notice ? `<div class="notice notice-${notice.t}" role="${notice.t === "error" ? "alert" : "status"}">${esc(notice.m)}<button type="button" aria-label="Cerrar aviso" data-act="dismiss">×</button></div>` : ""}${body}</main></div>`;
}

function pageList(view, scope, rs) {
  const items = list(view, scope, rs), sc = scope === "all" ? "work" : scope;
  const filt = [["all", "Todo"], ["work", "Trabajo"], ["personal", "Personal"]].map(([k, l]) => `<a class="filter-button ${scope === k ? "is-active" : ""}" href="#${view}/${k}/${rs}">${l}</a>`).join("");
  const rf = view === "records" ? `<nav class="record-filters">${[["all", "Todos"], ["done", "Hechos"], ["discarded", "Descartados"]].map(([k, l]) => `<a class="record-filter ${rs === k ? "is-active" : ""}" href="#records/${scope}/${k}">${l}</a>`).join("")}</nav>` : "";
  return `<header class="content-toolbar"><nav class="scope-filters" aria-label="Filtrar por ámbito">${filt}</nav><a class="primary-button" href="#new/${sc}">Nuevo expediente</a></header>
  <div class="view-heading"><div><p class="eyebrow">Vista operativa / ${plural(items.length, "resultado", "resultados")}</p><h1>${TITLES[view]}</h1></div>${view === "attention" ? '<span class="view-signal">!</span>' : ""}</div>${rf}
  ${items.length ? `<section class="entry-list">${items.map(e => card(e, view)).join("")}</section>` : `<section class="empty-state"><span class="empty-index">000</span><h2>Sin expedientes en esta sección</h2><p>${EMPTY[view]}</p></section>`}`;
}

function pageForm(id, defScope, err) {
  const e = id ? db.entries.find(x => x.id === id) : null; if (id && !e) return pageList("active", "all", "all");
  const dl = e?.deadline ? lp(e.deadline) : null, v = { s: e?.scope || defScope, p: e?.priority || "medium" };
  const radios = (name, obj, cur) => Object.entries(obj).map(([k, l]) => `<label><input type="radio" name="${name}" value="${k}" required ${cur === k ? "checked" : ""}> ${l}</label>`).join("");
  return `<header class="page-header"><p class="eyebrow">Mesa de entrada</p><h1>${e ? "Editar expediente" : "Nuevo expediente"}</h1><p>Registrá lo esencial. El archivo, el ID y el origen se asignan automáticamente.</p></header>
  ${err ? `<div class="notice notice-error" role="alert">${esc(err)}</div>` : ""}
  <form class="entry-form" data-form="entry" data-id="${id || ""}"><label class="field field-wide"><span>Título <b aria-hidden="true">*</b></span><input name="title" maxlength="160" required autofocus value="${esc(e?.title)}"></label>
  <fieldset class="field-group"><legend>Ámbito</legend>${radios("scope", SC, v.s)}</fieldset><fieldset class="field-group"><legend>Prioridad</legend>${radios("priority", PR, v.p)}</fieldset>
  <div class="deadline-fields"><label class="field"><span>Fecha límite <small>(opcional)</small></span><input type="date" name="dd" value="${dl ? `${dl.y}-${p2(dl.m + 1)}-${p2(dl.d)}` : ""}"></label>
  <label class="field"><span>Hora <small>(opcional; por defecto 23:59)</small></span><input type="time" name="dt" value="${dl ? `${p2(dl.h)}:${p2(dl.mi)}` : ""}"></label></div>
  <label class="field field-wide"><span>Notas <small>(opcional)</small></span><textarea name="notes" rows="6">${esc(e?.notes)}</textarea></label>
  <div class="form-actions"><button class="primary-button" type="submit">${e ? "Guardar cambios" : "Abrir expediente"}</button><a class="button" href="#active/all/all">Cancelar</a></div></form>`;
}

function pageDetail(id) {
  const e = db.entries.find(x => x.id === id); if (!e) return pageList("active", "all", "all");
  const full = { ...e, why: reasons(e), cnt: snoozeCount(e.id) }, evs = db.events.filter(x => x.entry_id === id).sort((a, b) => a.at - b.at);
  return `<header class="page-header detail-header"><div><p class="eyebrow">Ficha completa</p><h1>Expediente ${String(e.number).padStart(3, "0")}</h1></div><a class="button" href="#active/all/all">Volver al archivo</a></header>
  <section class="entry-list detail-card">${card(full, "detail")}</section><section class="history-section"><div class="view-heading"><h2>Historial de actuaciones</h2></div>
  <ol class="event-timeline">${evs.map(x => `<li><time>${fDT(x.at)}</time><strong>${EV[x.type] || x.type}${x.type === "status_changed" ? `: ${ST[x.payload.from]} → ${ST[x.payload.to]}` : ""}</strong></li>`).join("") || "<li>Sin eventos registrados.</li>"}</ol></section>`;
}

function render() {
  syncVisibility();
  const { v, a, b } = route();
  let view = v, scope = a, body;
  if (v === "new") { body = pageForm(null, a === "personal" ? "personal" : "work", formErr); view = "active"; scope = "all"; }
  else if (v === "edit") { body = pageForm(a, "work", formErr); view = "active"; scope = "all"; }
  else if (v === "entry") { body = pageDetail(a); view = "active"; scope = "all"; }
  else { if (!TITLES[v]) view = "active"; if (!["all", "work", "personal"].includes(scope)) scope = "all"; body = pageList(view, scope, ["all", "done", "discarded"].includes(b) ? b : "all"); }
  document.body.dataset.view = view; document.title = "R.A.D.A.R.";
  document.getElementById("app").innerHTML = shell(view, scope, body); formErr = null;
}

// ---- Eventos ----
const cur = id => db.entries.find(x => x.id === id);
function act(fn, ok) { try { const m = fn(); save(); flash(ok || m || "Listo"); } catch (err) { flash(err.message, "error"); } render(); }

document.addEventListener("click", ev_ => {
  const b = ev_.target.closest("[data-act]");
  if (!b) { document.querySelectorAll(".snooze-menu[open]").forEach(m => { if (!m.contains(ev_.target)) m.removeAttribute("open"); }); return; }
  const e = cur(b.dataset.id), a = b.dataset.act;
  if (a === "dismiss") { notice = null; render(); }
  else if (a === "export") {
    const u = URL.createObjectURL(new Blob([JSON.stringify(db, null, 2)], { type: "application/json" })), l = lp(now()), x = document.createElement("a");
    x.href = u; x.download = `radar-respaldo-${l.y}${p2(l.m + 1)}${p2(l.d)}.json`; x.click(); URL.revokeObjectURL(u);
  } else if (a === "status" && e) {
    if (b.dataset.confirm && !confirm("¿Descartar este expediente? Quedará conservado en Registros y podrá reabrirse.")) return;
    act(() => setStatus(e, b.dataset.s), "Estado actualizado.");
  } else if (a === "show" && e) act(() => { e.snoozed_until = null; e.updated = e.last_interaction = now(); ev(e, "shown_now"); }, "El expediente vuelve a estar visible.");
  else if (a === "reopen" && e) act(() => { const p = e.status; e.status = "pending"; e.completed = e.discarded = null; e.updated = e.last_interaction = now(); ev(e, "reopened", { from: p }); }, "Expediente reabierto.");
});

document.addEventListener("submit", s => {
  const f = s.target.closest("form[data-form]"); if (!f) return; s.preventDefault();
  const d = Object.fromEntries(new FormData(f)), e = cur(f.dataset.id);
  if (f.dataset.form === "snooze" && e) return act(() => snooze(e, d.preset, parseInt(d.amt, 10), d.unit));
  const title = (d.title || "").trim(); if (!title) { formErr = "El título es obligatorio."; return render(); }
  let deadline = null;
  if (d.dd) { const [y, m, dy] = d.dd.split("-").map(Number), [h, mi] = (d.dt || "23:59").split(":").map(Number); deadline = toUtc(y, m - 1, dy, h, mi); }
  const n = now();
  if (e) { Object.assign(e, { title, scope: d.scope, priority: d.priority, deadline, notes: (d.notes || "").trim(), updated: n, last_interaction: n }); ev(e, "edited"); flash("Cambios guardados."); }
  else {
    const ne = { id: crypto.randomUUID(), number: db.next++, title, notes: (d.notes || "").trim(), scope: d.scope, priority: d.priority, status: "pending", deadline, snoozed_until: null,
      character: `character_${String(1 + Math.floor(Math.random() * 100)).padStart(3, "0")}`, created: n, updated: n, last_interaction: n, completed: null, discarded: null };
    db.entries.push(ne); ev(ne, "created"); flash("Expediente abierto.");
  }
  save(); const target = `#active/${d.scope}/all`;
  if (location.hash === target) render(); else location.hash = target;
});

document.addEventListener("change", c => {
  const i = c.target.closest("[data-import]"); if (!i || !i.files[0]) return;
  i.files[0].text().then(t => {
    const j = JSON.parse(t); if (!Array.isArray(j.entries) || !Array.isArray(j.events)) throw new Error("bad");
    if (confirm(`Esto reemplaza los datos actuales por el respaldo (${j.entries.length} expedientes). ¿Continuar?`)) { db = j; save(); flash("Respaldo importado."); }
  }).catch(() => flash("El archivo no es un respaldo válido de R.A.D.A.R.", "error")).finally(render);
});

window.addEventListener("hashchange", () => { notice = null; render(); });
setInterval(() => { if (!document.querySelector("details[open], form[data-form=entry]")) render(); }, 60000);
render();
