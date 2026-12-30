// Lógica financiera. No conoce pantallas ni almacenamiento.
// Dinero: enteros en centavos. Tasas: enteros en diezmilésimas de punto (30.00 % = 300000).
export const TOPE_MESES = 1200;

export function dividir(n, d) { // mitad hacia arriba, n >= 0
  return Math.floor((2 * n + d) / (2 * d));
}
export function leerDinero(txt) { // "1,234.56" -> 123456; null si no es válido
  const t = String(txt ?? '').replace(/[$\s,]/g, '');
  const m = /^(\d{1,9})(?:\.(\d{0,2}))?$/.exec(t);
  return m ? Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0')) : null;
}
export function leerTasa(txt) {
  const t = String(txt ?? '').replace(/[%\s]/g, '');
  const m = /^(\d{1,3})(?:\.(\d{0,4}))?$/.exec(t);
  return m ? Number(m[1]) * 10000 + Number((m[2] || '').padEnd(4, '0')) : null;
}
export const tasaReal = (tasa, masIva) => tasa == null ? null : masIva ? dividir(tasa * 113, 100) : tasa;
export const interesMensual = (saldo, tasa) => dividir(saldo * tasa, 12 * 100 * 10000);

export function sumarMeses(mes, n) { // "2027-01" + n
  const [a, m] = mes.split('-').map(Number), t = a * 12 + m - 1 + n;
  return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`;
}
export function mesesEntre(a, b) {
  const f = x => { const [y, m] = x.split('-').map(Number); return y * 12 + m; };
  return f(b) - f(a);
}

// ---------- Deudas ----------
// Una tarjeta se separa en partes: el saldo normal y cada compra a cuotas o extrafinanciamiento.
export function partes(tarjetas) {
  const out = [];
  for (const t of tarjetas) {
    const incluidas = (t.cuotas || []).filter(c => c.cobro === 'minimo' && c.saldo > 0).reduce((s, c) => s + c.cuota, 0);
    const pagado = t.pagadoCiclo || 0;
    const mora = Math.max(0, (t.mora || 0) - pagado);
    if (t.saldo > 0 || (t.cuotas || []).some(c => c.cobro === 'saldo' && c.saldo > 0)) out.push({
      id: t.id, tarjeta: t.id, nombre: t.nombre, saldo: t.saldo,
      tasa: tasaReal(t.tasa, t.iva),
      minimo: t.minimo == null ? null : Math.max(0, t.minimo - (t.mora || 0) - incluidas),
      mora, contado: !!t.contado, yaPagado: Math.max(0, pagado - (t.mora || 0))
    });
    for (const c of t.cuotas || []) if (c.saldo > 0) out.push({
      id: c.id, tarjeta: t.id, nombre: `${t.nombre}: ${c.nombre}`, saldo: c.saldo,
      tasa: tasaReal(c.tasa, c.iva), mora: 0, cuotas: true,
      // 'saldo': cada mes la cuota pasa al saldo de la tarjeta, así que no exige un pago aparte.
      ...(c.cobro === 'saldo' ? { minimo: 0, traslado: c.cuota } : { minimo: c.cuota, yaPagado: t.cicloPagado ? c.cuota : 0 })
    });
  }
  return out;
}
export function faltantes(deudas) {
  const f = [];
  for (const d of deudas) {
    if (d.tasa == null) f.push({ id: d.id, nombre: d.nombre, dato: 'tasa' });
    if (d.minimo == null) f.push({ id: d.id, nombre: d.nombre, dato: 'pago mínimo' });
  }
  return f;
}
export function ordenar(deudas, metodo = 'avalancha') {
  const cero = d => d.tasa === 0 ? 1 : 0;
  return [...deudas].sort((a, b) =>
    ((b.mora > 0) - (a.mora > 0)) || (cero(a) - cero(b)) ||
    (metodo === 'nieve' ? a.saldo - b.saldo || b.tasa - a.tasa : b.tasa - a.tasa || a.saldo - b.saldo));
}
export const minimosDe = deudas => deudas.reduce((s, d) => s + Math.min(d.saldo, (d.minimo || 0) + (d.mora || 0)), 0);

// metodo: avalancha | nieve | minimos. ajustes: { indiceDeMes: centavos } (+ ingreso extra, − gasto único)
// Lo que toca pagar este mes en una deuda; el primer mes descuenta lo ya pagado y suma la mora.
// Si las cuotas hacen crecer el saldo, el mínimo crece en la misma proporción.
const exigible = (d, i) => {
  const min = d.recibe && d.base > 0 && d.saldo > d.base ? dividir(d.minimo * d.saldo, d.base) : d.minimo;
  return i === 0 ? Math.max(0, d.minimo - (d.yaPagado || 0)) + (d.mora || 0) : min;
};

export function simular(deudas, { presupuesto = 0, metodo = 'avalancha', ajustes = {}, inicio = '2027-01' } = {}) {
  const faltan = faltantes(deudas);
  if (faltan.length) return { estado: 'faltan-datos', faltan };
  const ds = deudas.map(d => ({ mora: 0, ...d, base: d.saldo, recibe: deudas.some(x => x.traslado && x.tarjeta === d.id), pagos: 0, interes: 0, fin: null }));
  const orden = ordenar(ds.map(d => ({ ...d, mora: 0 })), metodo).map(d => ds.find(x => x.id === d.id));
  const meses = [], cancelacion = [];
  let intereses = 0;
  const total = () => ds.reduce((s, d) => s + d.saldo, 0);
  if (total() === 0) return { estado: 'ok', meses, n: 0, intereses: 0, orden: [], fin: null, cancelacion };

  for (let i = 0; i < TOPE_MESES; i++) {
    const mes = { mes: sumarMeses(inicio, i), pagos: {}, interes: 0 };
    let bolsa = presupuesto + (ajustes[i] || 0);
    const pagar = (d, monto) => {
      const p = Math.min(monto, d.saldo);
      if (p <= 0) return 0;
      d.saldo -= p; mes.pagos[d.id] = (mes.pagos[d.id] || 0) + p; return p;
    };
    // Pago de contado: evita el interés de este mes, solo si alcanza después de los demás mínimos.
    if (i === 0 && metodo !== 'minimos') for (const d of ds.filter(d => d.contado && d.saldo > 0)) {
      const otros = ds.filter(x => x !== d && x.saldo > 0)
        .reduce((s, x) => s + Math.min(x.saldo + interesMensual(x.saldo, x.tasa), exigible(x, 0)), 0);
      if (bolsa - otros >= d.saldo) bolsa -= pagar(d, d.saldo);
    }
    for (const d of ds) if (d.saldo > 0) {
      const n = d.gracia ? 0 : interesMensual(d.saldo, d.tasa); d.gracia = false;
      d.saldo += n; d.interes += n; mes.interes += n;
    }
    const obligatorio = ds.reduce((s, d) => s + Math.min(d.saldo, exigible(d, i)), 0);
    if (metodo !== 'minimos' && obligatorio > bolsa)
      return { estado: 'no-alcanza', falta: obligatorio - bolsa, obligatorio, disponible: bolsa, mes: mes.mes };
    for (const d of ds) bolsa -= pagar(d, exigible(d, i));
    if (metodo !== 'minimos') for (const d of orden) if (bolsa > 0) bolsa -= pagar(d, bolsa);
    for (const d of ds) if (d.traslado && d.saldo > 0) {
      const t = ds.find(x => x.id === d.tarjeta), p = Math.min(d.traslado, d.saldo);
      if (t.saldo === 0) t.gracia = true; // de contado: el cargo nuevo no genera interés todavía
      d.saldo -= p; t.saldo += p; t.fin = null;
    }
    intereses += mes.interes;
    for (const d of ds) if (d.saldo === 0 && d.fin === null) { d.fin = mes.mes; if (!cancelacion.includes(d.id)) cancelacion.push(d.id); }
    mes.saldo = total(); mes.saldos = Object.fromEntries(ds.map(d => [d.id, d.saldo]));
    meses.push(mes);
    if (mes.saldo === 0) return {
      estado: 'ok', meses, n: meses.length, intereses, fin: mes.mes, cancelacion,
      orden: orden.map(d => d.id), detalle: ds.map(({ id, interes, fin }) => ({ id, interes, fin }))
    };
    if (mes.saldo > 1e12) break; // creció sin control
  }
  return {
    estado: 'nunca', intereses: null, orden: orden.map(d => d.id),
    culpables: deudas.filter(d => !d.traslado && d.minimo <= interesMensual(d.saldo, d.tasa) && d.tasa > 0).map(d => d.id)
  };
}
export const minimoNoCubre = d => !d.traslado && d.saldo > 0 && d.tasa > 0 && d.minimo != null && d.minimo <= interesMensual(d.saldo, d.tasa);

// Compara dos usos de un ingreso extraordinario: por tasas, o cancelar por adelantado una deuda concreta.
export function compararDestino(deudas, monto, idAnticipada, opciones) {
  const aplicar = lista => {
    let resto = monto; const ds = deudas.map(d => ({ ...d }));
    for (const id of lista) {
      const d = ds.find(x => x.id === id); if (!d) continue;
      const p = Math.min(resto, d.saldo); d.saldo -= p; resto -= p;
    }
    const vivas = ds.filter(d => d.saldo > 0 || ds.some(x => x.traslado && x.saldo > 0 && x.tarjeta === d.id));
    const liberado = ds.filter(d => d.saldo === 0).reduce((s, d) => s + (d.minimo || 0), 0);
    return { liberado, resultado: simular(vivas, opciones), sobrante: resto };
  };
  const orden = ordenar(deudas).map(d => d.id);
  const porTasa = aplicar(orden);
  const anticipada = aplicar([idAnticipada, ...orden.filter(x => x !== idAnticipada)]);
  const recomendar = porTasa.resultado.estado === 'no-alcanza' && anticipada.resultado.estado !== 'no-alcanza' ? 'anticipada' : 'porTasa';
  return { porTasa, anticipada, recomendar };
}

// ---------- Presupuesto ----------
const FREC = { semanal: [52, 12], quincenal: [2, 1], mensual: [1, 1], bimestral: [1, 2], trimestral: [1, 3], semestral: [1, 6], anual: [1, 12] };
export const mensual = (monto, frecuencia = 'mensual') => {
  const [n, d] = FREC[frecuencia]; return dividir(monto * n, d);
};
export function aporteAirbnb({ activo, aporte = 0, ganancia = null }) {
  if (!activo) return 0;
  return ganancia == null ? aporte : Math.min(aporte, Math.max(0, ganancia));
}
export function gananciaMes(movs, mes) {
  const m = movs.filter(x => x.fecha.startsWith(mes) && x.tipo !== 'traspaso');
  if (!m.some(x => x.tipo === 'ingreso')) return null;
  return m.reduce((s, x) => s + (x.tipo === 'ingreso' ? x.monto : -x.monto), 0);
}
export function presupuestoMes({ salario, otros = 0, airbnb = 0, gastos, reserva = 0 }) {
  const pendientes = gastos.filter(g => g.monto == null).map(g => g.nombre);
  const totalGastos = gastos.reduce((s, g) => s + (g.monto == null ? 0 : mensual(g.monto, g.frecuencia)), 0);
  const ingresos = salario + otros + airbnb;
  return { ingresos, totalGastos, pendientes, reserva, disponible: ingresos - totalGastos - reserva };
}
// Cada pago sale del último depósito anterior a su fecha (el banco puede depositar al final del día). Lo que sobra pasa al siguiente.
export function porQuincena(depositos, pagos) {
  const ds = [...depositos].sort((a, b) => a.fecha.localeCompare(b.fecha)).map(d => ({ ...d, pagos: [] }));
  const sinDeposito = [];
  for (const p of [...pagos].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    const d = ds.filter(x => x.fecha < p.fecha).pop();
    d ? d.pagos.push(p) : sinDeposito.push(p);
  }
  let arrastre = 0;
  for (const d of ds) {
    d.usado = d.pagos.reduce((s, p) => s + p.monto, 0);
    d.arrastre = arrastre;
    d.sobra = d.monto + arrastre - d.usado;
    d.falta = Math.max(0, -d.sobra);
    arrastre = Math.max(0, d.sobra);
  }
  return { depositos: ds, sinDeposito };
}
// Solo cuenta el dinero confirmado como recibido y aún no usado.
export const extraConfirmado = lista => lista.filter(x => x.recibido && !x.usado).reduce((s, x) => s + x.monto, 0);
export const vencida = (t, hoy) => !!t.mora && (t.pagadoCiclo || 0) < t.mora ||
  !!t.limite && t.limite < hoy && t.saldo > 0 && t.minimo != null && (t.pagadoCiclo || 0) < t.minimo;
export const estadoDuplicado = (vistos, { ult4, corte }) => vistos.some(v => v.ult4 === ult4 && v.corte === corte);
