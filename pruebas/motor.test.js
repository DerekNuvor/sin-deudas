import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../docs/motor.js';
const d = (id, saldo, tasa, minimo, o = {}) => ({ id, nombre: id, saldo: saldo * 100, tasa: tasa * 10000, minimo: minimo * 100, ...o });
const ABC = () => [d('A', 3000, 48, 120), d('B', 1000, 24, 40), d('C', 2000, 36, 80)];
const eq = assert.equal, same = assert.deepEqual;

test('avalancha', () => { const r = M.simular(ABC(), { presupuesto: 50000 });
  same(r.orden, ['A', 'C', 'B']); eq(r.n, 16); eq(r.intereses, 162691); eq(r.fin, '2028-04'); });
test('bola de nieve', () => { const r = M.simular(ABC(), { presupuesto: 50000, metodo: 'nieve' });
  same(r.orden, ['B', 'C', 'A']); eq(r.n, 17); eq(r.intereses, 203313); });
test('sin interés', () => { const r = M.simular([d('A', 1200, 0, 100)], { presupuesto: 10000 }); eq(r.n, 12); eq(r.intereses, 0); });
test('deuda que no baja', () => { const x = d('A', 1000, 60, 50);
  eq(M.simular([x], { presupuesto: 5000 }).estado, 'nunca'); assert(M.minimoNoCubre(x)); eq(M.simular([x], { metodo: 'minimos' }).estado, 'nunca'); });
test('cada mes los pagos suman el presupuesto y cuadran con el saldo', () => {
  const r = M.simular(ABC(), { presupuesto: 50000 }); let s = 600000;
  r.meses.forEach((m, i) => { const p = Object.values(m.pagos).reduce((a, b) => a + b, 0);
    if (i < r.n - 1) eq(p, 50000); s += m.interes - p; eq(s, m.saldo); }); });

test('presupuesto con y sin ganancia del Airbnb', () => {
  const gastos = [30000, 15050, 9950].map((monto, i) => ({ nombre: 'g' + i, monto }));
  const con = M.presupuestoMes({ salario: 80000, airbnb: 40000, gastos, reserva: 5000 });
  eq(con.ingresos, 120000); eq(con.disponible, 60000);
  const sin = M.presupuestoMes({ salario: 80000, airbnb: M.aporteAirbnb({ activo: true, aporte: 40000, ganancia: 0 }), gastos, reserva: 5000 });
  eq(sin.disponible, 20000);
  same(M.presupuestoMes({ salario: 1, gastos: [{ nombre: 'x', monto: null }] }).pendientes, ['x']); });
test('Airbnb: usa lo ganado de verdad, nunca más que el aporte', () => {
  eq(M.aporteAirbnb({ activo: true, aporte: 45000, ganancia: 30000 }), 30000);
  eq(M.aporteAirbnb({ activo: true, aporte: 45000, ganancia: 90000 }), 45000);
  eq(M.aporteAirbnb({ activo: true, aporte: 45000, ganancia: -500 }), 0);
  eq(M.aporteAirbnb({ activo: false, aporte: 45000 }), 0);
  eq(M.gananciaMes([{ fecha: '2027-01-03', tipo: 'ingreso', monto: 900 }, { fecha: '2027-01-04', tipo: 'gasto', monto: 250 }, { fecha: '2027-01-05', tipo: 'traspaso', monto: 100 }], '2027-01'), 650);
  eq(M.gananciaMes([], '2027-01'), null); });
test('ingreso extraordinario solo cuenta al confirmarlo', () => {
  const x = { monto: 180000, recibido: false }; eq(M.extraConfirmado([x]), 0);
  x.recibido = true; eq(M.extraConfirmado([x]), 180000); x.usado = true; eq(M.extraConfirmado([x]), 0);
  assert(M.simular(ABC(), { presupuesto: 50000, ajustes: { 0: 180000 } }).n < 16); });
