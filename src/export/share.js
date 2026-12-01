// スマホでは共有シートから「写真に保存」やアプリへの送信ができる。
// 共有はタップの直後に呼ぶ必要があるので、画像の変換は同期的に行う。
export function canShareImages() {
  try {
    const probe = new File([new Uint8Array(1)], 'ganadi.png', { type: 'image/png' });
    return typeof navigator.share === 'function' && Boolean(navigator.canShare?.({ files: [probe] }));
  } catch {
    return false;
  }
}

export function imageFile(dataUrl, filename) {
  const [header, base64] = dataUrl.split(',');
  const type = /^data:([^;,]+)/.exec(header)?.[1] || 'image/png';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], filename, { type });
}

export async function shareImage(dataUrl, filename, title) {
  try {
    await navigator.share({ files: [imageFile(dataUrl, filename)], title });
    return 'shared';
  } catch (error) {
    return error?.name === 'AbortError' ? 'cancelled' : 'failed';
  }
}
