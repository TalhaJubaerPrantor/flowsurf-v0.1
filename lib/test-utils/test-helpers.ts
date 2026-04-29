/**
 * Test Utilities and Helpers
 * 
 * Common utilities for testing across the codebase
 */

// import { render, RenderOptions } from '@testing-library/react'
// import { ReactElement } from 'react'

// Mock Supabase client for tests
export const createMockSupabaseClient = () => {
  const mockFn = jest.fn()
  
  return {
    auth: {
      getUser: mockFn.mockResolvedValue({
        data: { user: { id: 'test-user-id', email: 'test@example.com' } },
        error: null,
      }),
      signOut: mockFn.mockResolvedValue({ error: null }),
    },
    from: mockFn(() => ({
      select: mockFn().mockReturnThis(),
      insert: mockFn().mockReturnThis(),
      update: mockFn().mockReturnThis(),
      delete: mockFn().mockReturnThis(),
      eq: mockFn().mockReturnThis(),
      neq: mockFn().mockReturnThis(),
      gt: mockFn().mockReturnThis(),
      gte: mockFn().mockReturnThis(),
      lt: mockFn().mockReturnThis(),
      lte: mockFn().mockReturnThis(),
      like: mockFn().mockReturnThis(),
      ilike: mockFn().mockReturnThis(),
      is: mockFn().mockReturnThis(),
      in: mockFn().mockReturnThis(),
      contains: mockFn().mockReturnThis(),
      containedBy: mockFn().mockReturnThis(),
      rangeGt: mockFn().mockReturnThis(),
      rangeGte: mockFn().mockReturnThis(),
      rangeLt: mockFn().mockReturnThis(),
      rangeLte: mockFn().mockReturnThis(),
      rangeAdjacent: mockFn().mockReturnThis(),
      overlaps: mockFn().mockReturnThis(),
      textSearch: mockFn().mockReturnThis(),
      match: mockFn().mockReturnThis(),
      not: mockFn().mockReturnThis(),
      or: mockFn().mockReturnThis(),
      filter: mockFn().mockReturnThis(),
      order: mockFn().mockReturnThis(),
      limit: mockFn().mockReturnThis(),
      range: mockFn().mockReturnThis(),
      abortSignal: mockFn().mockReturnThis(),
      single: mockFn().mockResolvedValue({ data: null, error: null }),
      maybeSingle: mockFn().mockResolvedValue({ data: null, error: null }),
    })),
    rpc: mockFn().mockResolvedValue({ data: null, error: null }),
    storage: {
      from: mockFn(() => ({
        upload: mockFn().mockResolvedValue({ data: null, error: null }),
        download: mockFn().mockResolvedValue({ data: null, error: null }),
        remove: mockFn().mockResolvedValue({ data: null, error: null }),
        list: mockFn().mockResolvedValue({ data: null, error: null }),
        getPublicUrl: mockFn().mockReturnValue({ data: { publicUrl: 'https://example.com/file.pdf' } }),
      })),
    },
  }
}

// Test data factories
export const createMockUser = (overrides = {}) => ({
  id: 'test-user-id',
  email: 'test@example.com',
  full_name: 'Test User',
  ...overrides,
})

export const createMockCanvas = (overrides = {}) => ({
  id: 'test-canvas-id',
  user_id: 'test-user-id',
  name: 'Test Canvas',
  description: 'Test Description',
  content: {},
  ...overrides,
})

export const createMockNode = (overrides = {}) => ({
  id: 'test-node-id',
  canvas_id: 'test-canvas-id',
  user_id: 'test-user-id',
  type: 'chat',
  position: { x: 0, y: 0 },
  data: {},
  ...overrides,
})

// Validation helpers
export const expectValidUUID = (value: string) => {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  expect(value).toMatch(uuidRegex)
}

export const expectValidEmail = (value: string) => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  expect(value).toMatch(emailRegex)
}

// Async helpers
export const waitFor = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

// Mock Next.js router
export const mockNextRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  prefetch: jest.fn(),
  back: jest.fn(),
  pathname: '/',
  query: {},
  asPath: '/',
}
