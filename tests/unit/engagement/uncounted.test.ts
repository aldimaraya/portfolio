// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as like } from '@/app/api/engagement/like/route';
import { POST as view } from '@/app/api/engagement/view/route';
import { isAuthenticated } from '@/lib/auth/guard';
import { recordView, setLike } from '@/lib/engagement/counts';
import { UNCOUNTED_COOKIE } from '@/lib/engagement/uncounted';

vi.mock('@/lib/auth/guard', () => ({ isAuthenticated: vi.fn() }));
vi.mock('@/lib/env', () => ({ authEnv: () => ({ SESSION_SECRET: 'a secret for the test' }) }));
vi.mock('@/lib/newsletter/send', () => ({ isProductionDeployment: () => true }));
vi.mock('@/lib/engagement/counts', () => ({
  countsFor: vi.fn(async () => ({ likes: 0, liked: false })),
  isPublicTarget: vi.fn(async () => true),
  recordView: vi.fn(),
  setLike: vi.fn(),
}));

const ID = 'c'.repeat(25);
const MARKED = `${UNCOUNTED_COOKIE}=1`;

function post(path: string, body: object, cookie = '') {
  return new NextRequest(`http://localhost/api/engagement/${path}`, {
    method: 'POST',
    headers: { cookie, 'user-agent': 'Mozilla/5.0' },
    body: JSON.stringify({ kind: 'motion', id: ID, ...body }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(isAuthenticated).mockResolvedValue(false);
});

describe('a reader', () => {
  it('has views and likes recorded', async () => {
    expect(await (await view(post('view', {}))).json()).toMatchObject({ uncounted: false });
    expect((await like(post('like', { liked: true }))).status).toBe(200);
    expect(recordView).toHaveBeenCalledOnce();
    expect(setLike).toHaveBeenCalledOnce();
  });
});

describe('the owner', () => {
  it('is not counted on a marked browser, signed out', async () => {
    expect(await (await view(post('view', {}, MARKED))).json()).toMatchObject({ uncounted: true });
    expect((await like(post('like', { liked: true }, MARKED))).status).toBe(403);
    expect(recordView).not.toHaveBeenCalled();
    expect(setLike).not.toHaveBeenCalled();
  });

  it('is not counted while signed in without the mark', async () => {
    vi.mocked(isAuthenticated).mockResolvedValue(true);
    await view(post('view', {}));
    expect((await like(post('like', { liked: true }))).status).toBe(403);
    expect(recordView).not.toHaveBeenCalled();
  });

  it('can still take back a like left earlier', async () => {
    const cookie = `${MARKED}; portfolio_visitor=${'a'.repeat(32)}`;
    expect((await like(post('like', { liked: false }, cookie))).status).toBe(200);
    expect(setLike).toHaveBeenCalledWith({ kind: 'motion', id: ID }, expect.any(String), false);
  });
});
