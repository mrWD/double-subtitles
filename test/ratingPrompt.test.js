const assert = require('node:assert');
const {
  RATING_MIN_ACTIVE_DAYS,
  RATING_SNOOZE_MS,
  RATING_MAX_DISMISSALS,
  normalizeRatingState,
  shouldShowRatingPrompt,
  withActiveDay,
  withRated,
  withDismissal,
} = require('../src/ratingPrompt');

const DAY_MS = 24 * 60 * 60 * 1000;
const start = new Date(2026, 0, 10, 21, 0).getTime();

// Garbage from storage becomes a clean, empty state.
[undefined, null, 'x', 42, { activeDays: -3, rated: 'yes', snoozedUntil: NaN }].forEach((raw) => {
  assert.deepStrictEqual(normalizeRatingState(raw), {
    activeDays: 0,
    lastActiveDay: '',
    rated: false,
    dismissCount: 0,
    snoozedUntil: 0,
  });
});

// A new user sees nothing; the same day is counted once.
let state = normalizeRatingState();
assert.strictEqual(shouldShowRatingPrompt(state, start), false);

state = withActiveDay(state, start);
assert.strictEqual(state.activeDays, 1);
assert.strictEqual(withActiveDay(state, start + 60 * 1000), null);

// It appears only after enough different days of use.
for (let day = 1; day < RATING_MIN_ACTIVE_DAYS; day += 1) {
  assert.strictEqual(shouldShowRatingPrompt(state, start + day * DAY_MS), false);
  state = withActiveDay(state, start + day * DAY_MS);
}

const due = start + RATING_MIN_ACTIVE_DAYS * DAY_MS;
assert.strictEqual(state.activeDays, RATING_MIN_ACTIVE_DAYS);
assert.strictEqual(shouldShowRatingPrompt(state, due), true);

// Following the link hides it for good.
assert.strictEqual(shouldShowRatingPrompt(withRated(state), due + 365 * DAY_MS), false);

// Closing it snoozes it, then it comes back; closing it again ends it.
let dismissed = withDismissal(state, due);
assert.strictEqual(shouldShowRatingPrompt(dismissed, due + RATING_SNOOZE_MS - 1), false);
assert.strictEqual(shouldShowRatingPrompt(dismissed, due + RATING_SNOOZE_MS), true);

for (let i = 1; i < RATING_MAX_DISMISSALS; i += 1) {
  dismissed = withDismissal(dismissed, due + RATING_SNOOZE_MS);
}

assert.strictEqual(dismissed.dismissCount, RATING_MAX_DISMISSALS);
assert.strictEqual(shouldShowRatingPrompt(dismissed, due + 10 * RATING_SNOOZE_MS), false);

console.log('rating prompt tests passed');
