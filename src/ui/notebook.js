import { FINDS, FISH, FRIENDS, LETTERS, PLAYS } from '../world/catalog.js?v=5';

const STORAGE_KEY = 'ganadi.notebook.v1';

// 見つけた遊びと、ひろったもの・つれたものをこのブラウザに残す。
function loadRecord() {
  // friends は、なかま図鑑で会った日（ガナディとゴニャニは、はじめから）。
  // seen は、なかま図鑑の相関メモ（仲間どうしの場面を見たか）。ガナディとゴニャニの仲は、はじめから。
  const record = { plays: {}, finds: {}, fish: {}, friends: { ganadi: 1, gonyani: 1 }, seen: { ganadiGonyani: 1 } };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
    for (const { id } of PLAYS) {
      if (Number.isFinite(saved.plays?.[id])) record.plays[id] = saved.plays[id];
    }
    for (const { id } of FINDS) {
      const count = saved.finds?.[id];
      if (Number.isInteger(count) && count > 0) record.finds[id] = count;
    }
    for (const { id, relations } of FRIENDS) {
      if (Number.isFinite(saved.friends?.[id])) record.friends[id] = saved.friends[id];
      for (const [, , key] of relations) if (Number.isFinite(saved.seen?.[key])) record.seen[key] = saved.seen[key];
    }
    for (const { id } of FISH) {
      const entry = saved.fish?.[id];
      if (Number.isInteger(entry?.count) && entry.count > 0) {
        record.fish[id] = { count: entry.count, best: Number.isFinite(entry.best) ? entry.best : 0 };
      }
    }
  } catch { /* 読めないときは新しい帳面から始める。 */ }
  return record;
}

