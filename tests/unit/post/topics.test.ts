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

  it('is empty for a label with no letters, digits or emoji', () => {
    expect(topicSlug(' -- ')).toBe('');
  });

  it('spells out + and a trailing #, so C, C++ and C# stay apart', () => {
    expect(['C', 'C++', 'C#'].map(topicSlug)).toEqual(['c', 'c-plus-plus', 'c-sharp']);
    expect(topicSlug('#1 picks')).toBe('1-picks');
  });

  it('keeps an emoji-only topic', () => {
    expect(topicSlug('📷')).toBe('📷');
  });

  it('leaves an old fixed-list slug as its own slug, so links made then still match', () => {
    expect(['travel', 'gear', 'notes'].map(topicSlug)).toEqual(['travel', 'gear', 'notes']);
  });
});

describe('normalizeTopic', () => {
  it('trims and single-spaces what was typed', () => {
    expect(normalizeTopic('  Film   photography ')).toBe('Film photography');
  });

  it('keeps what was typed, never rewriting it into another topic', () => {
    expect(normalizeTopic('gear')).toBe('gear');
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
