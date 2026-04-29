/**
 * Validation Tests
 * 
 * Tests for validation utilities and schemas
 */

import { expectValidEmail, expectValidUUID } from '../test-utils/test-helpers'

describe('Validation Utilities', () => {
  describe('expectValidEmail', () => {
    it('should validate correct email addresses', () => {
      const validEmails = [
        'test@example.com',
        'user.name@domain.co.uk',
        'user+tag@example.com',
        'user_name@example-domain.com',
      ]

      validEmails.forEach(email => {
        expect(() => expectValidEmail(email)).not.toThrow()
      })
    })

    it('should reject invalid email addresses', () => {
      const invalidEmails = [
        'invalid-email',
        'missing@domain',
        '@domain.com',
        'user@',
        '',
        'user @example.com',
      ]

      invalidEmails.forEach(email => {
        expect(() => expectValidEmail(email)).toThrow()
      })
    })
  })

  describe('expectValidUUID', () => {
    it('should validate correct UUIDs', () => {
      const validUUIDs = [
        '550e8400-e29b-41d4-a716-446655440000',
        '6ba7b810-9dad-11d1-80b4-00c04fd430c8',
        '00000000-0000-0000-0000-000000000000',
      ]

      validUUIDs.forEach(uuid => {
        expect(() => expectValidUUID(uuid)).not.toThrow()
      })
    })

    it('should reject invalid UUIDs', () => {
      const invalidUUIDs = [
        'not-a-uuid',
        '550e8400-e29b-41d4-a716',
        '550e8400-e29b-41d4-a716-446655440000-extra',
        '',
        '123',
      ]

      invalidUUIDs.forEach(uuid => {
        expect(() => expectValidUUID(uuid)).toThrow()
      })
    })
  })
})

