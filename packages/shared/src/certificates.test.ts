import { describe, expect, it } from 'vitest';
import { addMonths, certificateStatus } from './certificates.js';

describe('certificateStatus', () => {
  const today = '2026-12-12';
  it('classifies by days left', () => {
    expect(certificateStatus(null, today)).toBe('no_expiry');
    expect(certificateStatus('2026-12-11', today)).toBe('expired');
    expect(certificateStatus('2026-12-12', today)).toBe('expiring_30');
    expect(certificateStatus('2027-01-11', today)).toBe('expiring_30');
    expect(certificateStatus('2027-01-12', today)).toBe('expiring_60');
    expect(certificateStatus('2027-02-10', today)).toBe('expiring_60');
    expect(certificateStatus('2027-02-11', today)).toBe('expiring_90');
    expect(certificateStatus('2027-03-12', today)).toBe('expiring_90');
    expect(certificateStatus('2027-03-13', today)).toBe('valid');
  });
});

describe('addMonths', () => {
  it('adds months and clamps month end', () => {
    expect(addMonths('2026-12-12', 36)).toBe('2029-12-12');
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
  });
});
