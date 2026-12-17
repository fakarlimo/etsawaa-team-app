# Brief: the meeting must keep going when the user leaves the meeting screen (team app)

You work in `H:\z etsawaa\02-Emails\Etsawaa-Team-App` (Expo SDK 58, expo-router, React Native, `livekit-client` 2.26
with `@livekit/react-native` 3.2). Read `AGENTS.md` first. Branch: stay on `master`, commit your work there with clear
messages when done. Do NOT push, do NOT build, do NOT run `expo prebuild`, do NOT touch `android/` or `ios/`, do NOT
read `.env*`, keys or tokens, do NOT add npm packages.

Code: `src/features/meetings/Room.tsx` (pre-join screen `MeetingRoomPage` + live room `LiveRoomView`),
`src/app/meetings/[id]/room.tsx` (route), `src/app/_layout.tsx` (root layout / app shell: `Shell` renders the Stack and
global hosts such as `<StoryHost />`, `<UpdateCheck />`, `<ToastHost />`), `src/features/meetings/MeetingPage.tsx`,
`src/ui/*` (primitives: `Txt`, `Icon`, `Button`, `Row`; `useTheme()`), `src/portal/lib/i18n.ts` (strings).

## The problem

`LiveRoomView` creates the LiveKit `Room` in a `useEffect`; the cleanup calls `live.disconnect()` and
`AudioSession.stopAudioSession()`. Any time the meeting screen unmounts (iPhone back swipe, Android back, opening a
notification, a chat, or any other page) the call ends. Coming back reconnects from zero and publishes new tracks,
which is why recordings get many short tracks per person.

## Tasks

1. **Meeting provider in the app shell.** Move ownership of the `Room` out of the screen into a store/provider mounted
   once in `src/app/_layout.tsx` (inside `Shell`, only when signed in, like `StoryHost`). It holds: the `Room`, the
   meeting row it belongs to, access (token, url, host, silent, part_no), phase, tiles, mic, camera, front camera,
   screen share, hand, chat messages + unread count, pinned, speaker mode, blur, and the actions (toggle mic/camera/
   screen/hand/blur, flip, send chat, leave, end). A small zustand store (zustand is already used in `src/state`) or a
   React context is fine. `LiveRoomView` only renders from it. `MeetingRoomPage` starts the connection through it
   (`join(meeting, access, startMic, startCamera)`); if this device is already connected to the same meeting, opening
   the room route shows the live room at once without reconnecting.
2. **Disconnect only on purpose.** Only Leave, End (host), the host ending the meeting, being removed, or signing out
   (the session changes; see `useSession.subscribe` in `_layout.tsx`) disconnect and stop the audio session. Unmounting
   the screen never does. Joining another meeting while in one asks to leave the first (`confirmAction` from
   `src/ui/confirm.tsx`).
3. **Floating bar.** While connected and the room screen is not the current route, show a small bar above the bottom
   tab bar (or at the bottom edge on stack pages), respecting safe-area insets, light and dark theme: a red dot, the
   meeting title (one line), the elapsed time, a mic toggle (not for silent joins), a screen-share indicator when
   sharing, "Return to the meeting" (opens `/meetings/<id>/room`), and "Leave" (host: ask whether to end for everyone or
   just leave, using the existing end action). Use `usePathname()` from expo-router to hide it on the room screen.
4. **Background.** Do not disconnect on `AppState` changes. iOS already has `UIBackgroundModes` audio + voip, so audio
   continues; keep the audio session running while connected. Camera may pause in the background; that is fine.
5. **Reconnects.** Handle `RoomEvent.Reconnecting` / `RoomEvent.Reconnected` (and `SignalReconnecting`): show
   "Reconnecting…" in the room header and the floating bar instead of anything else. Only `RoomEvent.Disconnected`
   shows the dropped state with "Return to the meeting" (rejoin). Keep the existing dropped / ended screens and the host's
   "It ended: finalize the recording" / "The connection dropped: resume" choices. On `Disconnected` with reason
   `PARTICIPANT_REMOVED` show "You were removed from the meeting"; with `ROOM_DELETED` show the ended screen.
6. **No re-published tracks.** Mic and camera toggles keep using `setMicrophoneEnabled` / `setCameraEnabled` (they mute
   the same publication; `stopMicTrackOnMute` stays false). Make sure nothing re-runs the connect effect for the same
   token (React re-renders, refetches every 5 s of `meetings` / `meeting_parts`, the route remounting). Rejoin after a
   final disconnect is the only new connection.
7. **Screen share stopped by the system** (iPhone Control Center "Stop broadcast", Android notification): the screen
   button must turn off. Listen to `RoomEvent.LocalTrackUnpublished` and the local screen track's `ended` event and
   update the state; do not compute `sharing` only at render time from a ref.

## UI text

New strings through i18next: English keys, Arabic values in `src/portal/lib/i18n.ts` (add them next to the existing
meeting strings; simple standard Arabic, no colloquial words). For example "Reconnecting…" = «جارٍ إعادة الاتصال…»,
"You were removed from the meeting" = «تمت إزالتك من الاجتماع», "Return to the meeting" already exists. Check with
`python scripts/check-strings.py` (must say 0 missing). No emoji; icons through `<Icon name="…">` (names in
`src/ui/iconset.ts`; if you need a new lucide icon, run `python scripts/gen-icons.py` after using it).

## Done means

- `npx tsc --noEmit` passes and `npx eslint src` has 0 errors.
- Commits on `master`. Final message: changed files, what each change does, what you could not test (you cannot run
  the app on a phone here).
