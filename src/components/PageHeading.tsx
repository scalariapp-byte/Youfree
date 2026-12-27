import type { ReactNode } from 'react'

type Scene = 'music' | 'library' | 'subscriptions' | 'trending'

/** Petites affiches vectorielles, sans requête réseau. */
function Artwork({ scene }: { scene: Scene }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 160 120" className="heading-art">
      {scene === 'music' && <>
        <circle cx="92" cy="72" r="63" fill="#14142b" />
        {[30,36,43,50,56].map(r => <circle key={r} cx="92" cy="72" r={r} fill="none" stroke="#514969" />)}
        <path d="M92 72 46 29Q63 13 83 10ZM92 72l46 43-34 19Z" fill="#ecdfff" opacity=".16" />
        <circle cx="92" cy="72" r="24" fill="#ffae80" />
        <circle cx="92" cy="72" r="6" fill="#241933" />
        <path d="M157 12h-17l-15 58-12 9" stroke="#fff1cd" strokeWidth="5" fill="none" strokeLinejoin="round" />
        <path d="m122 68-15 11 8 10 14-13Z" fill="#d4b8ff" />
      </>}
      {scene === 'library' && <>
        {['#ffac72','#f7e6bd','#65dcbb'].map((color,i) =>
          <g key={color} transform={`rotate(${i * 17 - 21} 92 116)`}>
            <rect x="57" y={18 + i * 7} width="76" height="112" rx="10" fill={color} stroke="#123735" strokeWidth="3" />
            <circle cx="87" cy="62" r="12" fill="#fff3cd" />
            <path d="M59 96 87 76l11 9 19-28 14 17v48H59Z" fill="#126258" />
            <path d="M59 116 96 94l9 5 26-13v38H59Z" fill="#153d3e" />
          </g>)}
      </>}
      {scene === 'subscriptions' && <>
        {[47,28,10].map((y,i) => <g key={y} transform={`translate(${i * 25 + 9} ${y})`}>
          <rect width="91" height="63" rx="14" fill={['#f5ba88','#94d5e6','#fff0cd'][i]} stroke="#1b374a" strokeWidth="3"/>
          <path d="M38 17v29l23-15Z" fill="#1b374a"/>
        </g>)}
      </>}
      {scene === 'trending' && <>
        <circle cx="102" cy="67" r="53" fill="#ffb16b" />
        <path d="M0 120 62 62l21 24 40-48 38 60v22Z" fill="#a44542"/>
        <path d="m28 120 60-33 12 7 60-40v66Z" fill="#542f40"/>
        <path d="m18 94 43-52 23 19 44-48m-26 1 27-2-2 27" fill="none" stroke="#fff3d4" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round"/>
      </>}
    </svg>
  )
}

export function PageHeading({ scene, title, detail, action }: {
  scene: Scene
  title: string
  detail: string
  action?: ReactNode
}) {
  return (
    <header className={`page-heading scene-${scene}`}>
      <Artwork scene={scene} />
      <div><h1>{title}</h1><p>{detail}</p></div>
      {action}
    </header>
  )
}
