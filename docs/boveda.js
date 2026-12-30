// Cifrado local: la clave nunca se guarda. PBKDF2-SHA256 + AES-GCM.
const VUELTAS = 600000, LUGAR = 'boveda-v1';
const b64 = b => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s); };
const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function derivar(clave, sal, vueltas) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(clave), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: vueltas }, base,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function cerrar(llave, sal, datos) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, llave, new TextEncoder().encode(JSON.stringify(datos)));
  return { formato: 'salir-de-deudas', v: 1, vueltas: VUELTAS, sal: b64(sal), iv: b64(iv), datos: b64(c) };
}
export async function cifrar(clave, datos) {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  return cerrar(await derivar(clave, sal, VUELTAS), sal, datos);
}
export async function descifrar(clave, caja) {
  if (caja?.formato !== 'salir-de-deudas' || caja.v !== 1 || !(caja.vueltas >= 100000 && caja.vueltas <= 5e6)) throw new Error('formato');
  const sal = un64(caja.sal), llave = await derivar(clave, sal, caja.vueltas);
  const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(caja.iv) }, llave, un64(caja.datos));
  return { datos: JSON.parse(new TextDecoder().decode(claro)), llave, sal };
}

let sesion = null, cola = Promise.resolve();
export const existe = () => localStorage.getItem(LUGAR) !== null;
export const abierta = () => sesion !== null;
export const bloquear = () => { sesion = null; };
export async function crear(clave, datos) {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  sesion = { sal, llave: await derivar(clave, sal, VUELTAS) };
  await guardar(datos);
  navigator.storage?.persist?.();
}
export async function abrir(clave) {
  const r = await descifrar(clave, JSON.parse(localStorage.getItem(LUGAR)));
  sesion = { sal: r.sal, llave: r.llave };
  return r.datos;
}
export function guardar(datos) { // en orden, para que un guardado viejo no pise a uno nuevo
  const s = sesion, copia = structuredClone(datos);
  if (!s) return Promise.reject(new Error('bloqueada'));
  const p = cola.then(async () => localStorage.setItem(LUGAR, JSON.stringify(await cerrar(s.llave, s.sal, copia))));
  cola = p.catch(() => {});
  return p;
}
export const borrar = () => { sesion = null; localStorage.removeItem(LUGAR); };
