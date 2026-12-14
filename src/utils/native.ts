// 아이폰 앱(Capacitor) 안에서 돌고 있는지, 그리고 앱 전용 기능(파일 저장·공유)을 다뤄요.
// 웹사이트에서는 window.Capacitor가 없어서 아무 일도 하지 않아요.

type CapPlugins = {
  Filesystem?: {
    writeFile: (o: { path: string; data: string; directory: string }) => Promise<{ uri: string }>;
  };
  Share?: {
    share: (o: { title?: string; text?: string; files?: string[] }) => Promise<unknown>;
  };
};

type CapacitorGlobal = {
  isNativePlatform?: () => boolean;
  Plugins?: CapPlugins;
};

function cap(): CapacitorGlobal | undefined {
  return (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
}

export function isNativeApp(): boolean {
  const C = cap();
  return Boolean(C && typeof C.isNativePlatform === 'function' && C.isNativePlatform());
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const s = String(r.result || '');
      resolve(s.slice(s.indexOf(',') + 1));
    };
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/**
 * 앱에서는 <a download>가 동작하지 않아서, 그림을 임시 파일로 쓰고 iOS 공유 시트를 열어요.
 * 공유 시트에서 "이미지 저장"을 누르면 사진 앱에 저장돼요.
 * 'shared' | 'cancelled' | 'failed'
 */
export async function nativeShareBlob(
  blob: Blob,
  filename: string,
  title?: string,
  text?: string
): Promise<'shared' | 'cancelled' | 'failed'> {
  const P = cap()?.Plugins;
  if (!P?.Filesystem || !P?.Share) return 'failed';
  try {
    const data = await blobToBase64(blob);
    const { uri } = await P.Filesystem.writeFile({ path: filename, data, directory: 'CACHE' });
    await P.Share.share({ title, text, files: [uri] });
    return 'shared';
  } catch (err) {
    const msg = String((err as { message?: string })?.message || err).toLowerCase();
    if (msg.includes('cancel')) return 'cancelled';
    return 'failed';
  }
}
