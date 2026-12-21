import { useState } from 'react'

// YouTube n'accepte que du texte dans les commentaires (pas d'image ni de GIF) : on propose les emojis.
const GROUPS: [string, string][] = [
  ['😀', '😀 😂 🤣 😊 😍 🥰 😘 😎 🤩 🥳 😇 🙂 😉 😋 😜 🤪 🤔 🤨 😐 😏 😬 🙄 😮 😱 😳 🥺 😢 😭 😤 😡 🤯 😴 🤤 🤗 🫡 🫠 💀 👻 🤡'],
  ['👍', '👍 👎 👏 🙌 🙏 💪 👀 👋 🤝 ✌️ 🤞 🫶 👌 🤙 ☝️ 👆 👇 👉 👈 🖐️'],
  ['❤️', '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 💯 💥 🔥 ✨ ⭐ 🌟 💫 🎉 🎊 🏆 🥇 👑 💎'],
  ['🎵', '🎵 🎶 🎤 🎧 🎸 🎹 🥁 🎮 ⚽ 🏀 🎬 📸 🍕 🍔 🍟 🍿 ☕ 🍰 🌍 🚀 ⚡ 🌈'],
]

/** Bouton 😀 : choisir un emoji à ajouter au commentaire. */
export function EmojiButton({ onPick }: { onPick: (e: string) => void }) {
  const [open, setOpen] = useState(false)
  const [g, setG] = useState(0)
  return (
    <span className="emoji-wrap">
      <button type="button" className="icon-btn small emoji-btn" onClick={() => setOpen(!open)} aria-label="Emojis">
        😀
      </button>
      {open && (
        <div className="emoji-pop" role="dialog">
          <div className="emoji-tabs">
            {GROUPS.map(([icon], i) => (
              <button type="button" key={icon} className={g === i ? 'on' : ''} onClick={() => setG(i)}>
                {icon}
              </button>
            ))}
            <small>Les GIF ne sont pas acceptés par YouTube</small>
          </div>
          <div className="emoji-grid">
            {GROUPS[g][1].split(' ').map((e) => (
              <button type="button" key={e} onClick={() => onPick(e)}>
                {e}
              </button>
            ))}
          </div>
        </div>
      )}
    </span>
  )
}