test('gasto único reduce solo ese mes', () => {
  assert(M.simular(ABC(), { presupuesto: 50000, ajustes: { 0: -20000 } }).intereses > 162691);
  eq(M.simular(ABC(), { presupuesto: 50000, ajustes: { 0: -30000 } }).falta, 4000); });
test('quincena que no alcanza', () => {
  const r = M.porQuincena([{ fecha: '2027-01-15', monto: 50000 }, { fecha: '2027-01-30', monto: 50000 }],
    [{ fecha: '2027-01-10', monto: 100 }, { fecha: '2027-01-20', monto: 60000 }, { fecha: '2027-01-31', monto: 20000 }]);
  eq(r.sinDeposito.length, 1); eq(r.depositos[0].falta, 10000); eq(r.depositos[1].arrastre, 0); eq(r.depositos[1].sobra, 30000); });
test('presupuesto menor que los mínimos', () => { const r = M.simular(ABC(), { presupuesto: 20000 }); eq(r.estado, 'no-alcanza'); eq(r.falta, 4000); });
test('tarjeta vencida: mora primero y una sola vez', () => {
  const t = { id: 'x', nombre: 'X', saldo: 100000, tasa: 460000, minimo: 11000, mora: 1000, limite: '2027-01-07' };
  assert(M.vencida(t, '2027-01-01')); assert(!M.vencida({ ...t, pagadoCiclo: 11000 }, '2027-02-01'));
  assert(M.vencida({ ...t, mora: 0 }, '2027-01-08')); assert(!M.vencida({ ...t, mora: 0 }, '2027-01-07'));
  const p = M.partes([t]); eq(p[0].minimo, 10000); eq(p[0].mora, 1000);
  eq(M.ordenar([d('A', 1, 90, 1), { ...p[0] }])[0].id, 'x');
  const r = M.simular(p, { metodo: 'minimos' }); eq(r.meses[0].pagos.x, 11000); eq(r.meses[1].pagos.x, 10000); });
test('tasa faltante', () => { const r = M.simular([d('A', 100, 10, 10, { tasa: null })], { presupuesto: 5000 }); eq(r.estado, 'faltan-datos'); eq(r.faltan[0].dato, 'tasa'); });
test('cuotas al 0 % no reciben extra mientras haya interés', () => {
  const r = M.simular([d('Z', 100, 0, 10), d('A', 500, 20, 20)], { presupuesto: 10000, metodo: 'nieve' });
  same(r.orden, ['A', 'Z']); eq(r.meses[0].pagos.Z, 1000); eq(r.meses[0].pagos.A, 9000); });
test('cuota incluida en el mínimo no se cuenta dos veces', () => {
  const p = M.partes([{ id: 'x', nombre: 'X', saldo: 100000, tasa: 340000, minimo: 12000, cuotas: [{ id: 'c', nombre: 'C', saldo: 50000, cuota: 5000, tasa: 380000, cobro: 'minimo' }] }]);
  eq(M.minimosDe(p), 12000); });
test('tasa con IVA', () => { eq(M.tasaReal(300000, true), 339000); eq(M.tasaReal(300000, false), 300000); eq(M.leerTasa('30.50'), 305000); });
test('pago de contado evita el interés solo si alcanza', () => {
  const x = [d('S', 70, 45, 3, { contado: true }), d('A', 500, 20, 20)];
  eq(M.simular(x, { presupuesto: 10000 }).detalle.find(y => y.id === 'S').interes, 0);
  assert(M.simular(x, { presupuesto: 5000 }).detalle.find(y => y.id === 'S').interes > 0); });
test('estado de cuenta duplicado', () => { const v = [{ ult4: '1111', corte: '2026-12-01' }];
  assert(M.estadoDuplicado(v, { ult4: '1111', corte: '2026-12-01' })); assert(!M.estadoDuplicado(v, { ult4: '1111', corte: '2027-01-01' })); });
