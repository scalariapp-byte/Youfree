/** Un seul essai de secours, même si le téléphone reste hors ligne. */
export function ShortThumbnail({ id, thumbnail }: { id: string; thumbnail?: string }) {
  const fallback = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
  return (
    <img
      src={thumbnail || fallback}
      alt=""
      loading="lazy"
      onError={({ currentTarget }) => {
        if (currentTarget.src !== fallback) currentTarget.src = fallback
      }}
    />
  )
}
