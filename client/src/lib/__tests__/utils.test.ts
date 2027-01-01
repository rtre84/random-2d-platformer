import { describe, it, expect, beforeEach } from 'vitest';
import { cn, getLocalStorage, setLocalStorage } from '../utils';

describe('utils', () => {
  describe('cn', () => {
    it('joins class names and drops falsy values', () => {
      expect(cn('a', false && 'b', undefined, null, 'c')).toBe('a c');
    });

    it('lets later Tailwind classes win over conflicting earlier ones', () => {
      expect(cn('p-2', 'p-4')).toBe('p-4');
      expect(cn('text-red-500', { 'text-blue-500': true })).toBe('text-blue-500');
    });
  });

  describe('local storage helpers', () => {
    beforeEach(() => window.localStorage.clear());

    it('round-trips JSON values', () => {
      setLocalStorage('best', { score: 120, level: 2 });
      expect(getLocalStorage('best')).toEqual({ score: 120, level: 2 });
    });

    it('returns null for a missing key', () => {
      expect(getLocalStorage('missing')).toBeNull();
    });
  });
});
