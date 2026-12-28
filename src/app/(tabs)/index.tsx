import { openPath } from '../../ui/nav';
import { useJoin } from '../../features/meetings/useJoin';
import { WorkStart } from '../../features/home/WorkStart';
import { LiveMeetingBar } from '../../features/meetings/LiveMeetingBar';
import { AttendanceQuickCard, useAttendanceToday } from '../../features/staff/AttendanceQuick';
import { LatestPosts } from '../../features/posts/Pages';
import { AnnouncementCard, type Announcement } from '../../features/team/announcements';
import { useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Screen } from '../../ui/Screen';
import { Avatar, Button, Card, Empty, HeaderButton, IconBox, Progress, Row, Section, Txt } from '../../ui/primitives';
import { ListRow } from '../../ui/controls';
import { SwipeTabs } from '../../ui/SwipeTabs';
import { useTheme } from '../../theme/ThemeProvider';
import { font, radius } from '../../theme/tokens';
import { usePrefs } from '../../state/prefs';
import { HomeActions, PayoutNotice, UpcomingDates } from '../../features/home/Overview';
import { MyDashboard } from '../../features/home/MyDashboard';
import { MonthToPay } from '../../features/home/MonthToPay';
import { EmployeesMonth, ProductsByMonth, ProductsPerMerchant, SalesTotals, Totals } from '../../features/home/TeamNumbers';
import { useHome } from '../../features/home/data';
import { useMissedCalls } from '../../features/calls/missed';
import { setLanguage } from '../../features/settings/LanguageSwitch';
import { StoriesStrip } from '../../features/chats/StoriesStrip';
import { MailRow } from '../../features/mail/MailRow';
import { useMailboxes, useMessages } from '../../features/mail/data';
import { dateText, money } from '../../portal/lib/domain';
import { useProfilePhoto } from '../../portal/lib/media-store';
import { workTime } from '../../portal/lib/work-activity';
import { useOpenNotification } from '../../features/notifications/data';
import { noteBody } from '../../features/notifications/open';

const go = (href: string) => openPath(href);

