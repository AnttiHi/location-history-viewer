import { act, renderHook } from '@testing-library/react';
import useDeviceLocation from './useDeviceLocation';

const PERMISSION_DENIED = 1;
const TIMEOUT = 3;
const coords = { longitude: 25.5, latitude: 65, accuracy: 12 };

let geolocation;
beforeEach(() => {
    geolocation = { watchPosition: vi.fn(() => 7), clearWatch: vi.fn() };
    Object.defineProperty(navigator, 'geolocation', { value: geolocation, configurable: true });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
    delete navigator.geolocation;
    console.warn.mockRestore();
});

const succeed = (position) => act(() => geolocation.watchPosition.mock.calls[0][0]({ coords: position }));
const fail = (code) => act(() => geolocation.watchPosition.mock.calls[0][1]({ code, message: '', PERMISSION_DENIED }));

test('follows the device until unmounted', () => {
    const { result, unmount } = renderHook(() => useDeviceLocation());
    expect(result.current).toBeNull();

    succeed(coords);
    expect(result.current).toEqual(coords);
    succeed({ ...coords, latitude: 66 });
    expect(result.current.latitude).toBe(66);

    unmount();
    expect(geolocation.clearWatch).toHaveBeenCalledWith(7);
});

test('keeps the last location when the signal is lost but not when permission is', () => {
    const { result } = renderHook(() => useDeviceLocation());
    succeed(coords);

    fail(TIMEOUT);
    expect(result.current).toEqual(coords);
    fail(PERMISSION_DENIED);
    expect(result.current).toBeNull();
});

test('does nothing in a browser without geolocation', () => {
    Object.defineProperty(navigator, 'geolocation', { value: undefined, configurable: true });

    expect(renderHook(() => useDeviceLocation()).result.current).toBeNull();
});
