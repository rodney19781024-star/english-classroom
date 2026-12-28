import { words } from '../prototype/words.mjs';

export function createLesson() {
  return {
    pos: 0,
    revision: 0,
    mode: 'word',
    shown: false,
    answer: null,
    hand: false,
    followed: false,
    closed: false,
    ended: false,
  };
}

// Only project fields that belong on the current screen.
export function snapshot(lesson, role) {
  const { pos, revision, mode, shown, answer, hand, followed, closed, ended } = lesson;
  if (ended) return { revision, ended: true };
  const [word, phon, meaning, example, options, right] = words[pos];
  const result = {
    revision,
    pos,
    count: words.length,
    word,
    phon,
    example,
    mode,
    shown,
    hand,
    followed,
  };
  if (mode === 'quiz') Object.assign(result, { options, answer, closed });
  if (role === 'teacher' || shown) {
    result.meaning = meaning;
    if (mode === 'quiz') result.right = right;
  }
  return result;
}

export function apply(lesson, role, action, revision) {
  if (lesson.ended || revision !== lesson.revision || typeof action !== 'string') return false;
  if (role === 'teacher') {
    if (action === 'end') lesson.ended = true;
    else if (action === 'show') {
      lesson.shown = !lesson.shown;
      if (lesson.mode === 'quiz') lesson.closed = true;
    } else if (action === 'clearHand' && lesson.hand) lesson.hand = false;
    else if (['next', 'prev', 'quiz', 'follow'].includes(action)) {
      const pos = lesson.pos + (action === 'prev' ? -1 : action === 'next' ? 1 : 0);
      if (pos < 0 || pos >= words.length) return false;
      const mode = ['quiz', 'follow'].includes(action) && lesson.mode !== action ? action : 'word';
      Object.assign(lesson, { pos, mode, answer: null, followed: false, shown: false, closed: false });
    } else return false;
  } else if (role === 'student') {
    if (action === 'hand') lesson.hand = !lesson.hand;
    else if (action === 'done' && lesson.mode === 'follow' && !lesson.followed) lesson.followed = true;
    else if (
      /^pick[0-3]$/.test(action) &&
      lesson.mode === 'quiz' &&
      !lesson.closed &&
      lesson.answer === null
    ) {
      lesson.answer = Number(action.at(-1));
    } else return false;
  } else return false;
  lesson.revision++;
  return true;
}
