/** Base64 ↔ bytes e texto UTF-8 (btoa/atob sozinhos quebram acentos). */
export function bytesParaBase64(bytes) {
  let binario = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binario);
}

export function base64ParaBytes(base64) {
  return Uint8Array.from(atob(base64.replace(/\s/g, '')), (c) => c.charCodeAt(0));
}

export const textoParaBase64 = (texto) => bytesParaBase64(new TextEncoder().encode(texto));
export const base64ParaTexto = (base64) => new TextDecoder().decode(base64ParaBytes(base64));
