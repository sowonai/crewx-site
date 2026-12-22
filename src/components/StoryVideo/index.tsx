import React, {useEffect, useRef, useState} from 'react';
import useBaseUrl from '@docusaurus/useBaseUrl';
import useBrokenLinks from '@docusaurus/useBrokenLinks';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import styles from './styles.module.css';

/**
 * The CrewX intro video ("Meet CrewX — The Group Trip") on YouTube.
 *
 * Only the poster image is loaded with the page. YouTube's player is fetched
 * when the visitor presses play, so the page stays fast and nothing is sent to
 * YouTube before that.
 *
 * To show a different video on the Korean site (e.g. an unlisted Korean dub),
 * change the `ko` entry below. Nothing else needs to change.
 */
type StoryVideoInfo = {
  id: string;
  title: string;
  poster: string;
  /** m:ss, shown on the poster. */
  length: string;
};

const GROUP_TRIP_EN: StoryVideoInfo = {
  id: 'bZY4n1fqCuI',
  title: 'Meet CrewX — The Group Trip',
  poster: '/img/video/meet-crewx-the-group-trip.jpg',
  length: '1:14',
};

export const STORY_VIDEOS: Record<'en' | 'ko', StoryVideoInfo> = {
  en: GROUP_TRIP_EN,
  ko: GROUP_TRIP_EN,
};

/** Facts for search engines (schema.org VideoObject). Matches the public YouTube page. */
export const STORY_VIDEO_META = {
  description:
    'CrewX is an AI workspace by SowonLabs where you can build apps with your AI and share them with friends. Max always ends up planning the whole trip. This time, he builds a CrewX App to help.',
  uploadDate: '2026-12-21T20:10:23-08:00',
  duration: 'PT1M14S',
};

/** Fired by "Watch the story" buttons elsewhere on the page to start the video. */
export const PLAY_STORY_EVENT = 'crewx:play-story';

const LABELS = {
  en: {play: 'Play video', sound: 'Sound on', youtube: 'Watch on YouTube'},
  ko: {play: '영상 재생', sound: '소리 있음', youtube: 'YouTube에서 보기'},
};

export function storyVideoWatchUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${id}`;
}

export default function StoryVideo({id: anchorId}: {id?: string}): React.ReactElement {
  const {i18n} = useDocusaurusContext();
  const locale = i18n.currentLocale === 'ko' ? 'ko' : 'en';
  const video = STORY_VIDEOS[locale];
  const label = LABELS[locale];
  const poster = useBaseUrl(video.poster);
  // Lets the build's link checker know this anchor exists (e.g. /#story-video from /download).
  const brokenLinks = useBrokenLinks();
  if (anchorId) brokenLinks.collectAnchor(anchorId);
  const [playing, setPlaying] = useState(false);
  const reported = useRef(false);

  const play = () => {
    setPlaying(true);
    if (!reported.current) {
      reported.current = true;
      const gtag = (window as Window & {gtag?: (...args: unknown[]) => void}).gtag;
      gtag?.('event', 'story_video_play', {video_id: video.id, video_title: video.title});
    }
  };

  useEffect(() => {
    window.addEventListener(PLAY_STORY_EVENT, play);
    return () => window.removeEventListener(PLAY_STORY_EVENT, play);
    // `play` only touches state setters and a ref, so one listener is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className={styles.block} id={anchorId}>
      <div className={styles.frame}>
        {playing ? (
          <iframe
            className={styles.player}
            src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&rel=0`}
            title={video.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        ) : (
          <button type="button" className={styles.poster} onClick={play} aria-label={`${label.play}: ${video.title}`}>
            <img src={poster} alt={video.title} width={1280} height={720} loading="lazy" decoding="async" />
            <span className={styles.playBtn} aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 5.5v13a1 1 0 0 0 1.52.85l10.5-6.5a1 1 0 0 0 0-1.7L9.52 4.65A1 1 0 0 0 8 5.5Z" />
              </svg>
            </span>
            <span className={styles.chip} aria-hidden="true">
              {video.length} · {label.sound}
            </span>
          </button>
        )}
      </div>
      <p className={styles.caption}>
        {video.title} ·{' '}
        <a href={storyVideoWatchUrl(video.id)} target="_blank" rel="noopener noreferrer">
          {`${label.youtube}\u00a0↗`}
        </a>
      </p>
    </div>
  );
}
