import { describe, expect, it } from 'vitest';
import { isPostTopic, postTopics, topicLabel } from '@/lib/post/topics';

describe('postTopics', () => {
  it('keeps known topics once each, in the list order', () => {
    expect(postTopics(['notes', 'travel', 'notes'])).toEqual(['travel', 'notes']);
  });

  it('drops slugs the list no longer has, and anything not a string', () => {
    expect(postTopics(['food', 7, null, 'gear'])).toEqual(['gear']);
  });

  it('reads a missing list as none', () => {
    expect(postTopics(undefined)).toEqual([]);
  });
});

describe('topic helpers', () => {
  it('recognises only listed slugs', () => {
    expect(isPostTopic('travel')).toBe(true);
    expect(isPostTopic('Travel')).toBe(false);
  });

  it('labels a slug for display', () => {
    expect(topicLabel('gear')).toBe('Gear & technique');
  });
});

describe('topics in the stored body', () => {
  it('still parses a body carrying a topic since dropped from the list', async () => {
    const { parseContent } = await import('@/lib/post/content');
    expect(parseContent({ version: 1, blocks: [], topics: ['food', 'travel'] })?.topics).toEqual(['food', 'travel']);
  });
});
