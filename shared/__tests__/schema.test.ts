import { describe, it, expect } from 'vitest';
import { getTableColumns, getTableName } from 'drizzle-orm';
import { insertUserSchema, users } from '../schema';

describe('users schema', () => {
  it('defines the users table with id, username and password', () => {
    expect(getTableName(users)).toBe('users');
    const columns = getTableColumns(users);
    expect(Object.keys(columns).sort()).toEqual(['id', 'password', 'username']);
    expect(columns.id.primary).toBe(true);
    expect(columns.username.notNull).toBe(true);
    expect(columns.username.isUnique).toBe(true);
    expect(columns.password.notNull).toBe(true);
  });
});

describe('insertUserSchema', () => {
  it('accepts a username and password', () => {
    expect(insertUserSchema.parse({ username: 'alice', password: 'secret' })).toEqual({
      username: 'alice',
      password: 'secret'
    });
  });

  it.each([
    ['username', { password: 'secret' }],
    ['password', { username: 'alice' }]
  ])('rejects a missing %s', (_field, input) => {
    expect(insertUserSchema.safeParse(input).success).toBe(false);
  });

  it('rejects non-string values', () => {
    expect(insertUserSchema.safeParse({ username: 42, password: 'secret' }).success).toBe(false);
    expect(insertUserSchema.safeParse({ username: 'alice', password: null }).success).toBe(false);
  });

  it('drops an id supplied by the caller', () => {
    const parsed = insertUserSchema.parse({ id: 99, username: 'alice', password: 'secret' });
    expect(parsed).not.toHaveProperty('id');
  });
});
