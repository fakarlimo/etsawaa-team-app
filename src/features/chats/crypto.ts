/**
 * Hug chat end-to-end encryption, byte-for-byte compatible with the website (WebCrypto):
 * ECDH P-256 + HKDF-SHA256 key wrapping, AES-256-GCM with associated data, PBKDF2-SHA256
 * (600 000 rounds) for the key backup. React Native has no WebCrypto, so this uses the
 * audited @noble libraries.
 */
import { getRandomValues } from 'expo-crypto';
import { p256 } from '@noble/curves/nist.js';
import { gcm } from '@noble/ciphers/aes.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';

const g = globalThis as unknown as { crypto?: { getRandomValues?: unknown } };
if (!g.crypto) g.crypto = {};
if (!g.crypto.getRandomValues) g.crypto.getRandomValues = getRandomValues;

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const passwordIterations = 600_000;

export type PublicChatKey = { kty?: string; crv?: string; x?: string; y?: string };
export type ChatKeyBackup = { public_key: PublicChatKey; encrypted_private_key: string; salt: string; iterations: number };
export type EncryptedChatMessage = { ciphertext: string; iv: string; ephemeral_public_key: PublicChatKey; keys: Record<string, string> };
export type ChatMediaSecret = { key: string; iv: string };
export type ChatMedia = ChatMediaSecret & { path: string; mime: string; size: number; name?: string; width?: number; height?: number; duration?: number; thumb?: string; peaks?: number[] };
export type ChatPayload = { text?: string; reply_preview?: string; media?: ChatMedia | ChatMedia[]; mentions?: string[]; story?: { id: string; author: string } };
/** A P-256 private scalar (32 bytes). */
export type ChatPrivateKey = Uint8Array;

const randomBytes = (n: number) => getRandomValues(new Uint8Array(n));

export function encodeBytes(bytes: Uint8Array) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}
export function decodeBytes(value: string) {
  return Uint8Array.from(atob(value), (ch) => ch.charCodeAt(0));
}
const b64url = (bytes: Uint8Array) => encodeBytes(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (v: string) => decodeBytes(v.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (v.length % 4)) % 4));
const concat = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };

/** AES-GCM like WebCrypto: ciphertext followed by the 16-byte tag. */
const seal = (key: Uint8Array, iv: Uint8Array, aad: string, data: Uint8Array) => gcm(key, iv, encoder.encode(aad)).encrypt(data);
const open = (key: Uint8Array, iv: Uint8Array, aad: string, data: Uint8Array) => gcm(key, iv, encoder.encode(aad)).decrypt(data);

function publicJwk(secret: Uint8Array): PublicChatKey {
  const point = p256.getPublicKey(secret, false); // 04 || x || y
  return { kty: 'EC', crv: 'P-256', x: b64url(point.slice(1, 33)), y: b64url(point.slice(33, 65)) };
}
const pointOf = (k: PublicChatKey) => concat(new Uint8Array([4]), fromB64url(k.x ?? ''), fromB64url(k.y ?? ''));

// PKCS#8 for a P-256 key, the exact form WebCrypto exports (with the public key).
const PKCS8_HEAD = new Uint8Array([0x30, 0x81, 0x87, 0x02, 0x01, 0x00, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01, 0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x04, 0x6d, 0x30, 0x6b, 0x02, 0x01, 0x01, 0x04, 0x20]);
const PKCS8_MID = new Uint8Array([0xa1, 0x44, 0x03, 0x42, 0x00]);
function toPkcs8(secret: Uint8Array) {
  return concat(PKCS8_HEAD, secret, PKCS8_MID, p256.getPublicKey(secret, false));
}
function fromPkcs8(der: Uint8Array) {
  for (let i = 0; i + 37 <= der.length; i++) {
    if (der[i] === 0x02 && der[i + 1] === 0x01 && der[i + 2] === 0x01 && der[i + 3] === 0x04 && der[i + 4] === 0x20) return der.slice(i + 5, i + 37);
  }
  throw new Error('CHAT_BACKUP_VERSION');
}

const passwordKey = (password: string, salt: Uint8Array) => pbkdf2Async(sha256, encoder.encode(password), salt, { c: passwordIterations, dkLen: 32, asyncTick: 25 });
const backupContext = (k: PublicChatKey) => JSON.stringify(['hug-chat-backup-v1', k.x, k.y]);

