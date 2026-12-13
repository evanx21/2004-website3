// TheSportsDB, free key "123".
//
// The free key allows about 30 requests a minute; after that it blocks us
// for a while (the browser shows that as a CORS error, because the "blocked"
// answer has no CORS header). So:
//   1. every team we look up is kept in localStorage for a week
//   2. all requests wait in ONE line and leave at most one every 2.2 seconds
//   3. if we get blocked anyway, the line pauses for a minute and retries

import { tracked } from './signal.js';

const BASE = 'https://www.thesportsdb.com/api/v1/json/123';
const WEEK = 7 * 24 * 60 * 60 * 1000;
const GAP = 2200;          // ms between requests (~27 a minute)
const BLOCKED_PAUSE = 60000;
const MAX_TRIES = 3;

// urgent: the user is looking at this team right now, so it skips the line
export function getTeam(id, { urgent = false } = {}) {
  return cached(`team-${id}`, async () => {
    const answer = await request(`${BASE}/lookupteam.php?id=${id}`, urgent);
    const team = answer.teams?.[0];
    if (!team) throw new Error(`TheSportsDB has no team ${id}`);

    // keep only what we use; the full answer has descriptions in 10 languages
    return {
      name: team.strTeam,
      badge: team.strBadge,
      colours: [team.strColour1, team.strColour2].filter(Boolean),
      stadium: team.strStadium,
      location: team.strLocation,
      founded: team.intFormedYear,
    };
  });
}

// ---------- the request line ----------

const line = [];          // jobs waiting: { url, tries, promise, resolve, reject }
const waiting = new Map(); // url -> job, so the same url is only fetched once
let busy = false;

function request(url, urgent) {
  let job = waiting.get(url);
  if (!job) {
    job = { url, tries: 0 };
    job.promise = new Promise((resolve, reject) => {
      job.resolve = resolve;
      job.reject = reject;
    });
    waiting.set(url, job);
    line.push(job);
  }
  // A request already in flight is in waiting, but no longer in line.
  const index = line.indexOf(job);
  if (urgent && index > 0) {
    line.splice(index, 1);
    line.unshift(job);
  }
  if (!busy) work();
  return job.promise;
}

async function work() {
  busy = true;
  while (line.length > 0) {
    const job = line.shift();
    try {
      const response = await tracked(job.url);
      if (!response.ok) throw new Error(`TheSportsDB answered ${response.status}`);
      job.resolve(await response.json());
      waiting.delete(job.url);
      await sleep(GAP);
    } catch (error) {
      job.tries += 1;
      if (job.tries >= MAX_TRIES) {
        job.reject(error);
        waiting.delete(job.url);
      } else {
        line.unshift(job); // try this one again first
      }
      await sleep(BLOCKED_PAUSE); // probably blocked: give the limit time to reset
    }
  }
  busy = false;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------- localStorage cache ----------

async function cached(key, load) {
  const storageKey = `ttfc-cache-${key}`;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved && Date.now() - saved.time < WEEK) return saved.value;
  } catch {
    // no storage or bad JSON: just load it again
  }

  const value = await load();
  try {
    localStorage.setItem(storageKey, JSON.stringify({ time: Date.now(), value }));
  } catch {
    // storage full or blocked - the site still works, it just asks again next time
  }
  return value;
}
