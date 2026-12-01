import { downloadFile } from '../export/download.js';
import { canShareImages, shareImage } from '../export/share.js?v=1';

export function createNapAlbum(spots, replay) {
  const dialog = document.getElementById('napAlbum');
  const note = document.getElementById('napAlbumNote');
  const print = document.getElementById('napPrint');
  const image = document.getElementById('napPrintImage');
  const caption = document.getElementById('napPrintCaption');
  const thumbs = document.getElementById('napThumbs');
  const save = document.getElementById('napSave');
  const share = document.getElementById('napShare');
  const again = document.getElementById('napReplay');
  const sharing = Boolean(share) && canShareImages();
  const photos = new Map();
  const storageKey = id => 'ganadi.nap-photo.v1.' + id;
  let selected = null;
  let storageFailed = false;
  let loaded = false;
  function loadPhotos() {
    if (loaded) return;
    for (const { id } of spots) {
      try {
        const shot = JSON.parse(localStorage.getItem(storageKey(id)));
        if (typeof shot?.png === 'string' && shot.png.startsWith('data:image/png;base64,') && Number.isFinite(shot.time)) {
          photos.set(id, shot);
        }
      } catch { /* The album also works in memory when storage is unavailable. */ }
    }
    loaded = true;
  }

  function showPhoto(id) {
    selected = id;
    const shot = photos.get(id);
    print.hidden = save.hidden = !shot;
    if (share) share.hidden = !shot || !sharing;
    if (shot) {
      const place = spots.find(spot => spot.id === id).label;
      const date = new Date(shot.time).toLocaleDateString('ja-JP');
      caption.textContent = date + '　' + place + 'のおひるね';
      image.alt = place + 'のそばで、ガナディまんとゴニャニが寄り添っている写真';
      image.src = shot.png;
    }
    for (const button of thumbs.children) button.setAttribute('aria-pressed', String(button.dataset.spot === id));
  }

  for (const { id, label } of spots) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.dataset.spot = id;
    button.onclick = () => showPhoto(id);
    thumbs.append(button);
  }

  function open(canReplay, id) {
    loadPhotos();
    again.hidden = !canReplay;
    note.textContent = storageFailed ? 'この回の写真は、広場を閉じる前にPNGで保存できます。'
      : photos.size ? `${spots.length}か所のうち${photos.size}か所で撮影。場所ごとに最新の一枚が残ります。` : 'まだ写真はありません。ガナディまんを見つけて最初の一枚を撮ろう。';
    for (const button of thumbs.children) button.disabled = !photos.has(button.dataset.spot);
    const latest = [...photos].sort((a, b) => b[1].time - a[1].time)[0]?.[0];
    showPhoto(id ?? latest);
    dialog.showModal();
  }

  function capture(canvas, id) {
    loadPhotos();
    const snapshot = document.createElement('canvas');
    const ratio = Math.min(1, 900 / Math.max(canvas.width, canvas.height));
    snapshot.width = Math.max(1, Math.round(canvas.width * ratio));
    snapshot.height = Math.max(1, Math.round(canvas.height * ratio));
    snapshot.getContext('2d').drawImage(canvas, 0, 0, snapshot.width, snapshot.height);
    const shot = { png: snapshot.toDataURL('image/png'), time: Date.now() };
    if (!shot.png.startsWith('data:image/png;base64,')) throw new Error('Empty photo');
    photos.set(id, shot);
    try {
      localStorage.setItem(storageKey(id), JSON.stringify(shot));
      storageFailed = false;
    } catch { storageFailed = true; }
    open(true, id);
  }

  const photoName = () => 'ganadi-nap-' + selected + '-' + photos.get(selected).time + '.png';
  save.onclick = () => {
    const shot = photos.get(selected);
    if (shot) downloadFile(photoName(), shot.png);
  };
  if (share) {
    share.onclick = async () => {
      const shot = photos.get(selected);
      if (!shot) return;
      const result = await shareImage(shot.png, photoName(), caption.textContent);
      if (result === 'failed') note.textContent = '共有できませんでした。「PNGを保存」から保存できます。';
    };
  }
  document.getElementById('napAlbumClose').onclick = () => dialog.close();
  again.onclick = () => { dialog.close(); replay(); };
  return { open, capture, get isOpen() { return dialog.open; } };
}