test('comparar destino de un ingreso', () => {
  const x = ABC(); const r = M.compararDestino(x, 200000, 'C', { presupuesto: 50000 });
  eq(r.recomendar, 'porTasa'); eq(r.anticipada.liberado, 8000); assert(r.porTasa.resultado.intereses < r.anticipada.resultado.intereses);
  eq(M.compararDestino(x, 200000, 'C', { presupuesto: 17000 }).recomendar, 'anticipada'); });
test('dinero, redondeo y frecuencias', () => { eq(M.leerDinero('$1,234.56'), 123456); eq(M.leerDinero('5.5'), 550); eq(M.leerDinero('-5'), null); eq(M.leerDinero(''), null);
  eq(M.dividir(5, 10), 1); eq(M.mensual(12000, 'anual'), 1000); eq(M.mensual(10000, 'trimestral'), 3333); eq(M.sumarMeses('2026-12', 1), '2027-01'); });
test('lo ya pagado este ciclo no se exige otra vez, pero sí el mes siguiente', () => {
  const p = M.partes([{ id: 'x', nombre: 'X', saldo: 100000, tasa: 460000, minimo: 11000, mora: 1000, pagadoCiclo: 5000 }]);
  const r = M.simular(p, { metodo: 'minimos' }); eq(r.meses[0].pagos.x, 6000); eq(r.meses[1].pagos.x, 10000); });
test('cuota que se suma al saldo: no exige pago aparte y no se pierde dinero', () => {
  const t = [{ id: 'x', nombre: 'X', saldo: 10000, tasa: 480000, minimo: 1000, cuotas: [{ id: 'c', nombre: 'C', saldo: 6000, cuota: 3000, tasa: 0, cobro: 'saldo' }] }];
  const p = M.partes(t); eq(M.minimosDe(p), 1000);
  const r = M.simular(p, { presupuesto: 3000 }); let s = 16000;
  for (const m of r.meses) { s += m.interes - Object.values(m.pagos).reduce((a, b) => a + b, 0); eq(s, m.saldo); }
  eq(r.estado, 'ok'); eq(r.meses.at(-1).saldo, 0); });
test('si la tarjeta queda en cero, la cuota siguiente se paga sin interés', () => {
  const p = M.partes([{ id: 'x', nombre: 'X', saldo: 0, tasa: 480000, minimo: 0, cuotas: [{ id: 'c', nombre: 'C', saldo: 6000, cuota: 3000, tasa: 0, cobro: 'saldo' }] }]);
  const r = M.simular(p, { presupuesto: 3000, metodo: 'nieve' }); eq(r.intereses, 0); });
test('un pago que vence el mismo día del depósito sale del depósito anterior', () => {
  const r = M.porQuincena([{ fecha: '2026-12-31', monto: 100 }, { fecha: '2027-01-15', monto: 100 }], [{ fecha: '2027-01-15', monto: 50 }]);
  eq(r.depositos[0].usado, 50); });
test('comparar destino funciona si se cancela una tarjeta con cuotas pendientes', () => {
  const p = M.partes([{ id: 'x', nombre: 'X', saldo: 10000, tasa: 480000, minimo: 1000, cuotas: [{ id: 'c', nombre: 'C', saldo: 6000, cuota: 3000, tasa: 0, cobro: 'saldo' }] },
    { id: 'y', nombre: 'Y', saldo: 50000, tasa: 180000, minimo: 2000 }]);
  eq(M.compararDestino(p, 10000, 'y', { presupuesto: 9000 }).porTasa.resultado.estado, 'ok'); });
test('si el banco marca el ciclo como pagado, la cuota aparte se exige desde el mes siguiente', () => {
  const p = M.partes([{ id: 'x', nombre: 'X', saldo: 0, tasa: 0, minimo: 0, cicloPagado: true, cuotas: [{ id: 'c', nombre: 'C', saldo: 6000, cuota: 3000, tasa: 0, cobro: 'aparte' }] }]);
  const r = M.simular(p, { metodo: 'minimos' }); eq(r.meses[0].pagos.c, undefined); eq(r.meses[1].pagos.c, 3000); });
