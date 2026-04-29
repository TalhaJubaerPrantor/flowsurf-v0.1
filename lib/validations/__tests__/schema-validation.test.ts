/**
 * Schema Validation Tests
 * 
 * Tests for validation schemas to ensure they catch invalid data
 */

import { signUpSchema, signInSchema } from '../auth'

describe('Validation Schemas', () => {
  describe('signUpSchema', () => {
    it('should accept valid signup data', () => {
      const validData = {
        email: 'test@example.com',
        password: 'ValidPassword123!',
        fullName: 'Test User',
      }

      const result = signUpSchema.safeParse(validData)
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.email).toBe(validData.email)
      }
    })

    it('should reject invalid email', () => {
      const invalidData = {
        email: 'not-an-email',
        password: 'ValidPassword123!',
        fullName: 'Test User',
      }

      const result = signUpSchema.safeParse(invalidData)
      expect(result.success).toBe(false)
    })

    it('should reject weak passwords', () => {
      const invalidData = {
        email: 'test@example.com',
        password: '123', // Too short
        fullName: 'Test User',
      }

      const result = signUpSchema.safeParse(invalidData)
      expect(result.success).toBe(false)
    })

    it('should reject missing required fields', () => {
      const invalidData = {
        email: 'test@example.com',
        // Missing password and fullName
      }

      const result = signUpSchema.safeParse(invalidData)
      expect(result.success).toBe(false)
    })
  })

  describe('signInSchema', () => {
    it('should accept valid signin data', () => {
      const validData = {
        email: 'test@example.com',
        password: 'ValidPassword123!',
      }

      const result = signInSchema.safeParse(validData)
      expect(result.success).toBe(true)
    })

    it('should reject invalid email', () => {
      const invalidData = {
        email: 'not-an-email',
        password: 'ValidPassword123!',
      }

      const result = signInSchema.safeParse(invalidData)
      expect(result.success).toBe(false)
    })

    it('should reject empty password', () => {
      const invalidData = {
        email: 'test@example.com',
        password: '',
      }

      const result = signInSchema.safeParse(invalidData)
      expect(result.success).toBe(false)
    })
  })
})

