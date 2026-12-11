import { describe, expect, it } from 'vitest';
import { flagList } from './timesheet.service.js';

describe('flagList', () => {
  it('accepts array, {list} object, null and junk', () => {
    expect(flagList(['a', 'b'])).toEqual(['a', 'b']);
    expect(flagList({ list: ['out_of_geofence'], distanceM: 120 })).toEqual(['out_of_geofence']);
    expect(flagList(null)).toEqual([]);
    expect(flagList({ distanceM: 1 })).toEqual([]);
    expect(flagList('x')).toEqual([]);
  });
});
