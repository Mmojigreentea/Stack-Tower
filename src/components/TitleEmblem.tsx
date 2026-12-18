export function TitleEmblem() {
  return (
    <svg
      width="44"
      height="44"
      viewBox="0 0 44 44"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="drop-shadow-[0_4px_12px_rgba(15,23,42,0.22)]"
    >
      {/* Bottom isometric tier */}
      <path d="M22 28L6 20L22 12L38 20L22 28Z" fill="#FFFFFF" fillOpacity="0.45" />
      <path d="M6 20V26L22 34V28L6 20Z" fill="#FFFFFF" fillOpacity="0.28" />
      <path d="M38 20V26L22 34V28L38 20Z" fill="#FFFFFF" fillOpacity="0.62" />
      {/* Middle isometric tier */}
      <path d="M22 22L8.5 15.25L22 8.5L35.5 15.25L22 22Z" fill="#FFFFFF" fillOpacity="0.72" />
      <path d="M8.5 15.25V20.5L22 27.25V22L8.5 15.25Z" fill="#FFFFFF" fillOpacity="0.5" />
      <path d="M35.5 15.25V20.5L22 27.25V22L35.5 15.25Z" fill="#FFFFFF" fillOpacity="0.82" />
      {/* Top sunlit isometric tier (slightly offset like a sliding slab) */}
      <path d="M22 16L11.5 10.75L22 5.5L32.5 10.75L22 16Z" fill="#FFFFFF" />
      <path d="M11.5 10.75V15L22 20.25V16L11.5 10.75Z" fill="#FFFFFF" fillOpacity="0.72" />
      <path d="M32.5 10.75V15L22 20.25V16L32.5 10.75Z" fill="#FFFFFF" fillOpacity="0.92" />
      {/* Precision corner glint */}
      <path
        d="M36 6L37 8.5L39.5 9.5L37 10.5L36 13L35 10.5L32.5 9.5L35 8.5L36 6Z"
        fill="#FFFFFF"
        fillOpacity="0.95"
      />
    </svg>
  );
}
