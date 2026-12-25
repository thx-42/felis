import { cn } from "../lib/cn.ts";

// A short choice; any other emoji is typed in the field under it.
const emojis =
  "🏠 💼 🚀 🎨 🎮 🎵 📚 🔬 💻 🛠️ 📈 💰 🛒 🍳 🌱 ✈️ 🏖️ ⚽ 🏋️ 📷 🎬 ✏️ 🎓 🏥 🐱 🐶 🦊 🐝 🌍 🔥 ⭐ 💡 🧠 🤖 👾 🎯 🧩 🪐 🌙 ❤️".split(
    " ",
  );

export function EmojiChoice({
  value,
  onChange,
}: {
  value: string;
  onChange: (emoji: string) => void;
}) {
  return (
    <div className="grid grid-cols-10 gap-[5px]">
      {emojis.map((emoji) => (
        <button
          key={emoji}
          type="button"
          aria-pressed={emoji === value}
          onClick={() => onChange(emoji)}
          className={cn(
            "grid aspect-square place-items-center rounded-sm text-2xl hover:bg-hover",
            emoji === value &&
              "bg-hover shadow-[inset_0_0_0_1.5px_var(--accent)]",
          )}
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}
