import { describe, expect, it } from 'vitest';
import { getSupabaseConfig } from './supabase-config';

describe('getSupabaseConfig', () => {
  it('prefers Expo public environment variables', () => {
    expect(
      getSupabaseConfig({
        EXPO_PUBLIC_SUPABASE_URL: ' https://example.supabase.co ',
        EXPO_PUBLIC_SUPABASE_ANON_KEY: ' public-test-key ',
      }),
    ).toEqual({
      url: 'https://example.supabase.co',
      anonKey: 'public-test-key',
    });
  });

  it('keeps a working fallback for existing local builds', () => {
    const config = getSupabaseConfig({});
    expect(config.url).toMatch(/^https:\/\/.+\.supabase\.co$/);
    expect(config.anonKey.length).toBeGreaterThan(20);
  });

  it('ignores blank environment values', () => {
    const config = getSupabaseConfig({
      EXPO_PUBLIC_SUPABASE_URL: '  ',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: '',
    });
    expect(config.url).toMatch(/^https:\/\/.+\.supabase\.co$/);
    expect(config.anonKey.length).toBeGreaterThan(20);
  });
});