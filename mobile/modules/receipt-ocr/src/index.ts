import { requireNativeModule } from 'expo-modules-core';

export interface OcrLine {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface NativeModule {
  recognize(uri: string): Promise<{ width: number; height: number; lines: OcrLine[] }>;
}

let mod: NativeModule | null = null;
function native(): NativeModule {
  if (!mod) mod = requireNativeModule<NativeModule>('ReceiptOcr');
  return mod;
}

/** Runs on-device OCR. Returns text lines with pixel boxes (origin top-left). */
export function recognize(uri: string) {
  return native().recognize(uri);
}
