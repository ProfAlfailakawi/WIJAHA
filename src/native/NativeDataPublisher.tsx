import { useEffect } from 'react';
import { useAuth } from '../lib/auth-client';
import { useI18n } from '../lib/i18n';
import { buildNativeData, publishNativeData, registerNativeAuth } from './nativeData';

/** ينشر لقطة القراءة للشاشات الأصلية (لا يرسل شيئًا ولا يعرض شيئًا). انظر nativeData.ts. */
export function NativeDataPublisher() {
  const { state, getBearerHeaders } = useAuth();
  const { locale } = useI18n();

  useEffect(() => {
    registerNativeAuth(getBearerHeaders);
  }, [getBearerHeaders]);

  const uid = state.actor?.uid;
  const recent = JSON.stringify(state.recentProjects ?? []);
  useEffect(() => {
    publishNativeData(
      buildNativeData({ actorUid: uid, authenticated: state.authenticated, locale, recentProjects: state.recentProjects }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, state.authenticated, locale, recent]);

  return null;
}
