export function Logo({
  size = 36,
  alt = "Logo Sekolah Satya Catur Indonesia",
  className = "",
}: {
  size?: number;
  alt?: string;
  className?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/ssci-logo.png"
      alt={alt}
      width={size}
      height={size}
      className={`shrink-0 object-contain ${className}`.trim()}
    />
  );
}
