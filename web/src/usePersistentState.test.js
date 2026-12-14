import { act, renderHook } from '@testing-library/react';
import usePersistentState from './usePersistentState';

const KEY = 'location-history-viewer.test';

beforeEach(() => window.localStorage.clear());

test('uses the defaults when nothing is saved', () => {
    const { result } = renderHook(() => usePersistentState('test', { a: 1 }));

    expect(result.current[0]).toEqual({ a: 1 });
});

test('saves nothing until the value changes', () => {
    renderHook(() => usePersistentState('test', { a: 1 }));

    expect(window.localStorage.getItem(KEY)).toBeNull();
});

test('restores a saved value in a later session', () => {
    const first = renderHook(() => usePersistentState('test', { a: 1 }));
    act(() => first.result.current[1]({ a: 2 }));
    first.unmount();

    const second = renderHook(() => usePersistentState('test', { a: 1 }));

    expect(second.result.current[0]).toEqual({ a: 2 });
});

test('fills options missing from saved settings and keeps user-added keys', () => {
    window.localStorage.setItem(KEY, JSON.stringify({ lines: { opacity: 5 }, Walking: '#000000' }));

    const { result } = renderHook(() => usePersistentState('test', { lines: { opacity: 20, width: 1 } }));

    expect(result.current[0]).toEqual({ lines: { opacity: 5, width: 1 }, Walking: '#000000' });
});

test('falls back to defaults for damaged or wrongly shaped values', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    window.localStorage.setItem(KEY, '{not json');
    expect(renderHook(() => usePersistentState('test', { a: 1 })).result.current[0]).toEqual({ a: 1 });

    window.localStorage.setItem(KEY, JSON.stringify({ a: 'text' }));
    expect(renderHook(() => usePersistentState('test', { a: 1 })).result.current[0]).toEqual({ a: 1 });
    console.warn.mockRestore();
});
