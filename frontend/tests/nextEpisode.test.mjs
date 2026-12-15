import test from 'node:test';
import assert from 'node:assert/strict';
import { nextEpisode } from '../src/utils/nextEpisode.ts';

const episodes = ['2025-01-01', '2025-01-02', '2025-01-03', '2030-01-01', null]
  .map((air_date, i) => ({ episode_number: i + 1, air_date }));
const released = date => !!date && date <= '2025-01-03';

test('começa pelo primeiro episódio e permite desfazer', () => {
  const watched = new Set();
  assert.equal(nextEpisode(episodes, watched, released), 1);
  watched.add(1);
  assert.equal(nextEpisode(episodes, watched, released), 2);
  watched.delete(1);
  assert.equal(nextEpisode(episodes, watched, released), 1);
});
test('retoma o primeiro episódio pulado', () => {
  assert.equal(nextEpisode(episodes, new Set([1, 3]), released), 2);
});
test('ignora episódios futuros e sem data', () => {
  assert.equal(nextEpisode(episodes, new Set([1, 2, 3]), released), undefined);
});
test('não sugere episódio em temporada vazia', () => {
  assert.equal(nextEpisode([], new Set(), released), undefined);
});
