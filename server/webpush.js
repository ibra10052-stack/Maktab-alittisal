// إشعارات الدفع القياسية بـ WebCrypto: تشفير aes128gcm (RFC 8291) وتوقيع VAPID (RFC 8292)
import { Buffer } from 'node:buffer';
const S = crypto.subtle, enc = new TextEncoder(), b64 = (b) => Buffer.from(b).toString('base64url'), un = (s) => new Uint8Array(Buffer.from(s, 'base64url'));
const cat = (...l) => new Uint8Array(Buffer.concat(l.map((x) => Buffer.from(x))));
const EC = { name: 'ECDH', namedCurve: 'P-256' };
async function hkdf(salt, ikm, info, len) {
  const k = await S.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await S.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}
export async function vapidKeys() {
  const k = await S.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  return { publicKey: b64(await S.exportKey('raw', k.publicKey)), privateKey: JSON.stringify(await S.exportKey('jwk', k.privateKey)) };
}
export async function encrypt(text, p256dh, auth) {
  const ua = un(p256dh), me = await S.generateKey(EC, true, ['deriveBits']), pub = new Uint8Array(await S.exportKey('raw', me.publicKey));
  const shared = new Uint8Array(await S.deriveBits({ name: 'ECDH', public: await S.importKey('raw', ua, EC, false, []) }, me.privateKey, 256));
  const ikm = await hkdf(un(auth), shared, cat(enc.encode('WebPush: info\0'), ua, pub), 32), salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await S.importKey('raw', await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const iv = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  return cat(salt, [0, 0, 16, 0, pub.length], pub, new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv }, key, cat(enc.encode(text), [2]))));
}
export async function sendPush(sub, text, { publicKey, privateKey, contact }) {
  const head = b64(enc.encode('{"typ":"JWT","alg":"ES256"}')), body = b64(enc.encode(JSON.stringify({ aud: new URL(sub.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: contact })));
  const k = await S.importKey('jwk', JSON.parse(privateKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = b64(await S.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, enc.encode(`${head}.${body}`)));
  const r = await fetch(sub.endpoint, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000), body: await encrypt(text, sub.p256dh, sub.auth),
    headers: { Authorization: `vapid t=${head}.${body}.${sig}, k=${publicKey}`, 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high' },
  });
  await r.body?.cancel();
  return r.status;
}
