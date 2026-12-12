# Etsawaa Team app: build progress

Owner instruction (2026-12-12, before sleeping ~12h): build ALL phases to the end, do not ask, no test
builds in between. At the end deliver the signed APK and the iPhone IPA. Resume by yourself after any limit.

Reference copies (read these, they survive reboots): reference/portal-src (Hug portal main @c12dc60),
reference/proto (approved prototype p1..p7), reference/mail-app (webmail). Sources: shared notes `team-app-build-plan.md`, `team-app-pages-detailed.md`; approved prototype in
scratchpad `proto/` (p2..p7.js hold every screen, sheet and popup to copy).

## Phases
- [x] 0 Foundation: theme, ui kit, skeleton, api clients, session, shell, app name by phone language, signing
- [x] 1 Sign-in (welcome, mail login, Hug login prefilled, 2FA popup, setup MFA, signed-in animation, forgot/reset)
- [x] 2 Home (work/mail tabs, notices, admin shortcuts, meeting card) + Mail (list, read, compose, folders, settings)
- [x] 3 Merchants (list, status boxes, filters, detail, add/edit), shipping, packaging, calendar
- [x] 4 Chats (list, archive, conversation, reply/long-press, E2EE) + stories
- [x] 5 Profile and team
- [x] 6 Meetings (LiveKit)
- [x] 7 Staff self-service (menu pages)
- [x] 8 Admin pages (dashboard, workspace, staff, announcements, settings)
- [ ] 9 Finish: tsc + lint clean, release APK (scripts/build-android.ps1), iOS IPA via GitHub Actions, publish

## Log
- 2026-12-12: phase 0 done; tsc and lint pass; first gradle release build started to check native setup.
- phase 1 done (src/app/(auth), features/auth). Gradle trial build was killed for low RAM: at the end build with --max-workers=2 and -Xmx2g.
- Phase 2 in progress. DONE: mail data (src/features/mail/data.ts, api/mail.ts), inbox tab with folders/search/select/swipe/undo + groups sheet, read (src/app/mail/[id].tsx), compose, mail settings, DateField, LanguageSwitch. Portal libs ported to src/portal (lib + features api; chats api removed until phase 4).
  NEXT: run tsc; add the mail.* strings to src/i18n/strings/app.ts (keys used in mail screens: mail.inbox.. mail.signOutBody etc; grep "t('mail." ); then Home (design 11, real data: cycles, notifications, team_announcement_latest, appointments, meetings, HomePay alerts) and the notifications page; StoriesStrip comes in phase 4.
- ROUTES: app paths mirror the portal paths exactly (so notification hrefs open directly): /merchants(tab) /merchants/[id] /shipping[/id] /packaging[/id] /calendar /attendance /performance /approvals /my-earnings /dashboard /workspace(+/filters,/filters/[id],/filters/new,/employees/[id],/activity,/schedule,/days) /employees /employee/[id] /people/[id] /teams /ratings /stars /payroll /advances /pay-run /reward-run /expenses /subscriptions /finance /reports /meetings /meetings/[id] /meetings/[id]/room /meetings/all /users /settings /audit /events /events/[id] /announcements/[id] /photos/[id] /profile /chats(tab) /chats/[id] /notifications /menu /search /app-settings.
- Phase 2 done: home (features/home/data.ts), notifications, menu, mail. Strings per area in src/i18n/strings/*.ts; run `python scripts/check-strings.py` (must be 0 missing) and `python scripts/gen-icons.py` before tsc at the end.
- TODO later: SiteLinkGate + OutcomeGate (App.tsx 815+) as locked popups in (tabs)/_layout; StoriesStrip real (phase 4).
- Phase 3 done: src/features/business/{ListScreen,BusinessForm,Compare,Detail,Media}.tsx; routes (tabs)/merchants, shipping/, packaging/, merchants|shipping|packaging/[id]; calendar.tsx; search.tsx; features/gates/Gates.tsx (OutcomeGate + SiteLinkGate in (tabs)/_layout); ui/RecordForm.tsx = FormSheet (field list -> sheet). Added expo-audio, expo-image-manipulator, date-fns-tz. Strings in strings/merchants.ts.
- Phase 4 done: src/features/chats/{crypto (noble, interop-tested vs portal WebCrypto: OK), api, live, parts, Conversation, StoriesStrip, StartChat}; routes (tabs)/chats, chats/[id]/index, chats/[id]/info, chat-privacy. useChatUnread mounted in (tabs)/_layout (badges chats + mail inbox). Added @noble/curves|hashes|ciphers, expo-video.
- Phase 5 done: src/features/profile/{PersonPage (cover/avatar change, stats, SwipeTabs from profileTabs), parts (stars/level, payout methods, details, training, security, identity docs, notification prefs, my rating), notify-events}; src/features/team/{parts (MediaGrid, ReactionBar, CommentList/Box, PhotoView), events (NewEvent, UploadMedia, EventFeedCard), EventPage (+PhotoRedirect), announcements (card, page, admin form on Home)}; routes (tabs)/account = my profile, people/index + people/[id], employee/[id], events/index -> profile events, events/[id], photos/[id], announcements/[id], profile, app-settings. Strings in strings/profile.ts.
- Phase 6 done: src/features/meetings/{Meetings (list, form, all), MeetingPage (recording, attendance, notes, chat, media, comments), Room (native LiveKit: prejoin, tiles via @livekit/react-native VideoTrack, waiting room admit, host mute/remove, hand, chat, speaker view, pin, end/leave, dropped/resume)}; routes meetings/index, meetings/all, meetings/[id]/index, meetings/[id]/room. registerGlobals() in app/_layout. Added @livekit/react-native(+webrtc, expo plugin), @config-plugins/react-native-webrtc, livekit-client; permission strings in app.json + languages/*.json (iOS UIBackgroundModes audio+voip). Screen share + blur are web-only (not on phones).
- Phase 7 done: ui/data.tsx (Badge, DataCards = website table as cards, CycleNav, shiftDay); features/staff/{Attendance (day view with 4 status buttons + summary grid, record a period, mark all present), Approvals (+AdjustmentSheet), Stars}; features/payout/receipts (ReceiptPick, TransferSheet, PaymentReceipt, StatementReceipt, PayoutSummary); features/advances/Advances (sheet, card, page; Arabic-only like the website); features/payroll/Earnings (EarningsPage for payroll/performance/my-earnings incl. SalaryPanel, PayMode, SalaryForm, CycleAttendance, SalaryHistory, PerformanceBoard). Routes attendance, approvals, stars, payroll, performance, my-earnings, advances. check-strings now also reads double-quoted keys with apostrophes.
- Phase 8 done: features/admin/{Dashboard, People (employees/users/teams, employee detail tabs, switch account + SwitchBackBar), Training, EmployeeNotes, Ratings, PayRun (salaries + rewards + target review), Finance (finance/expenses/subscriptions), AdminPages (reports, settings with all panels, audit, staff-id scan)}; features/workspace/{shared (sales data, DayBar, merchant picker, AssignSheet), Workspace, Pages (filters, filter editor, employee board, schedule, days, activity)}. ui/confirm.tsx (confirmAction/askText + ConfirmHost), ui/RecordForm InlineForm, DataCards selection. All links checked against routes.
  NEXT: phase 9.
