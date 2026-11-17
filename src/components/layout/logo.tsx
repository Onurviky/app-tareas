/** Logo de la app (hexágono con tilde). El mismo dibujo se usa como favicon: src/app/icon.svg */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden focusable="false">
      <path
        d="M32 9l20 11.5v23L32 55 12 43.5v-23z"
        fill="#1F6FE5"
        stroke="#1F6FE5"
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <path
        d="M22.5 33l6.5 6.5 13-14"
        fill="none"
        stroke="#fff"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
