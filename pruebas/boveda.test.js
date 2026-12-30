import test from 'node:test';
import assert from 'node:assert/strict';
import { cifrar, descifrar } from '../docs/boveda.js';
test('la copia se abre con su clave y no muestra datos', async () => {
  const c = await cifrar('clave-ficticia', { nombre: 'Tarjeta Azul', saldo: 12345 });
  assert(!JSON.stringify(c).includes('Azul'));
  assert.equal((await descifrar('clave-ficticia', c)).datos.saldo, 12345);
  await assert.rejects(descifrar('otra', c));
});
test('rechaza un archivo ajeno', () => assert.rejects(descifrar('x', { hola: 1 })));
