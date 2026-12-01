// 地面に落ちる影の色。草地・夕方・雪で同じ表を使う。
export function groundShadowHex(evening, snow) {
  if (evening) return snow ? 0x7a6a86 : 0x715b68;
  return snow ? 0x8796b8 : 0x5c8e66;
}

export function skyColors(isWorld, evening, snow) {
  if (!isWorld) return ['#98b4d3', '#b0c6df'];
  if (evening) return snow ? ['#8e86ad', '#f3cfc0'] : ['#9c8abd', '#ffcbaf'];
  return snow ? ['#b7c6da', '#eef2f7'] : ['#9cd7ff', '#e8f7ff'];
}
