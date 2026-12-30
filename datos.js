import * as M from './motor.js';
export const id = () => crypto.randomUUID().slice(0, 8);
export const GASTOS = [['Combustible', 0], ['Colegio', 1], ['Energía eléctrica', 1], ['Agua, seguridad y residencial', 1], ['Internet', 1], ['Comida', 1], ['Seguro', 1], ['Vivienda', 1], ['Teléfono', 1], ['Mantenimiento de vehículo', 0], ['Suscripciones y otros', 0]];
const gasto = (nombre, esencial, monto = null, dia = null) => ({ id: id(), nombre, esencial: !!esencial, monto, frecuencia: 'mensual', dia, conTarjeta: false });

export const vacio = () => ({
  v: 1, ejemplo: false, metodo: 'avalancha', inicio: '2027-01',
  porConfirmar: [], tarjetas: [], vistos: [], salario: { monto: null, dias: [15, 31] }, otros: [], reserva: 0,
  gastos: GASTOS.map(([n, e]) => gasto(n, e)), atrasados: [], extras: [],
  airbnb: { activo: false, aporte: 0, reserva: 0, movs: [] }
});
// Datos inventados para conocer la app.
export function ejemplo(hoy) {
  const mes = hoy.slice(0, 7), f = (n, d) => `${M.sumarMeses(mes, n)}-${String(d).padStart(2, '0')}`;
  const t = (nombre, ult4, saldo, tasa, minimo, corte, limite, o = {}) => ({ id: id(), nombre, ult4, saldo, tasa: tasa * 10000, iva: false, minimo, mora: 0, pagadoCiclo: 0, corte: f(0, corte), limite: f(1, limite), contado: false, cuotas: [], historial: [], ...o });
  const e = vacio();
  return Object.assign(e, {
    ejemplo: true, salario: { monto: 60000, dias: [15, 31] }, reserva: 2000,
    tarjetas: [
      t('Tarjeta Azul', '1111', 124000, 45, 6800, 10, 6),
      t('Tarjeta Roja', '2222', 86000, 38, 5200, 12, 8, { mora: 1500 }),
      t('Tarjeta Verde', '3333', 152000, 32, 11900, 15, 12, { cuotas: [
        { id: id(), nombre: 'extrafinanciamiento', saldo: 90000, cuota: 4500, tasa: 280000, avance: '4 de 24', cobro: 'minimo' },
        { id: id(), nombre: 'teléfono a cuotas', saldo: 24000, cuota: 4000, tasa: 0, avance: '6 de 12', cobro: 'saldo' }] })
    ],
    gastos: [gasto('Comida', 1, 25000, 1), gasto('Colegio', 1, 15000, 5), gasto('Servicios', 1, 12000, 20), gasto('Combustible', 0, 10000, 1), gasto('Suscripciones', 0, 2000, 3)],
    atrasados: [{ id: id(), nombre: 'Recibo de luz', monto: 4000, vence: f(0, 20), pagado: false }],
    extras: [{ id: id(), nombre: 'Depósito a plazo', monto: 80000, fecha: f(3, 1), recibido: false, usado: false }],
    airbnb: { activo: true, aporte: 30000, reserva: 3000, movs: [] }
  });
}
// Comprueba un archivo antes de usarlo.
export function valido(e) {
  const n = x => Number.isSafeInteger(x) && x >= 0, nn = x => x === null || n(x), l = Array.isArray;
  const s = x => typeof x === 'string', f = x => x === null || /^\d{4}-\d\d-\d\d$/.test(x);
  return !!e && e.v === 1 && l(e.tarjetas) && l(e.gastos) && l(e.atrasados) && l(e.extras) && l(e.vistos) && l(e.porConfirmar) && l(e.otros) && l(e.airbnb?.movs) &&
    nn(e.salario?.monto) && l(e.salario.dias) && n(e.reserva) && n(e.airbnb.aporte) && n(e.airbnb.reserva) &&
    ['avalancha', 'nieve'].includes(e.metodo) && /^\d{4}-\d\d$/.test(e.inicio) &&
    e.tarjetas.every(t => s(t.id) && s(t.nombre) && /^\d{4}$/.test(t.ult4) && n(t.saldo) && nn(t.tasa) && nn(t.minimo) && n(t.mora) && n(t.pagadoCiclo) && f(t.corte) && f(t.limite) && l(t.historial) && l(t.cuotas) && t.cuotas.every(c => s(c.id) && n(c.saldo) && n(c.cuota) && nn(c.tasa))) &&
    e.gastos.every(g => s(g.nombre) && nn(g.monto)) && e.atrasados.every(a => n(a.monto) && f(a.vence)) &&
    e.extras.every(x => n(x.monto) && f(x.fecha)) && e.airbnb.movs.every(m => n(m.monto) && s(m.fecha)) && e.otros.every(o => n(o.monto) && s(o.fecha));
}

