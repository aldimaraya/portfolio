'use client';

import { useId, useState } from 'react';
import { MAX_PLACE_LENGTH } from '@/lib/geo/place';
import { MAX_TOPIC_LENGTH, MAX_TOPICS, normalizeTopic, postTopics, topicSlug } from '@/lib/post/topics';

/**
 * Where a post is filed in the journal's contents: its topics, typed freely, and
 * an optional location. Drawn under the title, beside the post's address, at
 * every width — so a post written on a phone can be filed too.
 *
 * Topics and places already used elsewhere in the journal are offered as
 * chips under each field, as TagInput and SuggestInput offer theirs — not a
 * native datalist, whose popup the browser draws in its own type and colours.
 * Offering them is what keeps free text from splitting one shelf into "Film"
 * and "Films".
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

  const query = topicSlug(draft);
  // Narrowed as you type, as TagInput's are; the journal has few enough topics
  // to show them all otherwise.
  const topicPills = query ? suggestions.filter((topic) => topicSlug(topic).includes(query)) : suggestions;
  const place = location.trim().toLowerCase();
  // SuggestInput's rule: narrowed as you type, but never past the one picked,
  // which stays lit so a second click can clear it.
  const placePills = knownPlaces.filter((known) => !place || known.toLowerCase().includes(place) || known === location);

  return (
    <div className={`editor-filing ${className ?? ''}`}>
      <div className="editor-filing-row">
        <label htmlFor={`${id}-topic`}>Topics</label>
        <div className="editor-filing-field">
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
          </div>
          {topics.length < MAX_TOPICS && topicPills.length ? (
            <ul className="editor-filing-suggestions" aria-label="Topics used before">
              {topicPills.map((topic) => (
                <li key={topic}>
                  <button
                    type="button"
                    className="editor-filing-suggestion"
                    // Keeps focus in the field, whose blur would otherwise file
                    // the half-typed "Fil" before this adds "Film".
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      add(topic);
                      setDraft('');
                    }}
                  >
                    {topic}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
      <div className="editor-filing-row">
        <label htmlFor={`${id}-location`}>Location</label>
        <div className="editor-filing-field">
          <input
            id={`${id}-location`}
            type="text"
            className="editor-filing-input editor-filing-location"
            value={location}
            maxLength={MAX_PLACE_LENGTH}
            placeholder="None — most posts have none"
            onChange={(event) => onLocation(event.target.value)}
          />
          {placePills.length ? (
            <ul className="editor-filing-suggestions" aria-label="Places used before">
              {placePills.map((known) => (
                <li key={known}>
                  <button
                    type="button"
                    className="editor-filing-suggestion"
                    aria-pressed={known === location}
                    onClick={() => onLocation(known === location ? '' : known)}
                  >
                    {known}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </div>
  );
}
