# Phone test, 2026-12-27

Phone: Samsung SM-S931B, Android 16, connected by USB. One run of each check.
Build: `ac782c0`, signed release APK.

| Check | Result |
|---|---|
| Start | 0.15 s |
| 3D coach | 2,496 frames in a window of about 20 s (about 120 fps), 0.12% janky |
| Memory during a workout | 288 MB |
| Voice, English and Greek | The phone's engine spoke both; Greek used the offline voice. Not judged by ear |
| Daily reminder | Set for 18:50, arrived before 18:54:35, rescheduled for the next day |
| Rest timer | 16 to 6 in 11 s, 8 s of that in the background |
| Reverse lunge, jumping jacks, dumbbell press | Look right in still frames |
| Crashes | None |

## Bugs found
1. Settings always showed "Voice is not available" in the Android app, even when the voice worked.
2. History and the summary after a workout counted the planned exercises, not the ones done.

Both are fixed in the code. The fixed build was installed, but neither the phone checks nor the automated tests were run on it.

## Not tested
A full workout, photo measurement, the reminder after a restart, the rest timer with the screen off or over a longer time.
