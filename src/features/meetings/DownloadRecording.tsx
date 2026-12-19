import { useState } from 'react';
import { Linking } from 'react-native';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../portal/lib/api';
import { meetingRecordingLink } from '../../portal/lib/media-store';
import { toast } from '../../ui/Overlays';
import { Button } from '../../ui/primitives';

/** "Download recording": opens a short signed link that saves the final recording as a file. */
export function DownloadRecording({ meetingId, title, style }: { meetingId: string; title: string; style?: object }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  return (
    <Button kind="soft" icon="download" title={t('Download recording')} disabled={busy} style={style} onPress={() => {
      setBusy(true);
      meetingRecordingLink(meetingId, title).then((url) => Linking.openURL(url)).catch((e) => toast(errorText(e))).finally(() => setBusy(false));
    }} />
  );
}
