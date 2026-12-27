"use client";

import React from "react";
import { PipoMascot } from "@/components/PipoMascot";
import type { BotAvatarKey } from "@/types/ssci";

interface BotAvatarProps {
  avatarKey: BotAvatarKey;
  accentColor?: string;
  size?: number;
  className?: string;
}

const SKIN_LIGHT = "var(--illust-fde2c8)";
const SKIN_WARM = "var(--illust-f3c6a0)";

export function BotAvatar({
  avatarKey,
  accentColor = "var(--illust-c04954)",
  size = 44,
  className = "",
}: BotAvatarProps) {
  if (avatarKey === "pipo") {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-ssci-border bg-ssci-success-soft ${className}`}
        style={{ width: size, height: size }}
      >
        <PipoMascot mood="happy" size={Math.round(size * 0.9)} />
      </span>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={`shrink-0 rounded-full border border-ssci-border ${className}`}
      aria-hidden="true"
    >
      {/* Background badge */}
      <circle cx="32" cy="32" r="32" fill={accentColor} fillOpacity="0.14" />

      {/* Rey Enigma: Iconic Chessboard Mask */}
      {avatarKey === "enigma" ? (
        <g>
          <path d="M12 62c2-11 10-16 20-16s18 5 20 16" fill="var(--illust-0f172a)" />
          <circle cx="32" cy="27" r="14" fill="var(--illust-ffffff)" stroke="var(--illust-0f172a)" strokeWidth="2.2" />
          {/* Checkered mask pattern */}
          <path d="M22 19h5v5h-5zM32 19h5v5h-5zM27 24h5v5h-5zM37 24h5v5h-5zM22 29h5v5h-5zM32 29h5v5h-5z" fill="var(--illust-0f172a)" />
          <ellipse cx="26.5" cy="26.5" rx="2.5" ry="1.8" fill="var(--illust-14b8a6)" />
          <ellipse cx="37.5" cy="26.5" rx="2.5" ry="1.8" fill="var(--illust-14b8a6)" />
        </g>
      ) : (
        <g>
          {/* Suit / Hoodie Shoulders */}
          <path
            d="M11 63c2-12 10-17 21-17s19 5 21 17"
            fill={
              avatarKey === "magnus"
                ? "var(--illust-0f172a)"
                : avatarKey === "hikaru"
                ? "var(--illust-1d4ed8)"
                : avatarKey === "gotham"
                ? "var(--illust-1e293b)"
                : avatarKey === "irene"
                ? "var(--illust-b91c1c)"
                : avatarKey === "andrea"
                ? "var(--illust-be185d)"
                : avatarKey === "alexandra"
                ? "var(--illust-6d28d9)"
                : avatarKey === "anna"
                ? "var(--illust-d97706)"
                : "var(--illust-334155)"
            }
          />

          {/* Shirt / Collar detail */}
          <path d="M26 47l6 8 6-8" fill="var(--illust-ffffff)" opacity="0.92" />

          {/* Back hair for female streamers/masters */}
          {(avatarKey === "andrea" || avatarKey === "alexandra" || avatarKey === "anna" || avatarKey === "irene") && (
            <path
              d={
                avatarKey === "anna"
                  ? "M16 26c0-10 7-17 16-17s16 7 16 17v16c0 3-4 4-6 2V30H22v14c-2 2-6 1-6-2z"
                  : "M17 26c0-10 7-17 15-17s15 7 15 17v18c-3 2-6 1-7-1V29H24v14c-1 2-4 3-7 1z"
              }
              fill={
                avatarKey === "anna"
                  ? "var(--illust-eab308)"
                  : avatarKey === "irene"
                  ? "var(--illust-1e1b18)"
                  : "var(--illust-3b2314)"
              }
            />
          )}

          {/* Face */}
          <circle
            cx="32"
            cy="28"
            r="12.5"
            fill={avatarKey === "irene" || avatarKey === "hikaru" ? SKIN_WARM : SKIN_LIGHT}
          />

          {/* Top Hair */}
          {avatarKey === "magnus" && (
            <path d="M19.5 26c0-9 5.5-14 13-14 7 0 12 4.5 12 12-3-3-7-4-12-3.5-5 .5-9.5 2-13 5.5z" fill="var(--illust-78512a)" />
          )}
          {avatarKey === "gotham" && (
            <path d="M19 25c0-8.5 6-14 13.5-14s12.5 5 12.5 13c-3-3.5-8-4-13-3.5-5 .5-9.5 2-13 4.5z" fill="var(--illust-291d18)" />
          )}
          {avatarKey === "hikaru" && (
            <path d="M19.5 25c.5-8 6-13 12.5-13s12 5 12.5 13c-3-3-7-4-12.5-4s-9.5 1-12.5 4z" fill="var(--illust-18181b)" />
          )}
          {avatarKey === "agadmator" && (
            <g>
              <path d="M19.5 25c0-7.5 5.5-13 12.5-13s12.5 5.5 12.5 13c-4-3.5-8-4-12.5-4s-8.5.5-12.5 4z" fill="var(--illust-3f2c20)" />
              <path d="M22 33c2 5.5 6 8 10 8s8-2.5 10-8c-2 2-6 3-10 3s-8-1-10-3z" fill="var(--illust-3f2c20)" />
            </g>
          )}
          {(avatarKey === "andrea" || avatarKey === "alexandra" || avatarKey === "anna" || avatarKey === "irene") && (
            <path
              d="M19.5 25c1-7 6-11.5 12.5-11.5s11.5 4.5 12.5 11.5c-4-3.5-8.5-4.5-12.5-2.5-4-2-8.5-1-12.5 2.5z"
              fill={
                avatarKey === "anna"
                  ? "var(--illust-eab308)"
                  : avatarKey === "irene"
                  ? "var(--illust-1e1b18)"
                  : "var(--illust-3b2314)"
              }
            />
          )}

          {/* Eyes */}
          <circle cx="27.5" cy="28" r="1.4" fill="var(--illust-161b26)" />
          <circle cx="36.5" cy="28" r="1.4" fill="var(--illust-161b26)" />

          {/* Smile */}
          <path
            d={
              avatarKey === "magnus"
                ? "M28 34.5c2 1 6 1 8 0"
                : "M27.5 34c1.8 2.2 7.2 2.2 9 0"
            }
            fill="none"
            stroke="var(--illust-9a3412)"
            strokeWidth="1.6"
            strokeLinecap="round"
          />

          {/* Signature Accessories */}
          {avatarKey === "gotham" && (
            <g>
              {/* Glasses */}
              <rect x="22.5" y="25" width="7.5" height="5.5" rx="1.6" fill="none" stroke="var(--illust-161b26)" strokeWidth="1.6" />
              <rect x="34" y="25" width="7.5" height="5.5" rx="1.6" fill="none" stroke="var(--illust-161b26)" strokeWidth="1.6" />
              <line x1="30" y1="27.5" x2="34" y2="27.5" stroke="var(--illust-161b26)" strokeWidth="1.5" />
              {/* Mini Rook Badge */}
              <rect x="46" y="45" width="12" height="12" rx="3" fill="var(--illust-c04954)" />
              <path d="M49 54v-5h1.5v1.5h1v-1.5h1v1.5h1V49H55v5z" fill="var(--illust-ffffff)" />
            </g>
          )}

          {avatarKey === "magnus" && (
            /* World Champion Gold Crown */
            <path
              d="M23 13l3-5 6 3.5L38 8l3 5v2.5H23z"
              fill="var(--illust-f59e0b)"
              stroke="var(--illust-b45309)"
              strokeWidth="1"
            />
          )}

          {(avatarKey === "hikaru" || avatarKey === "andrea" || avatarKey === "alexandra") && (
            /* Streamer Headphones */
            <g>
              <path
                d="M18 27c0-9 6-14 14-14s14 5 14 14"
                fill="none"
                stroke="var(--illust-0f172a)"
                strokeWidth="2.4"
              />
              <rect x="16" y="24" width="4" height="8" rx="2" fill={accentColor} />
              <rect x="44" y="24" width="4" height="8" rx="2" fill={accentColor} />
            </g>
          )}

          {avatarKey === "hikaru" && (
            /* Speed Chess Lightning Bolt */
            <path d="M51 43l-4 7h3l-2 6 6-8h-3z" fill="var(--illust-fbbf24)" stroke="var(--illust-b45309)" strokeWidth="0.8" />
          )}

          {avatarKey === "irene" && (
            /* Merah Putih Badge */
            <g>
              <circle cx="51" cy="50" r="6" fill="var(--illust-ffffff)" stroke="var(--illust-e4dfd8)" strokeWidth="1" />
              <path d="M45.2 50a5.8 5.8 0 0 1 11.6 0z" fill="var(--illust-dc2626)" />
            </g>
          )}
        </g>
      )}
    </svg>
  );
}
