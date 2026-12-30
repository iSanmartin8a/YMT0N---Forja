import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';

/** Firma y cifra con claves distintas, sacadas las dos del mismo secreto. */
export function createSecrets(secret: string) {
  const key = (use: string) => Buffer.from(hkdfSync('sha256', secret, '', `forja:${use}`, 32));
  const signing = key('firma');
  const sealing = key('cifrado');
  const mac = (use: string, payload: string) => createHmac('sha256', signing).update(`${use}.${payload}`).digest();

  return {
    /** Texto firmado y con caducidad para guardar en una cookie. `use` impide usar una cookie en lugar de otra. */
    sign(use: string, data: object, seconds: number): string {
      const payload = Buffer.from(JSON.stringify({ ...data, exp: Date.now() + seconds * 1000 })).toString('base64url');
      return `${payload}.${mac(use, payload).toString('base64url')}`;
    },
    verify<T>(use: string, signed: string | undefined): T | null {
      const [payload, sig] = (signed ?? '').split('.');
      if (!payload || !sig) return null;
      const given = Buffer.from(sig, 'base64url');
      const good = mac(use, payload);
      if (given.length !== good.length || !timingSafeEqual(given, good)) return null;
      const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as T & { exp: number };
      return data.exp > Date.now() ? data : null;
    },
    /** `owner` ata el dato a su dueño: copiado a otra cuenta no se puede abrir. */
    seal(value: unknown, owner: string): string {
      const iv = randomBytes(12);
      const c = createCipheriv('aes-256-gcm', sealing, iv).setAAD(Buffer.from(owner));
      const data = Buffer.concat([c.update(JSON.stringify(value), 'utf8'), c.final()]);
      return Buffer.concat([iv, c.getAuthTag(), data]).toString('base64');
    },
    unseal<T>(sealed: string, owner: string): T {
      const raw = Buffer.from(sealed, 'base64');
      const d = createDecipheriv('aes-256-gcm', sealing, raw.subarray(0, 12)).setAAD(Buffer.from(owner)).setAuthTag(raw.subarray(12, 28));
      return JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8')) as T;
    },
  };
}
export type Secrets = ReturnType<typeof createSecrets>;
