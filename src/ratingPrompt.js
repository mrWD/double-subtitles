// A quiet "rate the extension" line, shared by the popup and the sidebar.
// It shows up only after real use, can be snoozed, and is gone for good once
// the user follows the link. State lives in its own storage key: `options` is
// rewritten wholesale by the popup, so sharing that object would lose updates.
const RATING_STATE_KEY = 'ratingPrompt';
const RATING_URL = 'https://chromewebstore.google.com/detail/cpnlpffdpcpoabpahdgfnecgngapjibn/reviews';

// "Has used the extension": translated lines on this many different days.
const RATING_MIN_ACTIVE_DAYS = 3;
// A day counts once this many lines were translated in one page session, so
// opening a video for a few seconds is not "a day of use".
const RATING_LINES_PER_ACTIVE_DAY = 20;
const RATING_SNOOZE_MS = 30 * 24 * 60 * 60 * 1000;
// Closing the prompt this many times means "never".
const RATING_MAX_DISMISSALS = 2;

const RATING_CLASS = 'double-subtitles-rating';

function normalizeRatingState(raw) {
  const state = raw && typeof raw === 'object' ? raw : {};
  const count = (value) => (Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);

  return {
    activeDays: count(state.activeDays),
    lastActiveDay: typeof state.lastActiveDay === 'string' ? state.lastActiveDay : '',
    rated: state.rated === true,
    dismissCount: count(state.dismissCount),
    snoozedUntil: count(state.snoozedUntil),
  };
}

function ratingDayKey(now) {
  const date = new Date(now);
  const pad = (value) => String(value).padStart(2, '0');

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function shouldShowRatingPrompt(state, now) {
  if (state.rated || state.dismissCount >= RATING_MAX_DISMISSALS) {
    return false;
  }

  return state.activeDays >= RATING_MIN_ACTIVE_DAYS && now >= state.snoozedUntil;
}

// Returns the state with today counted, or null when today is already counted.
function withActiveDay(state, now) {
  const today = ratingDayKey(now);

  if (state.lastActiveDay === today) {
    return null;
  }

  return { ...state, activeDays: state.activeDays + 1, lastActiveDay: today };
}

function withRated(state) {
  return { ...state, rated: true };
}

function withDismissal(state, now) {
  return {
    ...state,
    dismissCount: state.dismissCount + 1,
    snoozedUntil: now + RATING_SNOOZE_MS,
  };
}

let ratingState = null;
let ratingHostGetter = null;
let ratingSessionDay = '';
let ratingSessionLines = 0;

// The content script outlives an extension reload; storage calls then throw.
function saveRatingState(state) {
  ratingState = state;

  try {
    chrome.storage.sync.set({ [RATING_STATE_KEY]: state }, () => chrome.runtime.lastError);
  } catch {}

  refreshRatingPrompt();
}

async function initRatingPrompt() {
  try {
    const item = await chrome.storage.sync.get(RATING_STATE_KEY);
    ratingState = normalizeRatingState(item?.[RATING_STATE_KEY]);
  } catch {
    return;
  }

  // Rating or closing it in the popup hides it in open tabs too, and vice versa.
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'sync' || !changes[RATING_STATE_KEY]) {
      return;
    }

    ratingState = normalizeRatingState(changes[RATING_STATE_KEY].newValue);
    refreshRatingPrompt();
  });

  refreshRatingPrompt();
}

// Call once per translated subtitle line. Writes at most once a day.
function recordRatingUsage() {
  if (!ratingState || ratingState.rated) {
    return;
  }

  const now = Date.now();
  const today = ratingDayKey(now);

  if (ratingSessionDay !== today) {
    ratingSessionDay = today;
    ratingSessionLines = 0;
  }

  ratingSessionLines += 1;

  if (ratingSessionLines < RATING_LINES_PER_ACTIVE_DAY) {
    return;
  }

  const next = withActiveDay(ratingState, now);

  if (next) {
    saveRatingState(next);
  }
}

// `getHost` returns the element the prompt is appended to (or null if the UI
// is not built yet); it is re-read on every refresh because the sidebar can be
// torn down and rebuilt.
function setRatingPromptHost(getHost) {
  ratingHostGetter = getHost;
  refreshRatingPrompt();
}

function refreshRatingPrompt({ rebuild = false } = {}) {
  const host = ratingHostGetter?.();

  if (!host) {
    return;
  }

  const existing = host.querySelector(`.${RATING_CLASS}`);
  const show = Boolean(ratingState) && shouldShowRatingPrompt(ratingState, Date.now());

  if (existing && (!show || rebuild)) {
    existing.remove();
  }

  if (show && (!existing || rebuild)) {
    host.appendChild(createRatingPromptElement());
  }
}

function createRatingPromptElement() {
  const prompt = document.createElement('div');
  prompt.classList.add(RATING_CLASS);

  // Question and link flow as one line of text, so a narrow sidebar wraps them
  // like a sentence instead of squeezing the question into a thin column.
  const body = document.createElement('span');
  body.classList.add(`${RATING_CLASS}__body`);

  const text = document.createElement('span');
  text.classList.add(`${RATING_CLASS}__text`);
  text.textContent = t('ratingPromptText');

  // A plain link works the same in the popup and inside a streaming page,
  // where the content script has no chrome.tabs.
  const link = document.createElement('a');
  link.classList.add(`${RATING_CLASS}__link`);
  link.href = RATING_URL;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';

  const star = document.createElement('span');
  star.classList.add(`${RATING_CLASS}__star`);
  star.textContent = '★';
  star.setAttribute('aria-hidden', 'true');

  link.append(star, t('ratingPromptAction'));

  // The store gives no way to know a rating was left; following the link is
  // the closest signal there is. Middle-click opens it too (auxclick).
  const markRated = (e) => {
    if (e.type === 'auxclick' && e.button !== 1) {
      return;
    }

    if (ratingState) {
      saveRatingState(withRated(ratingState));
    }
  };

  link.addEventListener('click', markRated);
  link.addEventListener('auxclick', markRated);

  const close = document.createElement('button');
  close.type = 'button';
  close.classList.add(`${RATING_CLASS}__close`);
  close.textContent = '×';
  close.title = t('ratingPromptDismiss');
  close.setAttribute('aria-label', t('ratingPromptDismiss'));
  close.addEventListener('click', () => {
    if (ratingState) {
      saveRatingState(withDismissal(ratingState, Date.now()));
    }
  });

  body.append(text, ' ', link);
  prompt.append(body, close);

  return prompt;
}

if (typeof module !== 'undefined') {
  module.exports = {
    RATING_MIN_ACTIVE_DAYS,
    RATING_SNOOZE_MS,
    RATING_MAX_DISMISSALS,
    normalizeRatingState,
    shouldShowRatingPrompt,
    withActiveDay,
    withRated,
    withDismissal,
  };
}
