'use client';

import { useId, useState } from 'react';
import { MAX_PLACE_LENGTH } from '@/lib/geo/place';
import { MAX_TOPIC_LENGTH, MAX_TOPICS, normalizeTopic, postTopics, topicSlug } from '@/lib/post/topics';

/**
 * Where a post is filed in the journal's contents: its topics, typed freely, and
 * an optional location. Drawn twice — in the outline, and under the title where
 * the outline is hidden below 64rem — so a post written on a phone can be filed
 * too; `idPrefix` keeps the two copies' ids apart.
 *
 * Topics and places already used elsewhere in the journal are offered as you
 * type, which is what keeps free text from splitting one shelf into "Film" and
 * "Films".
 */
export function PostFiling({
  className,
  topics,
  onTopics,
  location,
  onLocation,
  knownTopics,
  knownPlaces,
}: {
  className?: string;
  topics: string[];
  /**
   * An updater, never a value: blurring a half-typed topic and clicking another
   * topic's × land in one event loop, and the second must see the first.
   */
  onTopics: (update: (current: string[]) => string[]) => void;
  location: string;
  onLocation: (location: string) => void;
  knownTopics: string[];
  knownPlaces: string[];
}) {
  const id = useId();
  const [draft, setDraft] = useState('');
  const mine = new Set(topics.map(topicSlug));
  const suggestions = knownTopics.filter((topic) => !mine.has(topicSlug(topic)));

  /** Adds each typed topic, in the spelling the journal already uses for it, so "film" joins "Film". */
  function add(...typed: string[]) {
    const labels = typed.flatMap((value) => {
      const label = normalizeTopic(value);
      if (!label) return [];
      return [knownTopics.find((topic) => topicSlug(topic) === topicSlug(label)) ?? label];
    });
    if (labels.length) onTopics((current) => postTopics([...current, ...labels]));
  }

  return (
    <div className={`editor-filing ${className ?? ''}`}>
      <div className="editor-filing-row">
        <label htmlFor={`${id}-topic`}>Topics</label>
        <div className="editor-filing-topics">
          {topics.map((topic) => (
            <span key={topic} className="editor-filing-topic">
              {topic}
              <button
                type="button"
                aria-label={`Remove the topic ${topic}`}
                onClick={() => onTopics((current) => current.filter((other) => other !== topic))}
              >
                ×
              </button>
            </span>
          ))}
          {topics.length < MAX_TOPICS ? (
            <input
              id={`${id}-topic`}
              type="text"
              className="editor-filing-input"
              value={draft}
              maxLength={MAX_TOPIC_LENGTH}
              placeholder={topics.length ? 'Add another' : 'Add a topic'}
              list={`${id}-topics`}
              enterKeyHint="done"
              onChange={(event) => {
                // A comma ends a topic, as in most tag fields.
                // Everything before the last comma is added — a pasted list
                // included — and what follows it is still being typed.
                const parts = event.target.value.split(',');
                setDraft(parts.pop()!);
                if (parts.length) add(...parts);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  // Never a form submit: this sits inside the editor, not a form.
                  event.preventDefault();
                  add(draft);
                  setDraft('');
                } else if (event.key === 'Backspace' && !draft && topics.length) {
                  onTopics((current) => current.slice(0, -1));
                }
              }}
              onBlur={() => {
                add(draft);
                setDraft('');
              }}
            />
          ) : null}
          <datalist id={`${id}-topics`}>
            {suggestions.map((topic) => (
              <option key={topic} value={topic} />
            ))}
          </datalist>
        </div>
      </div>
      <div className="editor-filing-row">
        <label htmlFor={`${id}-location`}>Location</label>
        <input
          id={`${id}-location`}
          type="text"
          className="editor-filing-input editor-filing-location"
          value={location}
          maxLength={MAX_PLACE_LENGTH}
          placeholder="None — most posts have none"
          list={`${id}-places`}
          onChange={(event) => onLocation(event.target.value)}
        />
        <datalist id={`${id}-places`}>
          {knownPlaces.map((place) => (
            <option key={place} value={place} />
          ))}
        </datalist>
      </div>
    </div>
  );
}
