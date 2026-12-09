import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PODCAST_PAGE_SIZE,
  PODCAST_TOPICS,
  clampPodcastPage,
  episodeMatchesTopic,
  podcastPageCount,
  podcastTopicById,
} from '../src/lib/podcast.ts';

// Hashtags and mentor links as they were in production on 2026-12-09.
const episodes = [
  { title: 'Ep 06 design', hashtags: ['#agency', '#creativity', '#design'], mentor_slug: '' },
  { title: 'Ecosystem since 2010', hashtags: ['#startups', '#mentorship'], mentor_slug: 'tiberiu-iacomi' },
  { title: 'Meet Sophia', hashtags: ['#businessgrowth', '#careeradvice'], mentor_slug: 'sophia-pimenta' },
  { title: 'Cybersecurity', hashtags: ['#cybersecurity', '#AIsafety'], mentor_slug: '' },
  { title: 'Ep 05 copywriter', hashtags: ['#marketing', '#copywriting', '#founderstory'], mentor_slug: '' },
  { title: 'Ep 04 bottleneck', hashtags: ['#operations', '#foundertips'], mentor_slug: 'crystal' },
  { title: 'Meet Charlotte', hashtags: ['#Mentor', '#Operations', '#Scaling'], mentor_slug: 'charlotte' },
  { title: 'Ep 03 anxiety', hashtags: ['#mentalhealth', '#founderstory'], mentor_slug: '' },
  { title: 'Ep 02 passport', hashtags: ['#aiagents', '#aisecurity', '#founderstory'], mentor_slug: '' },
  { title: 'Ep 01 jarvis', hashtags: ['#aiagents', '#buildinpublic'], mentor_slug: '' },
];

const titlesFor = (id: string) => {
  const topic = podcastTopicById(id);
  assert.ok(topic, id);
  return episodes.filter(episode => episodeMatchesTopic(episode, topic)).map(e => e.title);
};

test('every topic has at least one live episode', () => {
  for (const topic of PODCAST_TOPICS) {
    assert.ok(episodes.some(episode => episodeMatchesTopic(episode, topic)), topic.id);
  }
});

test('no mentor filter; tags match case-insensitively', () => {
  assert.equal(podcastTopicById('mentors'), null);
  assert.deepEqual(titlesFor('growth'), ['Meet Sophia', 'Ep 05 copywriter', 'Ep 04 bottleneck', 'Meet Charlotte']);
});

test('AI filter matches every #ai… tag plus cybersecurity', () => {
  assert.deepEqual(titlesFor('ai'), ['Cybersecurity', 'Ep 02 passport', 'Ep 01 jarvis']);
});

test('unknown topic id reads as no filter', () => {
  assert.equal(podcastTopicById('find-your-angel'), null);
  assert.equal(podcastTopicById(null), null);
});

test('6 episodes per page; 10 episodes make 2 pages', () => {
  assert.equal(PODCAST_PAGE_SIZE, 6);
  assert.equal(podcastPageCount(10), 2);
  assert.equal(podcastPageCount(6), 1);
  assert.equal(podcastPageCount(0), 1);
});

test('page from the URL is clamped into range', () => {
  assert.equal(clampPodcastPage(null, 2), 1);
  assert.equal(clampPodcastPage('abc', 2), 1);
  assert.equal(clampPodcastPage('0', 2), 1);
  assert.equal(clampPodcastPage('2', 2), 2);
  assert.equal(clampPodcastPage('9', 2), 2);
});