export function createNotebook() {
  const dialog = document.getElementById('notebook');
  const note = document.getElementById('notebookNote');
  const playList = document.getElementById('notebookPlays');
  const findList = document.getElementById('notebookFinds');
  const fishList = document.getElementById('notebookFish');
  const letterList = document.getElementById('notebookLetters');
  const friendList = document.getElementById('notebookFriends');
  const letterNote = document.getElementById('notebookLettersNote');
  const record = loadRecord();

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
    } catch { /* 保存できなくても、開いている間は記録が残る。 */ }
  }

  function item(icon, title, detail, done) {
    const li = document.createElement('li');
    li.className = done ? 'done' : 'todo';
    const mark = document.createElement('span');
    mark.className = 'notebook-icon';
    mark.setAttribute('aria-hidden', 'true');
    mark.textContent = done ? icon : '？';
    const text = document.createElement('span');
    const name = document.createElement('b');
    name.textContent = title;
    const small = document.createElement('small');
    small.textContent = detail;
    text.append(name, small);
    li.append(mark, text);
    return li;
  }

  function render() {
    // 特別な記録（ガナディの誕生日など、その日にしか見られないもの）は、数に入れない。
    const counted = PLAYS.filter((play) => !play.special);
    const found = counted.filter(({ id }) => record.plays[id]).length;
    const kinds = FINDS.filter(({ id }) => record.finds[id]).length + FISH.filter(({ id }) => record.fish[id]).length;
    const met = FRIENDS.filter(({ id }) => record.friends[id]).length;
    note.textContent = `見つけたあそび ${found} / ${counted.length}　・　あつめたもの ${kinds} / ${FINDS.length + FISH.length} 種類　・　なかま ${met} / ${FRIENDS.length}`;
    playList.replaceChildren(...PLAYS.map(({ id, icon, name, hint }) => {
      const at = record.plays[id];
      return item(icon, name, at ? new Date(at).toLocaleDateString('ja-JP') : hint, Boolean(at));
    }));
    findList.replaceChildren(...FINDS.map(({ id, icon, name }) => {
      const count = record.finds[id];
      return item(icon, count ? name : '？？？', count ? `${count}こ` : 'どこかに落ちているかも', Boolean(count));
    }));
    // まだつれていない魚は、どこで・いつ会えるかの手がかりを出す。
    fishList.replaceChildren(...FISH.map(({ id, icon, name, max, hint }) => {
      const entry = record.fish[id];
      const size = entry && max ? `　いちばん大きい ${entry.best}cm` : '';
      return item(icon, entry ? name : '？？？', entry ? `${entry.count}ひき${size}` : (hint || '池でつれるかも'), Boolean(entry));
    }));
    // なかま図鑑：会った子は、ドドジの観察メモ（設定と、だれをどう思っているか）。
    if (friendList) {
      friendList.replaceChildren(...FRIENDS.map((friend) => {
        const met = Boolean(record.friends[friend.id]);
        const li = document.createElement('li');
        li.className = met ? 'friend-card done' : 'friend-card todo';
        const head = document.createElement('div');
        head.className = 'friend-head';
        const mark = document.createElement('span');
        mark.className = 'notebook-icon';
        mark.setAttribute('aria-hidden', 'true');
        mark.textContent = met ? friend.icon : '？';
        const title = document.createElement('b');
        title.textContent = met ? friend.name : '？？？';
        const kind = document.createElement('small');
        kind.textContent = met ? friend.kind : (friend.hint || '');
        head.append(mark, title, kind);
        li.append(head);
        if (met) {
          const traits = document.createElement('ul');
          traits.className = 'friend-traits';
          for (const trait of friend.traits) {
            const t = document.createElement('li');
            t.textContent = trait;
            traits.append(t);
          }
          li.append(traits);
          if (friend.relations.length) {
            const rel = document.createElement('ul');
            rel.className = 'friend-relations';
            for (const [who, feeling, key, hint] of friend.relations) {
              const r = document.createElement('li');
              const name = document.createElement('span');
              name.textContent = `→ ${who}`;
              r.append(name);
              if (record.seen[key]) {
                const words = document.createElement('q');
                words.textContent = feeling;
                r.append(words);
              } else {
                // まだ見ていない関係は、場面の手がかりだけ。
                const unknown = document.createElement('small');
                unknown.className = 'friend-unknown';
                unknown.textContent = `？？？${hint ? `（${hint}）` : ''}`;
                r.append(unknown);
              }
              rel.append(r);
            }
            li.append(rel);
          }
        }
        return li;
      }));
    }
    if (letterNote) letterNote.hidden = !record.friends.dodoji;
    // ほり出した「びんの手紙」は、読んだ順に並べる。
    if (letterList) {
      const read = Math.min(record.finds.letter || 0, LETTERS.length);
      const letters = LETTERS.slice(0, read).map((text) => {
        const li = document.createElement('li');
        li.textContent = text;
        return li;
      });
      if (!letters.length) {
        const li = document.createElement('li');
        li.className = 'empty';
        li.textContent = 'まだ一通もない。どこかに埋まっているかも';
        letters.push(li);
      }
      letterList.replaceChildren(...letters);
    }
  }

  document.getElementById('notebookClose').onclick = () => dialog.close();

  return {
    // はじめての遊びなら、その遊びの情報を返す。
    stamp(id) {
      const play = PLAYS.find((entry) => entry.id === id);
      if (!play || record.plays[id]) return null;
      record.plays[id] = Date.now();
      save();
      if (dialog.open) render();
      return play;
    },
    addFind(id) {
      const find = FINDS.find((entry) => entry.id === id);
      if (!find) return null;
      record.finds[id] = (record.finds[id] || 0) + 1;
      save();
      return { ...find, count: record.finds[id], first: record.finds[id] === 1 };
    },
    addFish(id, size, count = 1) {
      const fish = FISH.find((entry) => entry.id === id);
      if (!fish) return null;
      const entry = record.fish[id] || { count: 0, best: 0 };
      const best = size > entry.best;
      entry.count += count;
      entry.best = Math.max(entry.best, size);
      record.fish[id] = entry;
      save();
      return { ...fish, count: entry.count, first: entry.count === count, best: best && entry.count > count };
    },
    fishCount(id) { return record.fish[id]?.count || 0; },
    // なかま図鑑に会った子を記録する。はじめて会ったときは、その子の情報を返す。
    meetFriend(id) {
      const friend = FRIENDS.find((entry) => entry.id === id);
      if (!friend || record.friends[id]) return null;
      record.friends[id] = Date.now();
      save();
      if (dialog.open) render();
      return friend;
    },
    hasMet(id) { return Boolean(record.friends[id]); },
    // 仲間どうしの場面を見た。はじめてなら true。
    witness(key) {
      if (record.seen[key]) return false;
      record.seen[key] = Date.now();
      save();
      if (dialog.open) render();
      return true;
    },
    get fishTotal() { return Object.values(record.fish).reduce((sum, entry) => sum + (entry.count || 0), 0); },
    has(id) { return Boolean(record.plays[id]); },
    count(id) { return record.finds[id] || 0; },
    // 何通目の手紙か（全部読んだら、はじめからくり返す）。
    letter(count) { return LETTERS[(Math.max(1, count) - 1) % LETTERS.length]; },
    get empty() { return !Object.keys(record.plays).length; },
    open() {
      render();
      dialog.showModal();
    },
    get isOpen() { return dialog.open; },
  };
}
