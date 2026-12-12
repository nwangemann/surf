import { expect, it } from 'vitest';
import { noHaptics } from '../core/haptics';
import { deviceHaptics, isNative, soundRequest } from './shell';

// The app's side of these needs a phone; here they are checked to stay out of a browser's way.
it('does nothing outside the app', () => {
  expect(isNative()).toBe(false);
  expect(deviceHaptics()).toBe(noHaptics);
  expect(soundRequest()).toEqual({});
});