export default function Home() {
  const { t, i18n } = useTranslation();
  const { c, dark } = useTheme();
  const setTheme = usePrefs((s) => s.setTheme);
  const h = useHome();
  const join = useJoin(h.nextMeeting);
  const photo = useProfilePhoto(h.profile?.avatar_path);
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const lang = i18n.language;
  const egp = (n: unknown) => money(Number(n) || 0, 'EGP', lang);
  const first = (h.profile?.full_name ?? '').split(/\s+/)[0];
  const hour = new Date().getHours();

  // Cards that slide sideways on the red header: the same items as the website home.
  type HCard = { label: string; value: string; sub: string; progress?: number; link: string; to: string; node?: React.ReactNode };
  const attendanceLeft = useAttendanceToday();
  // Take attendance: three people at a time, a tap marks present (only while someone is left).
  const attendanceCard: HCard[] = attendanceLeft.length ? [{ label: 'attendance', value: '', sub: '', link: '', to: '', node: <AttendanceQuickCard people={attendanceLeft} /> }] : [];
  // The target is not here: it has its own card in the dashboard below.
  const cards: HCard[] = h.admin ? [
    ...attendanceCard,
    { label: t('home.workStart'), value: t('home.ofN', { a: h.starts.length, b: h.activeStaff.length }), sub: h.firstStart ? t('home.firstStart', { time: workTime(h.firstStart, lang) }) : t('home.noneStarted'), progress: h.activeStaff.length ? (h.starts.length / h.activeStaff.length) * 100 : 0, link: '', to: '' },
    ...(h.unfixedPay ? [{ label: t('Pay salaries'), value: t('home.countSalaries', { count: h.unfixedPay }), sub: t('home.notFixed'), link: t('home.review'), to: `/pay-run?tab=salaries&cycle=${h.prev?.id ?? ''}` }] : []),
    ...(h.unfixedReward || h.waitingReview ? [{ label: t('home.merchantsTarget'), value: t('home.countMerchants', { count: h.waitingReview || h.unfixedReward }), sub: t('home.waitingTargetReview'), link: t('home.review'), to: h.waitingReview ? '/pay-run?tab=rewards&view=merchants' : `/pay-run?tab=rewards&cycle=${h.prev?.id ?? ''}` }] : []),
  ] : [
    { label: t('home.todayList'), value: t('home.ofN', { a: h.workedFromList, b: h.todayList.length }), sub: t('home.workedLeft', { a: h.workedFromList, b: Math.max(0, h.todayList.length - h.workedFromList) }), progress: h.todayList.length ? (h.workedFromList / h.todayList.length) * 100 : 0, link: t('home.openList'), to: '/merchants' },
    ...(h.hasPay ? [{ label: t('home.myEarnings'), value: egp(h.payroll?.amount ?? h.payroll?.net ?? 0), sub: h.cycle ? t('home.paidOn', { date: dateText(h.cycle.salary_due_on, lang) }) : '', link: t('home.details'), to: '/my-earnings' }] : []),
    ...(h.myTraining ? [{ label: t('home.training'), value: dateText(h.myTraining.ends_on, lang), sub: t(h.myTraining.paid ? 'home.paidTrainingUntil' : 'home.unpaidTrainingUntil', { date: dateText(h.myTraining.ends_on, lang) }), link: t('home.details'), to: '/my-earnings' }] : []),
  ];
  const cardW = width - 32;
  // Six things share this row. Very small phones leave the theme button to the settings.
  const tiny = width < 350, logoH = width < 385 ? 72 : 88;
  const missed = useMissedCalls(h.profile?.id ?? '').length;

  const top = (
    <View>
      <Row gap={tiny || width < 385 ? 5 : 7} style={{ minHeight: 48 }}>
        <HeaderButton icon="menu" label={t('common.menu')} onPress={() => go('/menu')} />
        <Image source={require('../../../assets/brand/hug-logo.webp')} style={{ height: logoH, width: logoH * 1.056 }} contentFit="contain" />
        <View style={{ flex: 1 }} />
        <HeaderButton icon="phone" label={missed ? `${t('Calls')}. ${t('calls.missedCount', { count: missed })}` : t('Calls')} count={missed} onPress={() => go('/calls')} />
        <HeaderButton icon="languages" label={t('common.language')} onPress={() => setLanguage(lang === 'ar' ? 'en' : 'ar', (l) => i18n.changeLanguage(l))} />
        {tiny ? null : <HeaderButton icon={dark ? 'sun' : 'moon'} label={t('common.theme')} onPress={() => setTheme(dark ? 'light' : 'dark')} />}
        <HeaderButton icon="bell" label={t('common.notifications')} dot={h.unread > 0} onPress={() => go('/notifications')} />
      </Row>
      <LiveMeetingBar />
    </View>
  );
  const hero = (
    <View>
      <View><StoriesStrip /></View>
      <Row style={{ marginTop: 12, justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <Txt v="title" color={c.onHero} style={{ fontSize: 24, lineHeight: 32 }}>{t(hour < 12 ? 'home.morning' : 'home.evening', { name: first })}</Txt>
          <Txt v="small" color={c.onHeroMuted}>{[dateText(h.day, lang), h.admin ? t(h.profile?.role === 'administrator' ? 'Administrator' : 'Team leader') : h.profile?.job_title].filter(Boolean).join(' · ')}</Txt>
        </View>
        <Pressable onPress={() => router.navigate('/(tabs)/account' as Href)}><Avatar uri={photo} name={h.profile?.full_name} size={54} ring={c.accent} /></Pressable>
      </Row>
      <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ marginTop: 12, marginHorizontal: -16 }}
        onMomentumScrollEnd={(e) => setPage(Math.round(Math.abs(e.nativeEvent.contentOffset.x) / width))}>
        {cards.map((k) => (
          <View key={k.label} style={{ width, paddingHorizontal: 16 }}>
            <View style={{ flex: 1, width: cardW, backgroundColor: k.node ? (dark ? c.heroTrack : c.blueSoft) : c.onHeroSoft, borderRadius: 22, padding: 16, gap: 6 }}>
              {k.node ? k.node : <>
              <Txt v="small" color={c.onHeroMuted} style={{ fontFamily: font.bold }}>{k.label}</Txt>
              <Txt v="number" color={c.onHero}>{k.value}</Txt>
              {k.sub ? <Txt v="small" color={c.onHero}>{k.sub}</Txt> : null}
              {k.progress != null ? <Progress value={k.progress} onHero /> : null}
              {k.link ? <Pressable onPress={() => go(k.to)} style={{ alignSelf: 'flex-start', paddingVertical: 4 }}><Txt v="small" color={c.onHero} style={{ fontFamily: font.heavy, textDecorationLine: 'underline' }}>{k.link}</Txt></Pressable> : null}
              </>}
            </View>
          </View>
        ))}
      </ScrollView>
      {cards.length > 1 ? <Row gap={6} style={{ justifyContent: 'center', marginTop: 8 }}>{cards.map((k, i) => <View key={k.label} style={{ width: i === page ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: i === page ? c.accent : c.heroTrack }} />)}</Row> : null}
    </View>
  );

  return (
    <Screen top={top} hero={hero} tabbed loading={h.loading} onRefresh={() => void h.refetch()} refreshing={h.refreshing}>
      {h.admin ? <HomeActions onAnnounced={() => void h.refetch()} /> : null}
      <PayoutNotice />
      {h.profile?.role === 'administrator' ? <SalesTotals /> : null}
      {h.admin ? <><Totals /><WorkStart /></> : <MyDashboard h={h} />}
      {h.nextMeeting ? (
        <Card onPress={() => go(`/meetings/${h.nextMeeting!.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <IconBox name="video" tone="blue" />
          <View style={{ flex: 1 }}>
            <Txt v="bodyBold" lines={1}>{h.nextMeeting.title}</Txt>
            <Txt v="xs" color={c.inkMuted}>{h.nextMeeting.status === 'live' ? t('home.liveNow') : h.nextMeeting.status === 'on_hold' ? t('On hold: join to open it again') : dateText(h.nextMeeting.starts_at, lang, true)} · {t('home.minutes', { n: h.nextMeeting.duration_minutes })}</Txt>
          </View>
          {join.wait ? <Txt v="xs">{join.wait}</Txt> : join.allowed ? <Button small kind="blue" title={join.silent ? t('Join silently') : t('home.join')} onPress={() => go(`/meetings/${h.nextMeeting!.id}/room`)} /> : null}
        </Card>
      ) : null}
      {h.profile?.role === 'administrator' ? <MonthToPay /> : <UpcomingDates h={h} />}
      {h.admin ? <><ProductsPerMerchant /><ProductsByMonth day={h.day} /><EmployeesMonth day={h.day} /></> : null}
      <LatestPosts />
      <SwipeTabs items={[
        { key: 'work', label: t('home.work'), render: () => <WorkTab h={h} /> },
        { key: 'mail', label: t('home.mail'), render: () => <MailTabHome /> },
      ]} />
    </Screen>
  );
}

function WorkTab({ h }: { h: ReturnType<typeof useHome> }) {
  const openNotification = useOpenNotification();
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const next = h.upcoming[0];
  const a = h.announcement;
  const appointments = (
    <>
      {next ? (
        <>
          <Section title={t('home.nextStep')} />
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }} onPress={() => go(`/merchants/${next.business_id}`)}>
            <IconBox name={next.kind === 'meeting' ? 'video' : 'phone'} tone={next.kind === 'meeting' ? 'blue' : 'brand'} />
            <View style={{ flex: 1 }}><Txt v="bodyBold" lines={1}>{h.nameOf(next.business_id) || t('Merchant')}</Txt><Txt v="xs" color={c.inkMuted}>{t(next.kind === 'meeting' ? 'Meeting' : 'Call')} · {dateText(next.starts_at, i18n.language, true)}</Txt></View>
          </Card>
        </>
      ) : null}
      <Section title={t('Upcoming appointments')} action={t('All')} onAction={() => go('/calendar')} />
      <Card tight>
        {h.upcoming.length ? h.upcoming.slice(0, 4).map((ap) => (
          <ListRow key={ap.id} leading={<IconBox name={ap.kind === 'meeting' ? 'video' : 'phone'} tone={ap.kind === 'meeting' ? 'blue' : 'brand'} size={38} />}
            title={h.nameOf(ap.business_id) || t('Merchant')} sub={`${t(ap.kind === 'meeting' ? 'Meeting' : 'Call')} · ${dateText(ap.starts_at, i18n.language, true)}`} onPress={() => go(`/merchants/${ap.business_id}`)} />
        )) : <Empty icon="calendar" title={t('home.noAppointments')} />}
      </Card>
    </>
  );
  const shortcuts = (
    <>
      <Section title={t('home.shortcuts')} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {(h.admin ? [
          ['message-circle', t('home.chat'), '/chats'], ['store', t('Merchants'), '/merchants'],
          ['star', t('Daily rating'), '/ratings'], ['calendar-check', t('Attendance'), '/attendance'],
        ] : [
          ['calendar', t('Calendar'), '/calendar'], ['wallet', t('home.myEarnings'), '/my-earnings'],
          ['calendar-check', t('Attendance'), '/attendance'], ['file-text', t('home.myRequests'), '/approvals'],
        ]).map(([icon, label, to]) => (
          <Pressable key={to} accessibilityRole="button" onPress={() => go(to)} style={{ width: '48%', flexGrow: 1, backgroundColor: c.card, borderRadius: radius.quick, padding: 14, gap: 8, alignItems: 'center' }}>
            <IconBox name={icon} size={40} />
            <Txt v="bodyBold" center>{label}</Txt>
          </Pressable>
        ))}
      </View>
    </>
  );
  return (
    <>
      {a ? <AnnouncementCard card={a as Announcement} compact onPress={() => go(`/announcements/${a.id}`)} /> : null}
      {h.admin ? <>{shortcuts}{appointments}</> : <>
        {appointments}
        <Section title={t('Latest notifications')} action={t('All')} onAction={() => go('/notifications')} />
        <Card tight>
          {h.notes.length ? h.notes.slice(0, 3).map((n) => (
            <ListRow key={n.id} leading={<IconBox name="bell" tone={n.read_at ? 'gray' : 'brand'} size={38} />} title={t(String(n.title))}
              sub={noteBody(n) || dateText(n.created_at, i18n.language, true)} onPress={() => openNotification(n)} />
          )) : <Empty icon="bell" title={t('No notifications yet')} />}
        </Card>
        {shortcuts}
      </>}
    </>
  );
}

function MailTabHome() {
  const { t } = useTranslation();
  const boxes = useMailboxes();
  const inbox = boxes.data?.find((b) => b.role === 'inbox');
  const msgs = useMessages({ mailboxId: inbox?.id });
  const items = msgs.data?.pages[0]?.items.slice(0, 6) ?? [];
  return (
    <>
      <Row style={{ justifyContent: 'space-between' }}>
        <Section title={t('home.latestMail')} />
        <Button small icon="pen-line" title={t('mail.compose')} onPress={() => go('/mail/compose')} />
      </Row>
      <Card tight style={{ overflow: 'hidden' }}>
        {items.length ? items.map((m) => <MailRow key={m.id} m={m} onPress={() => router.push({ pathname: '/mail/[id]', params: { id: m.id } })} />)
          : <Empty icon="inbox" title={msgs.isLoading ? t('Loading') : t('mail.empty')} />}
      </Card>
      <Button kind="ghost" title={t('home.openMail')} onPress={() => router.navigate('/(tabs)/mail')} />
    </>
  );
}
