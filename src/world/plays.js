// 広場の遊びをまとめて扱う。遊びの最中ならその遊びの操作を、そうでなければ
// いちばん近くにある遊びを決定ボタン（E）に出す。
export function combinePlays(plays) {
  const running = () => plays.find((play) => play.active || play.shaking) || null;

  function choose(player, companion) {
    let best = null, bestNear = Infinity, owner = null;
    for (const play of plays) {
      const act = play.action(player, companion);
      if (!act) continue;
      const near = act.near ?? 1;
      if (near < bestNear) {
        best = act;
        bestNear = near;
        owner = play;
      }
    }
    return { act: best, owner };
  }

  return {
    action(player, companion) {
      const play = running();
      if (play) return play.action(player, companion);
      return choose(player, companion).act;
    },
    use(player, companion) {
      const play = running();
      if (play) {
        play.use(player, companion);
        return;
      }
      choose(player, companion).owner?.use(player, companion);
    },
    update(dt, player, companion, state) {
      for (const play of plays) play.update(dt, player, companion, state);
    },
    jump(player, companion) {
      const play = running();
      return play ? play.jump(player, companion) : false;
    },
    cancel(player, companion) {
      for (const play of plays) play.cancel(player, companion);
    },
    reset(player, companion) {
      for (const play of plays) play.reset(player, companion);
    },
    get active() { return plays.some((play) => play.active); },
    get shaking() { return plays.some((play) => play.shaking); },
    get holdsPlayer() { return plays.some((play) => play.holdsPlayer); },
    get holdsCompanion() { return plays.some((play) => play.holdsCompanion); },
    get id() { return running()?.id ?? null; },
  };
}
