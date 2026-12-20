import crypto from 'node:crypto';
import type { AppStoreState } from './store.js';

export interface EncryptedBackupEnvelope {
  format: 'tpb-backup';
  version: 1;
  encrypted: true;
  createdAt: string;
  companyName: string;
  kdf: 'scrypt';
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
}

export interface PlainBackupEnvelope {
  format: 'tpb-backup';
  version: 1;
  encrypted: false;
  createdAt: string;
  companyName: string;
  data: AppStoreState;
}

export type BackupEnvelope = EncryptedBackupEnvelope | PlainBackupEnvelope;

const REQUIRED_ARRAY_KEYS: (keyof AppStoreState)[] = [
  'users',
  'products',
  'clients',
  'employees',
  'invites',
];

function deriveKey(password: string, salt: Buffer): Buffer {
  return crypto.scryptSync(password, salt, 32);
}

export function createBackupEnvelope(store: AppStoreState, password?: string): BackupEnvelope {
  const createdAt = new Date().toISOString();
  const cleanPassword = String(password || '');
  if (!cleanPassword) {
    return {
      format: 'tpb-backup',
      version: 1,
      encrypted: false,
      createdAt,
      companyName: store.companyName || '',
      data: store,
    };
  }
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveKey(cleanPassword, salt);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(store), 'utf-8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    format: 'tpb-backup',
    version: 1,
    encrypted: true,
    createdAt,
    companyName: store.companyName || '',
    kdf: 'scrypt',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  };
}

export function isValidWorkspaceData(candidate: unknown): candidate is AppStoreState {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return false;
  const obj = candidate as Record<string, unknown>;
  if (typeof obj.setupComplete !== 'boolean') return false;
  for (const k of REQUIRED_ARRAY_KEYS) {
    if (!Array.isArray(obj[k])) return false;
  }
  return true;
}

export function parseAndDecryptBackup(rawInput: string | Record<string, unknown>, password?: string): AppStoreState {
  let parsed: unknown = rawInput;
  if (typeof rawInput === 'string') {
    try {
      parsed = JSON.parse(rawInput);
    } catch {
      throw new Error('Backup file is not valid JSON.');
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Backup file format is unrecognized.');
  }

  const env = parsed as Partial<BackupEnvelope>;
  if (env.format === 'tpb-backup' && env.encrypted === true) {
    const enc = env as Partial<EncryptedBackupEnvelope>;
    const cleanPassword = String(password || '');
    if (!cleanPassword) {
      throw new Error('This backup is encrypted. Enter its passphrase to restore.');
    }
    if (!enc.salt || !enc.iv || !enc.tag || !enc.ciphertext) {
      throw new Error('Encrypted backup file is corrupted or incomplete.');
    }
    try {
      const salt = Buffer.from(enc.salt, 'base64');
      const iv = Buffer.from(enc.iv, 'base64');
      const tag = Buffer.from(enc.tag, 'base64');
      const ciphertext = Buffer.from(enc.ciphertext, 'base64');
      const key = deriveKey(cleanPassword, salt);
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf-8');
      const data = JSON.parse(decrypted);
      if (!isValidWorkspaceData(data)) {
        throw new Error('Decrypted backup does not contain valid workspace records.');
      }
      return data;
    } catch (err: any) {
      if (err?.message?.includes('valid workspace')) throw err;
      throw new Error('Incorrect passphrase or corrupted encrypted backup.');
    }
  }

  if (env.format === 'tpb-backup' && env.encrypted === false) {
    const plain = env as Partial<PlainBackupEnvelope>;
    if (!isValidWorkspaceData(plain.data)) {
      throw new Error('Backup file is missing required workspace collections.');
    }
    return plain.data;
  }

  // Also accept raw workspace-data.json directly for easy migration
  if (isValidWorkspaceData(parsed)) {
    return parsed;
  }

  throw new Error('Unsupported backup file format.');
}
