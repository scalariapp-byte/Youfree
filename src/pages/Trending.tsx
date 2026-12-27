import { PageHeading } from '../components/PageHeading'
import { VideoCard, VideoGrid, Skeletons, ShortsShelf } from '../components/VideoCard'
import { ErrorBox } from '../components/ErrorBox'
import { Infinite } from '../components/Infinite'
import { useAsync } from '../lib/useAsync'
import { onlyLang } from '../lib/i18n'
import { useSettings, useBlocked } from '../lib/storage'
import { usePages } from '../lib/usePages'
import { getTrending, splitShorts } from '../lib/youtube'

export function Trending() {
  const cat: string | undefined = undefined
  const settings = useSettings()
  const blocked = useBlocked()
  const res = useAsync(() => {
    return getTrending(cat)
  }, [cat, settings.region, blocked.length], `tend:${settings.lang}:${settings.region}`)

  const { videos, next, more } = usePages(`${settings.lang}:${settings.region}:${blocked.length}`, res.data, (n) => getTrending(cat, n))
  const split = splitShorts(onlyLang(videos, settings.lang))

  return (
    <div className="page">
      <PageHeading scene="trending" title="Tendances" detail="Les vidéos de la semaine" />
      {res.error ? (
        <ErrorBox error={res.error} />
      ) : !res.data ? (
        <Skeletons />
      ) : (
        <>
          {settings.showShorts && <ShortsShelf shorts={split.shorts} />}
          <VideoGrid>
            {split.videos.map((v) => (
              <VideoCard key={v.id} video={v} />
            ))}
          </VideoGrid>
          <Infinite key={settings.lang + settings.region} hasMore={!!next} onMore={more} />
        </>
      )}
    </div>
  )
}
