import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { apiRequest, getQueryFn, queryClient } from '../queryClient';

function response(status: number, body = '', statusText = '') {
  return new Response(body || null, { status, statusText });
}

function queryContext(key: string) {
  // Only queryKey is read by getQueryFn; the rest of the context is irrelevant here.
  return { queryKey: [key] } as unknown as Parameters<ReturnType<typeof getQueryFn>>[0];
}

describe('queryClient helpers', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('apiRequest', () => {
    it('sends JSON with a content type and credentials when there is a body', async () => {
      fetchMock.mockResolvedValue(response(200, '{}'));
      await apiRequest('POST', '/api/users', { username: 'a' });
      expect(fetchMock).toHaveBeenCalledWith('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'a' }),
        credentials: 'include'
      });
    });

    it('sends no body or content type when there is no data', async () => {
      fetchMock.mockResolvedValue(response(204));
      await apiRequest('DELETE', '/api/users/1');
      expect(fetchMock).toHaveBeenCalledWith('/api/users/1', {
        method: 'DELETE',
        headers: {},
        body: undefined,
        credentials: 'include'
      });
    });

    it('returns the response when it is ok', async () => {
      const res = response(200, 'hello');
      fetchMock.mockResolvedValue(res);
      await expect(apiRequest('GET', '/api/x')).resolves.toBe(res);
    });

    it('throws "status: body" for an error response', async () => {
      fetchMock.mockResolvedValue(response(400, 'Username taken'));
      await expect(apiRequest('POST', '/api/users', {})).rejects.toThrow('400: Username taken');
    });

    it('falls back to the status text when the error body is empty', async () => {
      fetchMock.mockResolvedValue(response(500, '', 'Internal Server Error'));
      await expect(apiRequest('GET', '/api/x')).rejects.toThrow('500: Internal Server Error');
    });

    it('passes network errors through', async () => {
      fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
      await expect(apiRequest('GET', '/api/x')).rejects.toThrow('Failed to fetch');
    });
  });

  describe('getQueryFn', () => {
    it('fetches the first query key with credentials and returns the JSON', async () => {
      fetchMock.mockResolvedValue(response(200, JSON.stringify({ id: 1 })));
      const fn = getQueryFn<{ id: number }>({ on401: 'throw' });
      await expect(fn(queryContext('/api/user'))).resolves.toEqual({ id: 1 });
      expect(fetchMock).toHaveBeenCalledWith('/api/user', { credentials: 'include' });
    });

    it('returns null on 401 when on401 is "returnNull"', async () => {
      fetchMock.mockResolvedValue(response(401, 'Unauthorized'));
      const fn = getQueryFn({ on401: 'returnNull' });
      await expect(fn(queryContext('/api/user'))).resolves.toBeNull();
    });

    it('throws on 401 when on401 is "throw"', async () => {
      fetchMock.mockResolvedValue(response(401, 'Unauthorized'));
      const fn = getQueryFn({ on401: 'throw' });
      await expect(fn(queryContext('/api/user'))).rejects.toThrow('401: Unauthorized');
    });

    it('still throws other errors when on401 is "returnNull"', async () => {
      fetchMock.mockResolvedValue(response(403, 'Forbidden'));
      const fn = getQueryFn({ on401: 'returnNull' });
      await expect(fn(queryContext('/api/user'))).rejects.toThrow('403: Forbidden');
    });
  });

  describe('queryClient defaults', () => {
    it('never retries or refetches on its own, and treats data as fresh forever', () => {
      const { queries, mutations } = queryClient.getDefaultOptions();
      expect(queries?.retry).toBe(false);
      expect(queries?.refetchInterval).toBe(false);
      expect(queries?.refetchOnWindowFocus).toBe(false);
      expect(queries?.staleTime).toBe(Infinity);
      expect(typeof queries?.queryFn).toBe('function');
      expect(mutations?.retry).toBe(false);
    });

    it('throws on 401 through the default query function', async () => {
      fetchMock.mockResolvedValue(response(401, 'Unauthorized'));
      const fn = queryClient.getDefaultOptions().queries!.queryFn as ReturnType<typeof getQueryFn>;
      await expect(fn(queryContext('/api/user'))).rejects.toThrow('401: Unauthorized');
    });
  });
});