const finDeMes = mes => { const [a, m] = mes.split('-').map(Number); return new Date(Date.UTC(a, m, 0)).getUTCDate(); };
export const depositosDe = (e, mes) => e.salario.dias.map(d => ({ fecha: `${mes}-${String(Math.min(d, finDeMes(mes))).padStart(2, '0')}`, monto: e.salario.monto || 0 }));

// Reúne todo lo que las pantallas necesitan.
export function calcular(e, hoy, extraMensual = 0) {
  const mes = hoy.slice(0, 7) > e.inicio ? hoy.slice(0, 7) : e.inicio;
  const todas = M.partes(e.tarjetas), sinDatos = M.faltantes(todas), faltan = sinDatos.map(f => `${f.nombre}: ${f.dato}`);
  // El plan usa solo las deudas completas y las pantallas dicen cuáles quedan fuera.
  const deudas = todas.filter(d => !sinDatos.some(f => f.id === d.id)), fuera = todas.filter(d => !deudas.includes(d));
  for (const t of e.tarjetas) if (t.saldo > 0 && !t.limite) faltan.push(`${t.nombre}: fecha límite`);
  if (e.salario.monto == null) faltan.push('Tu salario');
  const ganancia = M.gananciaMes(e.airbnb.movs, mes);
  const base = { salario: (e.salario.monto || 0) * e.salario.dias.length, gastos: e.gastos, reserva: e.reserva };
  const suma = (l, f = () => true) => l.filter(f).reduce((s, x) => s + x.monto, 0);
  const otros = suma(e.otros, x => x.fecha.startsWith(mes));
  const planeado = M.presupuestoMes({ ...base, airbnb: M.aporteAirbnb(e.airbnb) });
  const aporteReal = M.aporteAirbnb({ ...e.airbnb, ganancia });
  const actual = M.presupuestoMes({ ...base, otros, airbnb: aporteReal });
  faltan.push(...planeado.pendientes.map(n => `${n}: monto`));
  const atrasado = suma(e.atrasados, x => !x.pagado && !x.duda), extra = M.extraConfirmado(e.extras);
  const pagadoMes = e.tarjetas.flatMap(t => t.historial).filter(h => h.tipo === 'pago' && h.fecha?.startsWith(mes)).reduce((s, h) => s + h.monto, 0);
  const presupuesto = planeado.disponible + extraMensual;
  const ajuste = actual.disponible - planeado.disponible - atrasado + extra - pagadoMes;
  const opciones = { presupuesto, ajustes: { 0: ajuste }, inicio: mes };
  const plan = m => M.simular(deudas, { ...opciones, metodo: m });
  const planes = { avalancha: plan('avalancha'), nieve: plan('nieve'), minimos: M.simular(deudas, { metodo: 'minimos', inicio: mes }) };
  const elegido = planes[e.metodo];
  const minimos = M.minimosDe(deudas.map(d => ({ ...d, minimo: Math.max(0, (d.minimo || 0) - (d.yaPagado || 0)) })));
  const orden = M.ordenar(deudas.filter(d => d.saldo > 0), e.metodo);
  const mensualFalta = Math.max(0, M.minimosDe(deudas.map(d => ({ ...d, mora: 0 }))) - presupuesto);
  faltan.push(...e.porConfirmar, ...e.atrasados.filter(x => x.duda).map(x => `${x.nombre}: ¿ya lo pagaste?`));
  return { mes, deudas, fuera, mensualFalta, faltan, planeado, actual, ganancia, aporteReal, atrasado, extra, pagadoMes, presupuesto, ajuste, opciones, planes, elegido, minimos, orden,
    esteMes: presupuesto + ajuste, total: todas.reduce((s, d) => s + d.saldo, 0),
    vencidas: e.tarjetas.filter(t => M.vencida(t, hoy)), otros };
}
