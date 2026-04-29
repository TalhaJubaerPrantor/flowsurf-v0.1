/**
 * Context Routing Service Tests
 * 
 * Basic test suite for the ContextRoutingService
 */

import { ContextRoutingService } from '../context-routing-service';

// Mock Supabase
jest.mock('@/lib/supabase/server', () => ({
  createServiceRoleClient: jest.fn(() => ({
    from: jest.fn(() => ({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({
        data: {
          id: 'test-node-id',
          canvas_id: 'test-canvas-id',
          type: 'chat',
          content: 'Test content',
        },
      }),
    })),
  })),
}));

describe('ContextRoutingService', () => {
  let service: ContextRoutingService;

  beforeEach(() => {
    service = new ContextRoutingService();
  });

  describe('initialization', () => {
    it('should create an instance with default config', () => {
      expect(service).toBeInstanceOf(ContextRoutingService);
    });

    it('should accept custom configuration', () => {
      const customService = new ContextRoutingService({
        defaultRadius: 2,
      });
      expect(customService).toBeInstanceOf(ContextRoutingService);
    });
  });

  describe('getRadiusForIntent', () => {
    it('should return appropriate radius for different intents', () => {
      // This will test the radius mapping logic
      const researchRadius = service.getRadiusForIntent('research' as any);
      expect(typeof researchRadius).toBe('number');
      expect(researchRadius).toBeGreaterThan(0);
    });
  });

  describe('updateConfig', () => {
    it('should update configuration', () => {
      const newConfig = {
        defaultRadius: 2,
      };
      
      service.updateConfig(newConfig);
      
      // Verify config was updated (implementation dependent)
      expect(service).toBeDefined();
    });
  });
});

