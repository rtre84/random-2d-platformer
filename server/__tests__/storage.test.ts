import { describe, it, expect, beforeEach } from 'vitest';
import { MemStorage, storage } from '../storage';

describe('MemStorage', () => {
  let store: MemStorage;

  beforeEach(() => {
    store = new MemStorage();
  });

  it('creates users with incrementing ids starting at 1', async () => {
    const a = await store.createUser({ username: 'alice', password: 'x' });
    const b = await store.createUser({ username: 'bob', password: 'y' });
    expect(a).toEqual({ id: 1, username: 'alice', password: 'x' });
    expect(b.id).toBe(2);
    expect(store.currentId).toBe(3);
  });

  it('getUser returns the created user, or undefined for an unknown id', async () => {
    const a = await store.createUser({ username: 'alice', password: 'x' });
    expect(await store.getUser(a.id)).toEqual(a);
    expect(await store.getUser(999)).toBeUndefined();
  });

  it('getUserByUsername matches exactly (case-sensitive)', async () => {
    const a = await store.createUser({ username: 'alice', password: 'x' });
    expect(await store.getUserByUsername('alice')).toEqual(a);
    expect(await store.getUserByUsername('Alice')).toBeUndefined();
    expect(await store.getUserByUsername('nobody')).toBeUndefined();
  });

  it('does not share the caller\'s object (changing the input later does not change the stored user)', async () => {
    const input = { username: 'alice', password: 'x' };
    const created = await store.createUser(input);
    input.username = 'mallory';
    expect((await store.getUser(created.id))?.username).toBe('alice');
  });

  it('keeps separate instances isolated', async () => {
    const other = new MemStorage();
    await store.createUser({ username: 'alice', password: 'x' });
    expect(await other.getUser(1)).toBeUndefined();
  });

  it('exports a shared default instance', () => {
    expect(storage).toBeInstanceOf(MemStorage);
  });
});
