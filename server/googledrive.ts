import crypto from 'crypto';
import { Readable } from 'stream';
import type { ReadableStream as WebReadableStream } from 'stream/web';

export interface GoogleDriveFileStream {
  fileName: string;
  mimeType: string;
  sizeBytes: number | null;
  stream: Readable;
}

interface CachedToken {
  accessToken: string;
  expiresAtMs: number;
}

let cachedServiceToken: CachedToken | null = null;

function getServiceAccountCredentials(): {
  clientEmail: string;
  privateKey: string;
} {
  const jsonRaw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if (jsonRaw) {
    try {
      const parsed = JSON.parse(jsonRaw) as Record<string, unknown>;
      const clientEmail =
        typeof parsed.client_email === 'string' ? parsed.client_email.trim() : '';
      const privateKey =
        typeof parsed.private_key === 'string'
          ? parsed.private_key.replace(/\\n/g, '\n').trim()
          : '';
      if (clientEmail && privateKey) {
        return { clientEmail, privateKey };
      }
    } catch {
      throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON inválido no servidor.');
    }
  }

  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() ?? '';
  const rawPrivateKey = process.env.GOOGLE_PRIVATE_KEY?.trim() ?? '';
  const privateKey = rawPrivateKey.replace(/\\n/g, '\n');

  if (!clientEmail || !privateKey) {
    throw new Error(
      'Credenciais do Google Drive não configuradas (GOOGLE_SERVICE_ACCOUNT_EMAIL e GOOGLE_PRIVATE_KEY).'
    );
  }

  return { clientEmail, privateKey };
}

export function isGoogleDriveConfigured(): boolean {
  if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim()) {
    return true;
  }
  return Boolean(
    process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() &&
      process.env.GOOGLE_PRIVATE_KEY?.trim()
  );
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

async function getGoogleDriveAccessToken(): Promise<string> {
  if (
    cachedServiceToken &&
    Date.now() < cachedServiceToken.expiresAtMs - 60_000
  ) {
    return cachedServiceToken.accessToken;
  }

  const { clientEmail, privateKey } = getServiceAccountCredentials();
  const nowSec = Math.floor(Date.now() / 1000);

  const header = base64UrlEncode(
    JSON.stringify({ alg: 'RS256', typ: 'JWT' })
  );
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: clientEmail,
      scope: 'https://www.googleapis.com/auth/drive.readonly',
      aud: 'https://oauth2.googleapis.com/token',
      exp: nowSec + 3600,
      iat: nowSec,
    })
  );

  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(privateKey));
  const assertion = `${signingInput}.${signature}`;

  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
    signal: AbortSignal.timeout(12000),
  });

  const tokenText = await tokenResponse.text();
  let tokenData: Record<string, unknown> = {};
  try {
    tokenData = tokenText
      ? (JSON.parse(tokenText) as Record<string, unknown>)
      : {};
  } catch {
    throw new Error('Resposta inválida ao autenticar com Google Drive.');
  }

  if (!tokenResponse.ok || typeof tokenData.access_token !== 'string') {
    const errDetail =
      typeof tokenData.error_description === 'string'
        ? tokenData.error_description
        : `HTTP ${tokenResponse.status}`;
    throw new Error(`Falha na autenticação com Google Drive: ${errDetail}`);
  }

  const expiresInSec = Number(tokenData.expires_in ?? 3600);
  cachedServiceToken = {
    accessToken: tokenData.access_token,
    expiresAtMs: Date.now() + expiresInSec * 1000,
  };

  return cachedServiceToken.accessToken;
}

function sanitizeDownloadFilename(name: string, fallbackTitle: string): string {
  const candidate = (name || fallbackTitle || 'ebook-biblioteca-arcano.pdf')
    .replace(/["\\\r\n]/g, '')
    .trim();
  return candidate || 'ebook-biblioteca-arcano.pdf';
}

export async function fetchGoogleDriveFileStream(params: {
  fileId: string;
  fallbackTitle: string;
}): Promise<GoogleDriveFileStream> {
  const cleanFileId = params.fileId.trim();
  if (!/^[a-zA-Z0-9_-]{10,120}$/.test(cleanFileId)) {
    throw new Error('Identificador de arquivo do Google Drive inválido.');
  }

  const accessToken = await getGoogleDriveAccessToken();

  // Fetch file metadata first to preserve original file name and mime type
  const metaResponse = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      cleanFileId
    )}?fields=id,name,mimeType,size&supportsAllDrives=true`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(12000),
    }
  );

  if (!metaResponse.ok) {
    throw new Error(
      `Arquivo não localizado ou sem permissão de leitura no Google Drive (HTTP ${metaResponse.status}).`
    );
  }

  const meta = (await metaResponse.json()) as Record<string, unknown>;
  const fileName = sanitizeDownloadFilename(
    typeof meta.name === 'string' ? meta.name : '',
    `${params.fallbackTitle}.pdf`
  );
  const mimeType =
    typeof meta.mimeType === 'string' && meta.mimeType
      ? meta.mimeType
      : 'application/octet-stream';
  const sizeBytes =
    meta.size !== undefined && !Number.isNaN(Number(meta.size))
      ? Number(meta.size)
      : null;

  // Stream file bytes directly via Drive API alt=media
  const mediaResponse = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      cleanFileId
    )}?alt=media&supportsAllDrives=true`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(60000),
    }
  );

  if (!mediaResponse.ok || !mediaResponse.body) {
    throw new Error(
      `Não foi possível baixar o arquivo do Google Drive (HTTP ${mediaResponse.status}).`
    );
  }

  const nodeStream = Readable.fromWeb(
    mediaResponse.body as unknown as WebReadableStream
  );

  return {
    fileName,
    mimeType,
    sizeBytes,
    stream: nodeStream,
  };
}