async function sealBackup(password: string, key: PublicChatKey, raw: Uint8Array): Promise<ChatKeyBackup> {
  if (!password) throw new Error('CHAT_PASSWORD_SHORT');
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const data = seal(await passwordKey(password, salt), iv, backupContext(key), raw);
  return { public_key: key, encrypted_private_key: [encodeBytes(iv), encodeBytes(data)].join('.'), salt: encodeBytes(salt), iterations: passwordIterations };
}
async function openBackup(password: string, backup: ChatKeyBackup) {
  if (backup.iterations !== passwordIterations) throw new Error('CHAT_BACKUP_VERSION');
  const [iv, data] = backup.encrypted_private_key.split('.');
  return open(await passwordKey(password, decodeBytes(backup.salt)), decodeBytes(iv), backupContext(backup.public_key), decodeBytes(data));
}

export async function createChatIdentity(password: string) {
  const secret = p256.utils.randomSecretKey();
  const backup = await sealBackup(password, publicJwk(secret), toPkcs8(secret));
  return { backup, privateKey: secret };
}
export async function unlockChatIdentity(password: string, backup: ChatKeyBackup): Promise<ChatPrivateKey> {
  const raw = await openBackup(password, backup);
  try { return fromPkcs8(raw); } finally { raw.fill(0); }
}
export async function sealChatKey(password: string, publicKey: PublicChatKey, privateKey: ChatPrivateKey) {
  return sealBackup(password, publicKey, toPkcs8(privateKey));
}

function wrappingKey(secret: Uint8Array, peer: PublicChatKey, messageId: string, recipient: string) {
  const shared = p256.getSharedSecret(secret, pointOf(peer), true).slice(1); // the x coordinate = WebCrypto deriveBits(256)
  try { return hkdf(sha256, shared, encoder.encode('hug-chat-wrap-v1:' + recipient), encoder.encode(messageId), 32); } finally { shared.fill(0); }
}

export async function encryptChatMessage(messageId: string, payload: ChatPayload, recipients: Record<string, PublicChatKey>): Promise<EncryptedChatMessage> {
  if (!Object.keys(recipients).length) throw new Error('CHAT_NO_RECIPIENTS');
  const content = randomBytes(32);
  const ephemeral = p256.utils.randomSecretKey();
  const iv = randomBytes(12);
  try {
    const ciphertext = seal(content, iv, messageId, encoder.encode(JSON.stringify(payload)));
    const keys = Object.fromEntries(Object.entries(recipients).map(([id, pub]) => {
      const key = wrappingKey(ephemeral, pub, messageId, id);
      const wrapIv = randomBytes(12);
      return [id, encodeBytes(wrapIv) + '.' + encodeBytes(seal(key, wrapIv, messageId + ':' + id, content))];
    }));
    return { ciphertext: encodeBytes(ciphertext), iv: encodeBytes(iv), ephemeral_public_key: publicJwk(ephemeral), keys };
  } finally { content.fill(0); ephemeral.fill(0); }
}

export async function decryptChatMessage(messageId: string, message: Pick<EncryptedChatMessage, 'ciphertext' | 'iv' | 'ephemeral_public_key'>, userId: string, wrapped: string, identity: ChatPrivateKey): Promise<ChatPayload> {
  const key = wrappingKey(identity, message.ephemeral_public_key, messageId, userId);
  const [iv, data] = wrapped.split('.');
  const content = open(key, decodeBytes(iv), messageId + ':' + userId, decodeBytes(data));
  try { return JSON.parse(decoder.decode(open(content, decodeBytes(message.iv), messageId, decodeBytes(message.ciphertext)))); } finally { content.fill(0); }
}

export function encryptChatBytes(bytes: Uint8Array, path: string) {
  const raw = randomBytes(32);
  const iv = randomBytes(12);
  try { return { bytes: seal(raw, iv, path, bytes), secret: { key: encodeBytes(raw), iv: encodeBytes(iv) } }; } finally { raw.fill(0); }
}
export function decryptChatBytes(bytes: Uint8Array, media: Pick<ChatMedia, 'key' | 'iv' | 'path'>) {
  const raw = decodeBytes(media.key);
  try { return open(raw, decodeBytes(media.iv), media.path, bytes); } finally { raw.fill(0); }
}
