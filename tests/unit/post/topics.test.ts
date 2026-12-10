import { describe, expect, it } from 'vitest';
import { MAX_TOPIC_LENGTH, MAX_TOPICS, normalizeTopic, postTopics, topicSlug } from '@/lib/post/topics';

describe('topicSlug', () => {
  it('folds case, accents and punctuation into hyphens', () => {
    expect(topicSlug('Gear & technique')).toBe('gear-technique');
    expect(topicSlug('  Café  culture ')).toBe('cafe-culture');
  });

  it('keeps letters outside Latin rather than reducing them to nothing', () => {
    expect(topicSlug('서울 음식')).toBe('서울-음식');
  });

  it('is empty for a label with no letters or digits', () => {
    expect(topicSlug(' -- ')).toBe('');
  });
});

describe('normalizeTopic', () => {
  it('trims and single-spaces what was typed', () => {
    expect(normalizeTopic('  Film   photography ')).toBe('Film photography');
  });

  it('reads a slug from the old fixed list as the label it showed', () => {
    expect(normalizeTopic('travel')).toBe('Travel');
    expect(normalizeTopic('gear')).toBe('Gear & technique');
  });

  it('caps the length and refuses what is not a topic', () => {
    expect(normalizeTopic('x'.repeat(60))).toHaveLength(MAX_TOPIC_LENGTH);
    expect(normalizeTopic('   ')).toBeNull();
    expect(normalizeTopic('&&')).toBeNull();
    expect(normalizeTopic(7)).toBeNull();
  });
});

describe('postTopics', () => {
  it('keeps one spelling per slug, the first, in the order added', () => {
    expect(postTopics(['Film', 'Cooking', 'film', ' FILM '])).toEqual(['Film', 'Cooking']);
  });

  it('drops what is not usable', () => {
    expect(postTopics(['Books', 7, null, '  '])).toEqual(['Books']);
    expect(postTopics(undefined)).toEqual([]);
  });

  it('stops at the cap', () => {
    const many = Array.from({ length: MAX_TOPICS + 5 }, (_, at) => `Topic ${at}`);
    expect(postTopics(many)).toHaveLength(MAX_TOPICS);
  });
});
