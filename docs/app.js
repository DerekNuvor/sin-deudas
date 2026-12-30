import * as M from './motor.js';
import * as B from './boveda.js';
import * as D from './datos.js';

const $ = s => document.querySelector(s), vista = $('#vista'), barra = $('#barra'), hoja = $('#hoja');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $$ = c => c == null ? 'Falta' : (c < 0 ? '−' : '') + '$' + (Math.floor(Math.abs(c) / 100)).toLocaleString('en-US') + '.' + String(Math.abs(c) % 100).padStart(2, '0');
const simple = c => c == null ? '' : `${Math.floor(c / 100)}.${String(c % 100).padStart(2, '0')}`;
const pct = t => t == null ? 'Falta la tasa' : (t / 10000).toFixed(2) + ' %';
const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const mesTxt = m => m ? `${MES[+m.slice(5) - 1]} de ${m.slice(0, 4)}` : '';
const fecha = f => f ? `${+f.slice(8)} de ${MES[+f.slice(5, 7) - 1]}` : 'fecha pendiente';
const hoy = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

let e = null, pesta = 'inicio', detalle = null, extraPlan = 0;

// ---------- Avisos y formularios ----------
let relojAviso;
function aviso(t) { const a = $('#aviso'); a.textContent = t; a.classList.add('ver'); clearTimeout(relojAviso); relojAviso = setTimeout(() => a.classList.remove('ver'), 3200); }
async function salvar(msg) {
  try { await B.guardar(e); if (msg) aviso(msg); } catch { aviso('No se pudo guardar. Exporta una copia y vuelve a abrir la app.'); }
  pintar();
}
function campo(c) {
  const a = `name="${c.k}" id="c-${c.k}"`, ay = c.ayuda ? `<small>${esc(c.ayuda)}</small>` : '';
  if (c.tipo === 'si') return `<label class="si"><input type="checkbox" ${a} ${c.valor ? 'checked' : ''}><span>${esc(c.label)}${ay}</span></label>`;
  if (c.tipo === 'opcion') return `<label class="c">${esc(c.label)}<select ${a}>${c.opciones.map(([v, t]) => `<option value="${esc(v)}" ${v === c.valor ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>${ay}</label>`;
  const num = ['dinero', 'tasa', 'dia'].includes(c.tipo), v = c.tipo === 'dinero' ? simple(c.valor) : c.tipo === 'tasa' ? (c.valor == null ? '' : String(c.valor / 10000)) : c.valor;
  return `<label class="c">${esc(c.label)}<input ${a} type="${c.tipo === 'fecha' ? 'date' : c.tipo === 'clave' ? 'password' : 'text'}" ${num ? 'inputmode="decimal"' : ''} autocomplete="${c.auto || 'off'}" maxlength="${c.max || 120}" value="${esc(v)}">${ay}</label>`;
}
function leer(f, campos) {
  const r = {};
  for (const c of campos) {
    const el = f.elements[c.k], v = el.type === 'checkbox' ? el.checked : el.value.trim();
    const mal = t => { el.focus(); throw new Error(`${c.label}: ${t}`); };
    if (c.tipo === 'si' || c.tipo === 'opcion') { r[c.k] = v; continue; }
    if (v === '') { if (!c.opcional) mal('falta este dato.'); r[c.k] = c.tipo === 'texto' ? '' : null; continue; }
    if (c.tipo === 'dinero') { r[c.k] = M.leerDinero(v); if (r[c.k] == null) mal('escribe un monto como 125.50.'); }
    else if (c.tipo === 'tasa') { r[c.k] = M.leerTasa(v); if (r[c.k] == null) mal('escribe un número como 30.00.'); }
    else if (c.tipo === 'dia') { r[c.k] = /^\d{1,2}$/.test(v) && +v >= 1 && +v <= 31 ? +v : mal('escribe un día del 1 al 31.'); }
    else r[c.k] = v;
  }
  return r;
}
function pedir(titulo, campos, alGuardar, { boton = 'Guardar', nota = '', borrar } = {}) {
  hoja.innerHTML = `<form novalidate><h2>${esc(titulo)}</h2>${nota ? `<p class="sua">${esc(nota)}</p>` : ''}${campos.map(campo).join('')}<p class="error" role="alert"></p>
    <button class="b">${esc(boton)}</button>${borrar ? '<button type="button" class="b mal" data-x="borrar">Eliminar</button>' : ''}<button type="button" class="b dos" data-x="cerrar">Cancelar</button></form>`;
  const f = hoja.querySelector('form'), err = hoja.querySelector('.error');
  f.onsubmit = async ev => {
    ev.preventDefault(); err.textContent = '';
    const b = f.querySelector('button'); b.disabled = true;
    try { await alGuardar(leer(f, campos)); hoja.close(); } catch (x) { err.textContent = x.message; } finally { b.disabled = false; }
  };
  f.onclick = ev => {
    const x = ev.target.dataset.x;
    if (x === 'cerrar') hoja.close();
    if (x === 'borrar') { if (ev.target.dataset.seguro) { borrar(); hoja.close(); } else { ev.target.dataset.seguro = 1; ev.target.textContent = 'Toca otra vez para eliminar'; } }
  };
  hoja.showModal();
}

// ---------- Piezas ----------
const fila = (t, sub, v, acc = '') => `<${acc ? `button class="fila" ${acc}` : 'div class="fila"'}><span>${esc(t)}${sub ? `<small>${esc(sub)}</small>` : ''}</span><b>${esc(v)}</b></${acc ? 'button' : 'div'}>`;
const caja = (filas, vacio) => `<div class="caja">${filas.join('') || `<p class="fila sua">${esc(vacio || '')}</p>`}</div>`;
const boton = (t, a, cls = '') => `<button class="b ${cls}" data-a="${a}">${esc(t)}</button>`;
const mayus = s => s ? s[0].toUpperCase() + s.slice(1) : '';
const totalCuotas = () => e.tarjetas.flatMap(t => t.cuotas).reduce((s, q) => s + q.saldo, 0);
const tarjeta = id => e.tarjetas.find(t => t.id === id);

function alertas(c) {
  let h = '';
  if (e.ejemplo) h += '<div class="nota calma"><b>Datos ficticios.</b> Son inventados para que conozcas la app.</div>';
  if (c.vencidas.length) h += `<div class="nota peligro"><b>Ponte al día primero.</b> ${c.vencidas.map(t => esc(t.nombre)).join(', ')} tiene un pago vencido.</div>`;
  if (c.faltan.length) h += `<div class="nota"><details><summary>Faltan ${plural(c.faltan.length, 'dato', 'datos')}: el plan es provisional</summary><ul>${c.faltan.map(f => `<li>${esc(f)}</li>`).join('')}</ul></details></div>`;
  const s = c.elegido;
  if (s.estado === 'no-alcanza') {
    const rec = e.gastos.filter(g => !g.esencial && g.monto);
    h += `<div class="nota peligro"><b>En ${mesTxt(s.mes)} te faltan ${$$(s.falta)} para los pagos mínimos.</b><br>Tienes ${$$(s.disponible)} y necesitas ${$$(s.obligatorio)}. Por ahora no hagas pagos extra: cubre los mínimos en orden de fecha y guarda lo que sobre. Llama a tus bancos antes de la fecha límite.${rec.length ? ` Puedes revisar: ${rec.map(g => `${esc(g.nombre)} (${$$(M.mensual(g.monto, g.frecuencia))})`).join(', ')}.` : ''}</div>`;
  }
  if (s.estado === 'nunca') h += '<div class="nota peligro"><b>Con este pago la deuda nunca se termina.</b> Lo que pagas no cubre los intereses.</div>';
  const corto = c.deudas.filter(M.minimoNoCubre);
  if (corto.length) h += `<div class="nota"><b>El mínimo no cubre los intereses</b> en ${corto.map(d => esc(d.nombre)).join(', ')}. Paga más que el mínimo.</div>`;
  if (c.mensualFalta && Math.abs(c.mensualFalta - (s.falta || 0)) > 5000) h += `<div class="nota peligro"><b>En un mes normal te faltan ${$$(c.mensualFalta)}</b> para cubrir mínimos y cuotas.</div>`;
  if (c.fuera.length) h += `<div class="nota"><b>El plan todavía no incluye</b> ${c.fuera.map(d => esc(d.nombre)).join(', ')}, porque faltan su tasa o su pago mínimo. El orden puede cambiar.</div>`;
  return h;
}
const pagoTarjeta = (c, id) => {
  const p = c.elegido.meses?.[0]?.pagos; if (!p) return null;
  return c.deudas.filter(d => d.tarjeta === id).reduce((s, d) => s + (p[d.id] || 0), 0);
};
const minimoPend = t => t.minimo == null ? null : Math.min(t.saldo, Math.max(0, t.minimo - t.pagadoCiclo));

// ---------- Pantallas ----------
const P = {};
P.inicio = c => {
  if (!e.tarjetas.length) return `<h1>Tu plan</h1>${alertas(c)}<p>Agrega tu primera tarjeta y te diré cuál pagar primero, cuánto y cuándo quedas libre.</p>${boton('Agregar tarjeta', 'tarjeta')}${boton('Cargar un archivo de datos', 'importar', 'dos')}`;
  const s = c.elegido, d = c.orden[0], t = d && tarjeta(d.tarjeta), ok = s.estado === 'ok';
  let h = '<h1>Tu plan</h1>';
  if (c.total === 0) h += '<div class="clave"><div class="grande">Sin deudas</div><p>Terminaste de pagar todas tus tarjetas.</p></div>';
  else if (ok && t) {
    const monto = s.meses[0].pagos[d.id] || 0, m = c.planes.minimos;
    const ahorro = m.estado === 'ok' ? `Así ahorras ${$$(m.intereses - s.intereses)} en intereses frente a pagar solo mínimos.` : 'Pagando solo mínimos nunca terminarías.';
    h += `<div class="clave"><small>Paga primero</small><h3>${esc(d.nombre)}</h3><div class="grande num">${$$(monto)}</div><p>antes del ${fecha(t.limite)}</p>
      <p>${d.mora ? 'Tiene un pago vencido, que genera mora. ' : ''}Cobra ${pct(d.tasa)} anual. ${ahorro}</p></div>`;
  }
  else {
    const u = e.tarjetas.filter(x => x.saldo > 0 && x.limite && minimoPend(x) > 0).sort((a, b) => a.limite.localeCompare(b.limite))[0];
    if (u) h += `<div class="clave"><small>Tu próximo pago mínimo</small><h3>${esc(u.nombre)}</h3><div class="grande num">${$$(minimoPend(u))}</div><p>antes del ${fecha(u.limite)}</p>${d && s.estado !== 'no-alcanza' ? `<p>Cuando tengas dinero extra, envíalo a ${esc(d.nombre)}, que cobra ${pct(d.tasa)} anual.</p>` : ''}</div>`;
  }
  h += `<div class="par"><div class="caja"><small>Deuda total</small><b class="num">${$$(c.total)}</b>${totalCuotas() ? `<small>Incluye ${$$(totalCuotas())} en extrafinanciamientos y cuotas</small>` : ''}</div><div class="caja"><small>Libre de deudas</small><b>${ok ? mesTxt(s.fin) || 'Ya' : 'Sin fecha'}</b></div></div><div class="sep"></div>${alertas(c)}`;
  const px = e.tarjetas.filter(x => x.saldo > 0 && x.limite && (minimoPend(x) == null || minimoPend(x) > 0)).sort((a, b) => a.limite.localeCompare(b.limite));
  h += `<h2>Próximos pagos</h2>${caja(px.map(x => { const p = pagoTarjeta(c, x.id); return fila(x.nombre, `Antes del ${fecha(x.limite)}. ${x.cicloPagado ? 'El banco marca el mínimo como pagado' : x.minimo == null ? 'Falta el pago mínimo' : `Mínimo ${$$(minimoPend(x))}`}`, x.cicloPagado ? 'Pagado' : x.minimo == null ? '' : p == null ? $$(minimoPend(x)) : $$(p), `data-a="ver" data-id="${x.id}"`); }), 'No tienes pagos pendientes en este ciclo.')}`;
  const pag = e.tarjetas.flatMap(x => x.historial).filter(x => x.tipo === 'pago').reduce((a, x) => a + x.monto, 0);
  if (pag) h += `<h2>Progreso</h2><div class="caja aire"><progress max="${pag + c.total}" value="${pag}" aria-label="Progreso"></progress><p>Llevas ${$$(pag)} en pagos registrados.</p></div>`;
  return h + (e.ejemplo ? boton('Empezar con mis datos', 'empezar', 'dos') : '');
};

P.tarjetas = c => {
  if (detalle && tarjeta(detalle)) return verTarjeta(c, tarjeta(detalle));
  const pos = id => { const i = c.orden.findIndex(d => d.tarjeta === id); return i < 0 ? 999 : i; };
  const l = [...e.tarjetas].sort((a, b) => pos(a.id) - pos(b.id));
  return `<h1>Tarjetas</h1><p class="sua">${c.orden.length ? 'En el orden en que conviene pagarlas.' : 'El orden aparecerá cuando estén todas las tasas.'}</p>
    ${l.length ? caja([fila('Saldo de las tarjetas', '', $$(c.total - totalCuotas())), fila('Extrafinanciamientos y cuotas', '', $$(totalCuotas())), fila('Deuda total', '', $$(c.total))]) + '<div class="sep"></div>' : ''}
    ${caja(l.flatMap((t, i) => [fila(`${c.orden.length && t.saldo ? i + 1 + '. ' : ''}${t.nombre} ·${t.ult4}`, `${pct(M.tasaReal(t.tasa, t.iva))}${t.iva ? ' con IVA' : ''}. Vence el ${fecha(t.limite)}`, $$(t.saldo), `data-a="ver" data-id="${t.id}"`), ...t.cuotas.filter(q => q.saldo).map(q => fila(mayus(q.nombre), `${q.avance ? `Cuota ${q.avance}. ` : ''}${$$(q.cuota)} al mes`, $$(q.saldo), `data-a="ver" data-id="${t.id}"`).replace('class="fila"', 'class="fila hija"'))]), 'Todavía no hay tarjetas.')}
    ${boton('Agregar tarjeta', 'tarjeta')}`;
};
function verTarjeta(c, t) {
  const p = pagoTarjeta(c, t.id);
  return `<button class="b dos" data-a="volver">Volver a Tarjetas</button><div class="sep"></div><h1>${esc(t.nombre)}</h1>
    ${caja([fila('Saldo', '', $$(t.saldo)), fila('Tasa anual', t.iva ? 'Incluye el 13 % de IVA' : '', pct(M.tasaReal(t.tasa, t.iva))), fila('Pago mínimo', t.mora ? `Incluye ${$$(t.mora)} en mora` : '', $$(t.minimo)), fila('Pagado en este ciclo', '', $$(t.pagadoCiclo)), fila('Te conviene pagar este mes', 'Incluye sus cuotas', p == null ? 'Sin plan' : $$(p)), fila('Fecha límite', '', fecha(t.limite)), fila('Fecha de corte', '', fecha(t.corte))])}
    ${boton('Registrar pago', 'pago')}${boton('Registrar compra', 'compra', 'dos')}${boton('Nuevo estado de cuenta', 'estado', 'dos')}${boton('Editar tarjeta', 'editar', 'dos')}
    <h2>Cuotas y extrafinanciamientos</h2>${caja(t.cuotas.map(q => fila(mayus(q.nombre), `${$$(q.cuota)} al mes, ${pct(M.tasaReal(q.tasa, q.iva))}${q.avance ? `, ${q.avance}` : ''}`, $$(q.saldo), `data-a="cuota" data-id="${q.id}"`)), 'Esta tarjeta no tiene cuotas.')}
    ${t.cuotas.length ? '<p class="sua"><small>Un abono extra a la tarjeta puede no aplicarse a las cuotas. Confírmalo con el banco.</small></p>' : ''}${boton('Agregar cuotas', 'cuota', 'dos')}
    <h2>Historial</h2>${caja([...t.historial].reverse().slice(0, 40).map(x => fila(x.tipo === 'pago' ? 'Pago' : x.fijo ? 'Compra ya incluida en tus gastos' : 'Compra', fecha(x.fecha) + (x.nota ? `, ${x.nota}` : ''), (x.tipo === 'pago' ? '−' : '') + $$(x.monto))), 'Aquí verás tus pagos y compras.')}`;
}

function grafica(planes, total) {
  const S = [['avalancha', 1, 'Avalancha'], ['nieve', 2, 'Bola de nieve'], ['minimos', 3, 'Solo mínimos']].filter(([k]) => planes[k].estado === 'ok');
  if (!S.length) return '';
  const W = 340, H = 190, L = 44, R = 8, T = 10, Ab = 26, ini = Math.max(total, ...S.map(([k]) => planes[k].meses[0].saldo));
  const n = Math.max(...S.map(([k]) => planes[k].n)), paso = Math.pow(10, Math.floor(Math.log10(ini / 100))), tope = Math.ceil(ini / 100 / paso) * paso * 100;
  const x = i => L + (W - L - R) * i / Math.max(1, n), y = v => T + (H - T - Ab) * (1 - v / tope);
  const kk = v => v >= 100000 ? `$${+(v / 100000).toFixed(1)}k` : `$${Math.round(v / 100)}`;
  let g = [0, .5, 1].map(f => `<line class="${f ? 'rej' : 'eje'}" x1="${L}" x2="${W - R}" y1="${y(tope * f)}" y2="${y(tope * f)}"/><text x="${L - 6}" y="${y(tope * f) + 4}" text-anchor="end">${kk(tope * f)}</text>`).join('');
  g += `<text x="${L}" y="${H - 6}">Hoy</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${plural(n, 'mes', 'meses')}</text>`;
  for (const [k, i] of [...S].reverse()) g += `<path class="l${i}" d="M${[{ saldo: total }, ...planes[k].meses].map((m, j) => `${x(j).toFixed(1)} ${y(m.saldo).toFixed(1)}`).join('L')}"/>`;
  return `<div class="ley">${S.map(([, i, t]) => `<span><i class="f${i}"></i>${t}</span>`).join('')}</div>
    <svg class="graf" viewBox="0 0 ${W} ${H}" role="img" aria-label="Deuda pendiente mes a mes. Los valores están en la tabla." data-n="${n}" data-l="${L}" data-r="${R}" data-w="${W}">${g}<line id="mira" class="eje" y1="${T}" y2="${H - Ab}" x1="-9" x2="-9"/></svg><p id="lectura" class="sua num"><small>Toca la gráfica para ver un mes.</small></p>`;
}
function textoExtra() {
  const sin = D.calcular(e, hoy()).elegido, s = D.calcular(e, hoy(), extraPlan).elegido;
  const gana = !extraPlan ? 'Mueve el control para probar.' : s.estado !== 'ok' ? 'Todavía no alcanza para terminar.' : sin.estado !== 'ok' ? `Terminarías en ${mesTxt(s.fin)}.` : `Terminas ${sin.n > s.n ? plural(sin.n - s.n, 'mes', 'meses') + ' antes' : 'el mismo mes'} y ahorras ${$$(sin.intereses - s.intereses)}.`;
  return `<b class="num">${$$(extraPlan)} más al mes.</b> ${gana}`;
}
P.plan = () => {
  const c = D.calcular(e, hoy(), extraPlan), s = c.elegido, pl = c.planes;
  if (!c.deudas.length) return `<h1>Plan</h1><p>Agrega tus tarjetas para ver el plan mes a mes.</p>`;
  const r = p => p.estado === 'ok' ? [mesTxt(p.fin), plural(p.n, 'mes', 'meses'), $$(p.intereses)] : p.estado === 'nunca' ? ['Nunca termina', '', ''] : ['Sin plan', '', ''];
  const tab = [['Avalancha', pl.avalancha], ['Bola de nieve', pl.nieve], ['Solo mínimos', pl.minimos]].map(([n, p]) => { const [a, b, i] = r(p); return `<tr><td><b>${n}</b><br><small>${b}</small></td><td>${a}</td><td class="der">${i}</td></tr>`; }).join('');
  let dif = '';
  if (pl.avalancha.estado === 'ok' && pl.nieve.estado === 'ok') { const x = pl.nieve.intereses - pl.avalancha.intereses, m = pl.nieve.n - pl.avalancha.n; dif = x > 0 ? `<p>Con avalancha ahorras ${$$(x)}${m > 0 ? ` y terminas ${plural(m, 'mes', 'meses')} antes` : ''} frente a bola de nieve.</p>` : '<p>Con tus datos, ambos métodos cuestan prácticamente lo mismo.</p>'; }
  const nom = id => c.deudas.find(d => d.id === id)?.nombre || '';
  const cal = s.estado === 'ok' ? s.meses.map((m, i) => `<details class="linea"><summary>${mesTxt(m.mes)}<small class="num"> · quedan ${$$(m.saldo)}</small></summary>${Object.entries(m.pagos).map(([k, v]) => fila(nom(k), '', $$(v))).join('')}</details>`).join('') : '';
  return `<h1>Plan</h1><div class="seg" role="group" aria-label="Método"><button data-a="metodo" data-id="avalancha" aria-pressed="${e.metodo === 'avalancha'}">Avalancha</button><button data-a="metodo" data-id="nieve" aria-pressed="${e.metodo === 'nieve'}">Bola de nieve</button></div>
    <p class="sua">${e.metodo === 'avalancha' ? 'Primero la tasa más alta. Es la opción recomendada porque pagas menos intereses.' : 'Primero el saldo más pequeño. Cierras tarjetas antes, pero sueles pagar más intereses.'}</p>${alertas(c)}
    <div class="caja aire"><h3>¿Y si pago más?</h3><input type="range" id="extra" min="0" max="50000" step="1000" value="${extraPlan}" aria-label="Pago adicional al mes"><p id="extraTxt">${textoExtra()}</p></div>
    <h2>Cómo baja tu deuda</h2><div class="caja aire">${grafica(pl, c.deudas.reduce((a, d) => a + d.saldo, 0))}</div>
    <h2>Comparación</h2><div class="caja"><table><tr><th>Método</th><th>Terminas</th><th class="der">Intereses</th></tr>${tab}</table></div><div class="sep"></div>${dif}${extras(c)}
    ${cal ? `<h2>Mes a mes</h2><div class="caja">${cal}</div>` : ''}<p class="sua"><small>Es una estimación: supone que no haces compras nuevas y no incluye comisiones. Tu banco puede calcular el interés de otra forma.</small></p>`;
};
function extras(c) {
  let h = `<h2>Ingresos extraordinarios</h2>${caja(e.extras.map(x => fila(x.nombre, x.usado ? 'Ya aplicado' : x.recibido ? 'Recibido, disponible para tus deudas' : `Esperado el ${fecha(x.fecha)}. Todavía no cuenta en el plan`, $$(x.monto), `data-a="extra" data-id="${x.id}"`)), 'Agrega aquí un depósito a plazo, un bono u otro ingreso.')}`;
  const x = e.extras.find(x => !x.usado), cu = c.deudas.filter(d => d.cuotas && d.tasa > 0).sort((a, b) => b.minimo - a.minimo)[0];
  if (x && cu && !c.deudas.some(d => d.tasa == null || d.minimo == null)) {
    const o = { ...c.opciones, ajustes: { 0: c.ajuste - (x.recibido ? x.monto : 0) }, metodo: 'avalancha' }, r = M.compararDestino(c.deudas, x.monto, cu.id, o);
    const f = (n, q, rec) => `<tr><td><b>${esc(n)}</b>${rec ? '<br><small>Recomendada</small>' : ''}</td><td class="num">${q.resultado.estado === 'ok' ? `${mesTxt(q.resultado.fin)}<br><small>${$$(q.resultado.intereses)} de interés</small>` : 'No alcanza'}</td><td class="der">${$$(q.liberado)}</td></tr>`;
    h += `<h2>Cómo usar ${$$(x.monto)}</h2><div class="caja"><table><tr><th>Opción</th><th>Terminas</th><th class="der">Liberas al mes</th></tr>${f('Tasa más alta primero', r.porTasa, r.recomendar === 'porTasa')}${f(`Cancelar ${cu.nombre}`, r.anticipada, r.recomendar === 'anticipada')}</table></div><p class="sua"><small>Calculado con los saldos de hoy, como si ya tuvieras el dinero.</small></p>`;
  }
  return h + boton('Agregar ingreso extraordinario', 'extra', 'dos');
}

P.presupuesto = c => {
  const a = c.actual, dep = [D.depositosDe(e, M.sumarMeses(c.mes, -1)).at(-1), ...D.depositosDe(e, c.mes), ...e.otros.filter(o => o.fecha.startsWith(c.mes))];
  const pagos = [...e.tarjetas.filter(t => t.limite?.startsWith(c.mes) && minimoPend(t) > 0).map(t => ({ nombre: `Mínimo ${t.nombre}`, fecha: t.limite, monto: minimoPend(t) })),
    ...e.gastos.filter(g => g.monto && g.dia).map(g => ({ nombre: g.nombre, fecha: `${c.mes}-${String(g.dia).padStart(2, '0')}`, monto: M.mensual(g.monto, g.frecuencia) }))];
  for (const t of e.tarjetas) for (const k of t.cuotas) if (k.cobro === 'aparte' && k.saldo && !t.cicloPagado && t.limite?.startsWith(c.mes)) pagos.push({ nombre: `Cuota ${t.nombre}, ${k.nombre}`, fecha: t.limite, monto: Math.min(k.cuota, k.saldo) });
  const q = M.porQuincena(dep, pagos), l = p => fila(p.nombre, fecha(p.fecha), $$(p.monto));
  const sinDia = e.gastos.filter(g => g.monto && !g.dia).length;
  return `<h1>Presupuesto</h1><p class="sua">${mesTxt(c.mes)}</p>
    ${c.faltan.length ? '<div class="nota"><b>Faltan datos.</b> Toca los gastos pendientes para completarlos.</div>' : ''}
    ${caja([fila('Salario', `${plural(e.salario.dias.length, 'depósito', 'depósitos')} al mes`, e.salario.monto == null ? 'Falta' : $$(e.salario.monto * e.salario.dias.length), 'data-a="salario"'),
      fila('Otros ingresos', '', $$(c.otros), 'data-a="otro"'),
      fila('Aporte del Airbnb', !e.airbnb.activo ? 'Desactivado' : c.ganancia == null ? 'Previsto: registra lo que recibiste' : 'Según lo que recibiste', $$(c.aporteReal)),
      fila('Gastos fijos', '', '−' + $$(a.totalGastos)), fila('Reserva para imprevistos', '', '−' + $$(e.reserva), 'data-a="reserva"'),
      ...(c.atrasado ? [fila('Recibos atrasados', 'Se pagan una sola vez', '−' + $$(c.atrasado))] : []),
      fila('Disponible para deudas', '', $$(a.disponible - c.atrasado)), fila('Pagos mínimos pendientes y cuotas', c.fuera.length ? 'No incluye las tarjetas con datos pendientes' : '', '−' + $$(c.minimos)),
      fila(a.disponible - c.atrasado - c.minimos < 0 ? 'Te falta' : c.elegido.estado === 'no-alcanza' ? 'Guárdalo para los próximos mínimos' : 'Queda para pago extra', c.pagadoMes ? `Ya pagaste ${$$(c.pagadoMes)} este mes` : '', $$(a.disponible - c.atrasado - c.minimos - c.pagadoMes))])}
    <h2>Por quincena</h2><p class="sua">Solo cuenta tu salario y otros ingresos, sin el Airbnb.</p>
    ${q.sinDeposito.length ? `<div class="nota peligro"><b>Vencen antes de tu primer depósito del mes:</b> necesitas ${$$(q.sinDeposito.reduce((s, p) => s + p.monto, 0))} del depósito anterior.</div>${caja(q.sinDeposito.map(l))}<div class="sep"></div>` : ''}
    ${q.depositos.map(d => `${d.falta ? `<div class="nota peligro"><b>Esta quincena no alcanza:</b> faltan ${$$(d.falta)}.</div>` : ''}${caja([fila(`Depósito del ${fecha(d.fecha)}`, d.arrastre ? `Más ${$$(d.arrastre)} que sobró antes` : '', $$(d.monto)), ...d.pagos.map(l), fila(d.falta ? 'Falta' : 'Sobra', '', $$(d.falta || d.sobra))])}<div class="sep"></div>`).join('')}
    ${sinDia ? `<div class="nota"><b>${plural(sinDia, 'gasto no tiene', 'gastos no tienen')} día de pago.</b> Lo que sobra en cada quincena todavía no los descuenta. Tócalos abajo para agregar el día.</div>` : ''}
    <h2>Gastos fijos</h2>${caja(e.gastos.map(g => fila(g.nombre, `${g.esencial ? 'Esencial' : 'Se puede recortar'}${g.dia ? `, día ${g.dia}` : ''}${g.conTarjeta ? ', con tarjeta' : ''}${g.frecuencia !== 'mensual' && g.monto ? `, ${g.frecuencia}` : ''}`, g.monto == null ? 'Falta' : $$(M.mensual(g.monto, g.frecuencia)), `data-a="gasto" data-id="${g.id}"`)))}${boton('Agregar gasto', 'gasto', 'dos')}
    <h2>Recibos atrasados</h2>${caja(e.atrasados.map(x => fila(x.nombre, x.pagado ? 'Pagado' : x.duda ? 'Falta confirmar si ya lo pagaste. Todavía no cuenta' : `Venció o vence el ${fecha(x.vence)}`, $$(x.monto), `data-a="atrasado" data-id="${x.id}"`)), 'No hay recibos atrasados.')}${boton('Agregar recibo atrasado', 'atrasado', 'dos')}${airbnb(c)}`;
};
function airbnb(c) {
  const A = e.airbnb, ms = [...new Set(A.movs.map(m => m.fecha.slice(0, 7)))].sort().reverse();
  const caja$ = A.movs.reduce((s, m) => s + (m.tipo === 'ingreso' ? m.monto : -m.monto), 0);
  return `<h2>Airbnb, cuenta aparte</h2>${caja([fila('Dinero en la cuenta del Airbnb', 'Ingresos menos gastos y traspasos', $$(caja$)), fila('Usar la ganancia para mis deudas', A.activo ? `Hasta ${$$(A.aporte)} al mes` : '', A.activo ? 'Sí' : 'No', 'data-a="airbnb"'), fila('Reserva del Airbnb', 'Meses flojos, reparaciones e impuestos', $$(A.reserva), 'data-a="airbnb"'),
    ...ms.slice(0, 12).map(m => fila(`Ganancia de ${mesTxt(m)}`, '', $$(M.gananciaMes(A.movs, m) ?? -A.movs.filter(x => x.tipo === 'gasto' && x.fecha.startsWith(m)).reduce((s, x) => s + x.monto, 0))))])}
    ${boton('Registrar ingreso o gasto', 'mov')}${boton('Traspasar a mis deudas', 'traspaso', 'dos')}
    ${A.movs.length ? `<h2>Movimientos del Airbnb</h2>${caja([...A.movs].sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 40).map(m => fila(m.concepto || m.tipo, `${fecha(m.fecha)}, ${m.tipo}`, (m.tipo === 'ingreso' ? '' : '−') + $$(m.monto), `data-a="mov" data-id="${m.id}"`)))}` : ''}`;
}
P.ajustes = () => `<h1>Ajustes</h1>${e.porConfirmar.length ? `<h2>Datos por confirmar</h2>${caja(e.porConfirmar.map((t, i) => fila(t, '', 'Resolver', `data-a="confirmar" data-id="${i}"`)))}` : ''}
  <h2>Recordatorios</h2><p>Crea eventos en el Calendario de tu iPhone, con aviso 5 días y 1 día antes de cada fecha límite. No muestran montos.</p>${boton('Agregar fechas al Calendario', 'calendario')}
  <h2>Copia de seguridad</h2><p>Tus datos están cifrados y solo en este iPhone. Si borras la app o los datos de Safari, se pierden. Guarda una copia al menos una vez al mes.</p>${boton('Exportar copia cifrada', 'exportar')}${boton('Importar copia o archivo de datos', 'importar', 'dos')}
  <h2>Seguridad</h2><p>La app se bloquea al pasar 1 minuto fuera de ella. Nadie puede recuperar tu clave si la olvidas.</p>${boton('Bloquear ahora', 'bloquear', 'dos')}${boton('Cambiar clave', 'clave', 'dos')}
  <h2>Datos</h2>${e.ejemplo ? boton('Empezar con mis datos', 'empezar') : ''}${boton('Borrar todo', 'borrarTodo', 'mal')}<p class="sua"><small>La app no se conecta a tus bancos ni hace pagos. No envía tus datos a ningún lugar.</small></p>`;

// ---------- Acciones ----------
const F = { nombre: (v, l = 'Nombre') => ({ k: 'nombre', label: l, tipo: 'texto', valor: v || '', max: 60 }), monto: (v, l = 'Monto', o) => ({ k: 'monto', label: l, tipo: 'dinero', valor: v, ...o }), fecha: (v = hoy(), l = 'Fecha', o) => ({ k: 'fecha', label: l, tipo: 'fecha', valor: v, ...o }) };
const quitar = (l, x) => () => { l.splice(l.indexOf(x), 1); salvar('Eliminado'); };
const poner = (l, x, r) => { if (x) Object.assign(x, r); else l.push({ id: D.id(), ...r }); };
const A = {
  ver: id => { detalle = id; pesta = 'tarjetas'; pintar(); scrollTo(0, 0); }, volver: () => { detalle = null; pintar(); scrollTo(0, 0); },
  metodo: id => { e.metodo = id; salvar(); },
  tarjeta() { formTarjeta(null); }, editar() { formTarjeta(tarjeta(detalle)); },
  cuota(id) {
    const t = tarjeta(detalle), q = t.cuotas.find(x => x.id === id);
    pedir(q ? 'Editar cuotas' : 'Agregar cuotas', [F.nombre(q?.nombre, 'Compra o extrafinanciamiento'), { k: 'saldo', label: 'Saldo pendiente', tipo: 'dinero', valor: q?.saldo }, { k: 'cuota', label: 'Cuota al mes', tipo: 'dinero', valor: q?.cuota },
      { k: 'tasa', label: 'Tasa anual %', tipo: 'tasa', valor: q?.tasa, opcional: true, ayuda: 'Escribe 0 si no cobra interés. Si es mensual, multiplícala por 12. Déjala vacía si no la sabes.' }, { k: 'iva', label: 'La tasa es más IVA', tipo: 'si', valor: q?.iva }, { k: 'avance', label: 'Avance', tipo: 'texto', valor: q?.avance || '', opcional: true, ayuda: 'Por ejemplo, 3 de 12.' }, { k: 'cobro', label: 'Cómo la cobra el banco', tipo: 'opcion', valor: q?.cobro || 'saldo', opciones: [['saldo', 'Se suma cada mes al saldo de la tarjeta'], ['minimo', 'Está completa en el pago mínimo'], ['aparte', 'Se paga aparte del mínimo']] }],
      r => { poner(t.cuotas, q, r); return salvar('Guardado'); }, { borrar: q && quitar(t.cuotas, q) });
  },
  pago() {
    const t = tarjeta(detalle);
    pedir('Registrar pago', [{ k: 'parte', label: 'A qué se aplicó', tipo: 'opcion', valor: 'saldo', opciones: [['saldo', 'Saldo de la tarjeta'], ...t.cuotas.filter(q => q.saldo).map(q => [q.id, q.nombre])] }, F.monto(null), F.fecha()], r => {
      const q = t.cuotas.find(x => x.id === r.parte), donde = q || t;
      if (r.monto > donde.saldo) throw new Error(`El saldo es ${$$(donde.saldo)}. Revisa el monto.`);
      donde.saldo -= r.monto; if (!q || q.cobro === 'minimo') t.pagadoCiclo += r.monto;
      t.historial.push({ id: D.id(), tipo: 'pago', monto: r.monto, fecha: r.fecha, nota: q?.nombre || '' }); return salvar('Pago registrado. Plan actualizado');
    }, { nota: 'Esto solo lo anota aquí. El pago lo haces en tu banco.' });
  },
  compra() {
    const t = tarjeta(detalle);
    pedir('Registrar compra', [F.monto(null), F.fecha(), { k: 'fijo', label: 'Ya está en mis gastos fijos', tipo: 'si', ayuda: 'Así no se cuenta dos veces.' }], async r => {
      const antes = D.calcular(e, hoy()).elegido; if (!r.fijo) t.saldo += r.monto;
      t.historial.push({ id: D.id(), tipo: 'compra', ...r }); const d = D.calcular(e, hoy()).elegido;
      await salvar(antes.estado === 'ok' && d.estado === 'ok' && !r.fijo ? `Esta compra cuesta ${$$(d.intereses - antes.intereses)} más en intereses${d.n > antes.n ? ` y te retrasa ${plural(d.n - antes.n, 'mes', 'meses')}` : ''}.` : 'Compra registrada');
    });
  },
  estado() {
    const t = tarjeta(detalle);
    pedir('Nuevo estado de cuenta', [{ k: 'saldo', label: 'Saldo actual', tipo: 'dinero' }, { k: 'minimo', label: 'Pago mínimo', tipo: 'dinero' }, { k: 'mora', label: 'Monto en mora', tipo: 'dinero', valor: 0 }, { k: 'corte', label: 'Fecha de corte', tipo: 'fecha' }, { k: 'limite', label: 'Fecha límite de pago', tipo: 'fecha' }], r => {
      if (M.estadoDuplicado([...e.vistos, { ult4: t.ult4, corte: t.corte }], { ult4: t.ult4, corte: r.corte })) throw new Error('Ya registraste un estado con esa fecha de corte.');
      if (r.limite < r.corte) throw new Error('La fecha límite debe ser posterior al corte.');
      Object.assign(t, r, { pagadoCiclo: 0, cicloPagado: false }); e.vistos.push({ ult4: t.ult4, corte: r.corte }); return salvar('Estado registrado');
    }, { nota: 'Reemplaza el saldo y el mínimo de esta tarjeta. Actualiza también sus cuotas.' });
  },
  gasto(id) {
    const g = e.gastos.find(x => x.id === id);
    pedir(g ? 'Editar gasto' : 'Agregar gasto', [F.nombre(g?.nombre), F.monto(g?.monto, 'Monto', { opcional: true, ayuda: 'Déjalo vacío si todavía no lo sabes. Escribe 0 si no aplica.' }), { k: 'frecuencia', label: 'Cada cuánto', tipo: 'opcion', valor: g?.frecuencia || 'mensual', opciones: ['semanal', 'quincenal', 'mensual', 'bimestral', 'trimestral', 'semestral', 'anual'].map(x => [x, x[0].toUpperCase() + x.slice(1)]) }, { k: 'dia', label: 'Día de pago', tipo: 'dia', valor: g?.dia ?? '', opcional: true }, { k: 'esencial', label: 'Es esencial', tipo: 'si', valor: g?.esencial }, { k: 'conTarjeta', label: 'Lo pago con tarjeta', tipo: 'si', valor: g?.conTarjeta }],
      r => { poner(e.gastos, g, r); return salvar('Guardado'); }, { borrar: g && quitar(e.gastos, g) });
  },
  atrasado(id) {
    const x = e.atrasados.find(y => y.id === id);
    pedir('Recibo atrasado', [F.nombre(x?.nombre), F.monto(x?.monto), { k: 'vence', label: 'Fecha de vencimiento', tipo: 'fecha', valor: x?.vence }, { k: 'pagado', label: 'Ya lo pagué', tipo: 'si', valor: x?.pagado }], r => { poner(e.atrasados, x, { ...r, duda: false }); return salvar('Guardado'); }, { borrar: x && quitar(e.atrasados, x) });
  },
  extra(id) {
    const x = e.extras.find(y => y.id === id);
    pedir('Ingreso extraordinario', [F.nombre(x?.nombre), F.monto(x?.monto), F.fecha(x?.fecha, 'Fecha esperada'), { k: 'recibido', label: 'Ya lo recibí', tipo: 'si', valor: x?.recibido }, { k: 'usado', label: 'Ya lo usé para pagar deudas', tipo: 'si', valor: x?.usado, ayuda: 'Márcalo después de registrar los pagos.' }], r => { poner(e.extras, x, r); return salvar('Guardado'); }, { borrar: x && quitar(e.extras, x) });
  },
  salario() {
    pedir('Salario', [F.monto(e.salario.monto, 'Monto de cada depósito'), { k: 'd1', label: 'Día del primer depósito', tipo: 'dia', valor: e.salario.dias[0] }, { k: 'd2', label: 'Día del segundo depósito', tipo: 'dia', valor: e.salario.dias[1] ?? '', opcional: true, ayuda: 'Escribe 31 para el último día del mes.' }],
      r => { e.salario = { monto: r.monto, dias: [r.d1, r.d2].filter(Boolean).sort((a, b) => a - b) }; return salvar('Guardado'); });
  },
  otro() { pedir('Agregar otro ingreso', [F.nombre('', 'Concepto'), F.monto(null), F.fecha()], r => { e.otros.push({ id: D.id(), ...r }); return salvar('Guardado'); }, { nota: 'Un bono u otro dinero que ya recibiste.' }); },
  reserva() { pedir('Reserva para imprevistos', [F.monto(e.reserva, 'Monto al mes')], r => { e.reserva = r.monto; return salvar('Guardado'); }); },
  airbnb() {
    const a = e.airbnb;
    pedir('Airbnb', [{ k: 'activo', label: 'Usar la ganancia del Airbnb para mis deudas', tipo: 'si', valor: a.activo }, { k: 'aporte', label: 'Aporte máximo al mes', tipo: 'dinero', valor: a.aporte, ayuda: 'Si ganas menos, el plan usa lo que recibiste.' }, { k: 'reserva', label: 'Reserva', tipo: 'dinero', valor: a.reserva }], r => { Object.assign(a, r); return salvar('Guardado'); });
  },
  mov(id) {
    const l = e.airbnb.movs, x = l.find(m => m.id === id), tr = x?.tipo === 'traspaso';
    pedir('Movimiento del Airbnb', [{ k: 'tipo', label: 'Tipo', tipo: 'opcion', valor: x?.tipo || 'ingreso', opciones: tr ? [['traspaso', 'Traspaso']] : [['ingreso', 'Ingreso o reserva'], ['gasto', 'Gasto']] }, { k: 'concepto', label: 'Concepto', tipo: 'texto', valor: x?.concepto || '', opcional: true }, F.monto(x?.monto), F.fecha(x?.fecha)], r => { poner(l, x, r); return salvar('Guardado'); }, { nota: 'Anota solo dinero que ya recibiste o pagaste.', borrar: x && quitar(l, x) });
  },
  traspaso() {
    const a = e.airbnb, hay = Math.max(0, a.movs.reduce((s, m) => s + (m.tipo === 'ingreso' ? m.monto : -m.monto), 0) - a.reserva);
    pedir('Traspasar a mis deudas', [F.monto(hay ? Math.min(hay, a.aporte || hay) : null), F.fecha()], r => {
      if (r.monto > hay) throw new Error(`Puedes traspasar hasta ${$$(hay)}, después de apartar la reserva.`);
      a.movs.push({ id: D.id(), tipo: 'traspaso', concepto: 'Traspaso a mis deudas', ...r }); return salvar('Traspaso registrado');
    }, { nota: `Disponible: ${$$(hay)}, después de apartar la reserva.` });
  },
  async calendario() {
    const z = f => f.replaceAll('-', ''), sig = f => { const d = new Date(f + 'T00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
    const limpio = s => s.replace(/[\\;,]/g, m => '\\' + m).replace(/\s+/g, ' '), ev = [];
    const alarma = n => ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Recordatorio', `TRIGGER:-P${n}DT0H`.replace('DT0H', 'D'), 'END:VALARM'];
    const evento = (uid, dia, tit, al) => ev.push('BEGIN:VEVENT', `UID:${uid}@sin-deudas`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART;VALUE=DATE:${z(dia)}`, `DTEND;VALUE=DATE:${z(sig(dia))}`, `SUMMARY:${limpio(tit)}`, ...al.flatMap(alarma), 'END:VEVENT');
    for (const t of e.tarjetas) if (t.saldo > 0 && t.limite >= hoy()) evento(t.id + z(t.limite), t.limite, `Fecha límite: ${t.nombre}`, [5, 1]);
    for (const x of e.extras) if (!x.recibido && x.fecha > hoy()) evento(x.id, x.fecha, `Confirmar: ${x.nombre}. Pide que no se renueve`, [21, 7]);
    if (!ev.length) return aviso('No hay fechas futuras para agregar.');
    await entregar('fechas-de-pago.ics', ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Sin Deudas//ES', ...ev, 'END:VCALENDAR', ''].join('\r\n'), 'text/calendar');
  },
  exportar() {
    pedir('Exportar copia cifrada', [{ k: 'c1', label: 'Clave para la copia', tipo: 'clave', auto: 'new-password' }, { k: 'c2', label: 'Repite la clave', tipo: 'clave', auto: 'new-password' }], async r => {
      revisarClave(r); const c = await B.cifrar(r.c1, e); await entregar(`copia-sin-deudas-${hoy()}.json`, JSON.stringify(c), 'application/json');
    }, { boton: 'Crear copia', nota: 'Guárdala en Archivos. Necesitarás esta clave para abrirla.' });
  },
  importar() {
    const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.id = 'archivo'; i.className = 'invisible'; i.setAttribute('aria-label', 'Archivo de datos'); $('#archivo')?.remove(); document.body.append(i);
    i.onchange = async () => {
      const f = i.files[0]; i.remove(); if (!f) return; if (f.size > 5e6) return aviso('Ese archivo es demasiado grande.');
      let j; try { j = JSON.parse(await f.text()); } catch { return aviso('Ese archivo no es una copia de esta app.'); }
      const usar = d => { if (!D.valido(d)) throw new Error('El archivo no tiene el formato esperado.'); e = d; detalle = null; pesta = 'inicio'; return salvar('Datos cargados'); };
      if (j.formato) pedir('Abrir copia', [{ k: 'c', label: 'Clave de la copia', tipo: 'clave' }], async r => { let d; try { d = (await B.descifrar(r.c, j)).datos; } catch { throw new Error('No se pudo abrir. Revisa la clave.'); } return usar(d); }, { boton: 'Reemplazar mis datos', nota: 'Los datos actuales se reemplazarán por los de la copia.' });
      else pedir('Cargar archivo de datos', [], () => usar(j), { boton: 'Reemplazar mis datos', nota: 'Los datos actuales se reemplazarán por los del archivo.' });
    };
    i.click();
  },
  clave() { pedir('Cambiar clave', [{ k: 'c1', label: 'Clave nueva', tipo: 'clave', auto: 'new-password' }, { k: 'c2', label: 'Repite la clave', tipo: 'clave', auto: 'new-password' }], async r => { revisarClave(r); await B.crear(r.c1, e); aviso('Clave cambiada'); }); },
  confirmar(i) { pedir('Dato por confirmar', [], () => { e.porConfirmar.splice(+i, 1); return salvar('Confirmado'); }, { boton: 'Ya lo confirmé', nota: `${e.porConfirmar[i]}. Corrige primero el dato en su pantalla si hace falta.` }); },
  bloquear() { cerrarApp(); },
  empezar() { pedir('Empezar con mis datos', [], () => { e = D.vacio(); detalle = null; pesta = 'inicio'; return salvar('Listo para tus datos'); }, { boton: 'Quitar los datos ficticios', nota: 'Se borrarán los datos inventados. Tu clave sigue igual.' }); },
  borrarTodo() { pedir('Borrar todo', [{ k: 't', label: 'Escribe BORRAR para confirmar', tipo: 'texto' }], r => { if (r.t !== 'BORRAR') throw new Error('Escribe BORRAR en mayúsculas.'); B.borrar(); e = null; puerta(); }, { boton: 'Borrar para siempre', nota: 'No se puede deshacer. Exporta una copia antes si la necesitas.' }); }
};
function formTarjeta(t) {
  pedir(t ? 'Editar tarjeta' : 'Agregar tarjeta', [F.nombre(t?.nombre, 'Nombre de la tarjeta'), { k: 'ult4', label: 'Últimos 4 dígitos', tipo: 'texto', valor: t?.ult4 || '', max: 4, ayuda: 'Nunca escribas el número completo.' }, { k: 'saldo', label: 'Saldo actual, sin cuotas futuras', tipo: 'dinero', valor: t?.saldo },
    { k: 'tasa', label: 'Tasa de interés anual %', tipo: 'tasa', valor: t?.tasa, opcional: true, ayuda: 'Cópiala del estado de cuenta. Déjala vacía si no aparece.' }, { k: 'iva', label: 'La tasa es más IVA', tipo: 'si', valor: t?.iva }, { k: 'minimo', label: 'Pago mínimo', tipo: 'dinero', valor: t?.minimo, opcional: true }, { k: 'mora', label: 'Parte del mínimo que está en mora', tipo: 'dinero', valor: t?.mora ?? 0 },
    { k: 'corte', label: 'Fecha de corte', tipo: 'fecha', valor: t?.corte, opcional: true }, { k: 'limite', label: 'Fecha límite de pago', tipo: 'fecha', valor: t?.limite, opcional: true }, { k: 'contado', label: 'Pagar de contado si alcanza', tipo: 'si', valor: t?.contado, ayuda: 'Úsalo si al pagar todo antes de la fecha límite no te cobran intereses.' }], r => {
    if (!/^\d{4}$/.test(r.ult4)) throw new Error('Últimos 4 dígitos: escribe solo 4 números.');
    if (r.minimo != null && r.mora > r.minimo) throw new Error('La mora no puede ser mayor que el pago mínimo.');
    if (t) Object.assign(t, r); else e.tarjetas.push({ id: D.id(), ...r, pagadoCiclo: 0, cuotas: [], historial: [] });
    return salvar('Tarjeta guardada');
  }, { borrar: t && (() => { detalle = null; quitar(e.tarjetas, t)(); }) });
}
async function entregar(nombre, texto, tipo) {
  const f = new File([texto], nombre, { type: tipo });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (x) { if (x.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
function revisarClave({ c1, c2 }) {
  if (c1.length < 10) throw new Error('Usa al menos 10 caracteres.');
  if (c1 !== c2) throw new Error('Las claves no coinciden.');
}

// ---------- Entrada y bloqueo ----------
function puerta() {
  barra.hidden = true; const nueva = !B.existe();
  vista.innerHTML = `<div class="puerta"><img class="logo" src="icono-180.png" alt="" width="72" height="72"><div class="sep"></div><h1>${nueva ? 'Crea tu clave' : 'Sin Deudas'}</h1>
    ${nueva ? '<p>Cifra tus datos en este iPhone. Guárdala en la app Contraseñas: si la olvidas, nadie puede recuperarla.</p>' : ''}
    <form novalidate>${campo({ k: 'c1', label: nueva ? 'Clave, al menos 10 caracteres' : 'Tu clave', tipo: 'clave', auto: nueva ? 'new-password' : 'current-password' })}${nueva ? campo({ k: 'c2', label: 'Repite la clave', tipo: 'clave', auto: 'new-password' }) : ''}<p class="error" role="alert"></p><button class="b">${nueva ? 'Crear y probar con datos ficticios' : 'Abrir'}</button></form></div>`;
  const f = vista.querySelector('form');
  f.onsubmit = async ev => {
    ev.preventDefault(); const er = f.querySelector('.error'), b = f.querySelector('button'); er.textContent = ''; b.disabled = true;
    try {
      const r = { c1: f.c1.value, c2: f.c2?.value };
      if (nueva) { revisarClave(r); const d = D.ejemplo(hoy()); await B.crear(r.c1, d); e = d; }
      else { try { e = await B.abrir(r.c1); } catch { throw new Error('Clave incorrecta. Inténtalo de nuevo.'); } }
      pesta = 'inicio'; detalle = null; pintar();
    } catch (x) { er.textContent = x.message; b.disabled = false; }
  };
}
function cerrarApp() { B.bloquear(); e = null; extraPlan = 0; if (hoja.open) hoja.close(); hoja.innerHTML = ''; puerta(); }
let salida = 0;
const tapar = () => { document.body.classList.add('oculto'); if (!salida) salida = Date.now(); };
const destapar = () => { if (e && salida && Date.now() - salida > 60000) cerrarApp(); salida = 0; document.body.classList.remove('oculto'); };
document.addEventListener('visibilitychange', () => document.hidden ? tapar() : destapar());
addEventListener('pagehide', tapar); addEventListener('pageshow', () => { if (!document.hidden) destapar(); });

// ---------- Dibujo ----------
const ICO = { inicio: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', tarjetas: 'M3 6h18v12H3zM3 10h18', plan: 'M4 5v15h16M7 9l4 4 3-2 5 6', presupuesto: 'M12 3v18M17 7c-1-2-9-3-9 1s9 3 9 7-9 3-10 0', ajustes: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4' };
function pintar() {
  if (!e) return puerta();
  vista.innerHTML = P[pesta](D.calcular(e, hoy())); barra.hidden = false;
  barra.innerHTML = Object.entries(ICO).map(([k, d]) => `<button data-p="${k}" ${k === pesta ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>${k[0].toUpperCase() + k.slice(1)}</button>`).join('');
}
barra.onclick = ev => { const b = ev.target.closest('[data-p]'); if (b) { pesta = b.dataset.p; detalle = null; pintar(); scrollTo(0, 0); } };
vista.onclick = ev => { const b = ev.target.closest('[data-a]'); if (b) A[b.dataset.a](b.dataset.id); };
vista.oninput = ev => { if (ev.target.id === 'extra') { extraPlan = +ev.target.value; $('#extraTxt').innerHTML = textoExtra(); } };
vista.onchange = ev => { if (ev.target.id === 'extra') { const y = scrollY; pintar(); scrollTo(0, y); $('#extra').focus({ preventScroll: true }); } };
const leerGrafica = ev => {
  const g = ev.target.closest?.('.graf'); if (!g || (ev.type === 'pointermove' && ev.pointerType === 'touch' && !ev.pressure)) return;
  const r = g.getBoundingClientRect(), d = g.dataset, x = (ev.clientX - r.left) / r.width * d.w, n = +d.n, L = +d.l, W = d.w - d.l - d.r;
  const i = Math.min(n, Math.max(1, Math.round((x - L) / W * n))), pl = D.calcular(e, hoy(), extraPlan).planes, m = $('#mira');
  m.setAttribute('x1', L + W * i / n); m.setAttribute('x2', L + W * i / n);
  $('#lectura').innerHTML = `<small>Mes ${i}: ${[['avalancha', 'avalancha'], ['nieve', 'bola de nieve'], ['minimos', 'solo mínimos']].filter(([k]) => pl[k].estado === 'ok').map(([k, t]) => `${t} ${$$(pl[k].meses[i - 1]?.saldo ?? 0)}`).join(' · ')}</small>`;
};
vista.addEventListener('pointerdown', leerGrafica); vista.addEventListener('pointermove', leerGrafica);
puerta();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
