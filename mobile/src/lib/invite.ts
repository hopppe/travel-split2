export const shareUrl = (code: string) => `https://equisplit.ingenuitylabs.net/join/${code}`;

/** Pull an invite code out of a pasted link, QR payload or raw code. */
export function extractCode(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  const m = s.match(/join\/([A-Za-z0-9-]{4,40})/) || s.match(/[?&]code=([A-Za-z0-9-]{4,40})/);
  if (m) return m[1];
  const raw = s.replace(/\s/g, '');
  return /^[A-Za-z0-9-]{4,40}$/.test(raw) ? raw : null;
}
