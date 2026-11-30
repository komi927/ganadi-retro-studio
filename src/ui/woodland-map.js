import { WORLD_HALF } from '../math.js?v=3';

export function createWoodlandMap(woodland) {
  const dialog = document.getElementById('napMap'), canvas = document.getElementById('napMapCanvas');
  const ctx = canvas.getContext('2d'), size = canvas.width;
  const pixel = n => size * (.5 + n / (2 * WORLD_HALF));
  function open(pos, area, yaw) {
    ctx.drawImage(woodland.meadow, 0, 0, size, size);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 23px system-ui, sans-serif';
    for (const p of woodland.places) {
      const x = pixel(p.x), z = pixel(p.z);
      ctx.fillStyle = '#60533f';
      ctx.beginPath(); ctx.arc(x,z,6,0,2*Math.PI); ctx.fill();
      const w = ctx.measureText(p.name).width+15;
      ctx.fillStyle = '#fff8e7'; ctx.fillRect(x-w/2,z+8,w,32);
      ctx.fillStyle = '#364b39'; ctx.fillText(p.name,x,z+25);
    }
    ctx.fillText('中央広場',size/2,size/2);
    ctx.save();
    ctx.translate(pixel(pos.x),pixel(pos.z)); ctx.rotate(-yaw);
    ctx.beginPath(); ctx.moveTo(0,-15); ctx.lineTo(10,9); ctx.lineTo(0,5); ctx.lineTo(-10,9); ctx.closePath();
    ctx.fillStyle = '#b64932'; ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 5; ctx.stroke(); ctx.fill();
    ctx.restore();
    document.getElementById('napMapPosition').textContent = '赤い印がゴニャニの現在地。いまは' + area + 'のあたり。';
    dialog.showModal();
  }
  document.getElementById('napMapClose').onclick = () => dialog.close();
  return { open, get isOpen() { return dialog.open; } };
}
