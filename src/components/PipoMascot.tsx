"use client";

import type { PipoMood } from "@/types/ssci";

interface PipoMascotProps {
  mood?: PipoMood;
  size?: number;
  className?: string;
}

export function PipoMascot({
  mood = "happy",
  size = 76,
  className = "",
}: PipoMascotProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 220 240"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Coach Pipo SSCI"
    >
      {/* Subtle ground shadow */}
      <ellipse cx="110" cy="224" rx="64" ry="10" fill="var(--illust-dc6b74)" fillOpacity="0.18" />

      {/* Pawn Base */}
      <path
        d="M48 212C48 197 65 186 110 186C155 186 172 197 172 212C172 218 166 222 158 222H62C54 222 48 218 48 212Z"
        fill="var(--illust-ffd966)"
        stroke="var(--illust-0f172a)"
        strokeWidth="8"
        strokeLinejoin="round"
      />

      {/* Pawn Body */}
      <path
        d="M72 190C76 164 82 146 88 134H132C138 146 144 164 148 190H72Z"
        fill="var(--illust-ffd966)"
        stroke="var(--illust-0f172a)"
        strokeWidth="8"
        strokeLinejoin="round"
      />

      {/* Coral-Rose SSCI Scarf */}
      <path
        d="M76 136C92 146 128 146 144 136C149 144 146 154 138 158C121 165 99 165 82 158C74 154 71 144 76 136Z"
        fill="var(--illust-dc6b74)"
        stroke="var(--illust-0f172a)"
        strokeWidth="7.5"
        strokeLinejoin="round"
      />
      <path
        d="M128 152L152 174L136 184L118 159Z"
        fill="var(--illust-dc6b74)"
        stroke="var(--illust-0f172a)"
        strokeWidth="7.5"
        strokeLinejoin="round"
      />

      {/* Head */}
      <circle
        cx="110"
        cy="86"
        r="50"
        fill="var(--illust-ffd966)"
        stroke="var(--illust-0f172a)"
        strokeWidth="8"
      />

      {/* Coral-Rose SSCI Headband */}
      <path
        d="M64 68C77 52 143 52 156 68C154 76 151 80 148 82C133 72 87 72 72 82C69 80 66 76 64 68Z"
        fill="var(--illust-dc6b74)"
        stroke="var(--illust-0f172a)"
        strokeWidth="6.5"
        strokeLinejoin="round"
      />
      <text
        x="110"
        y="71"
        textAnchor="middle"
        fill="var(--illust-ffffff)"
        fontSize="16"
        fontWeight="900"
        fontFamily="Figtree, system-ui, sans-serif"
        letterSpacing="1"
      >
        SSCI
      </text>

      {/* Eyes */}
      {mood === "celebrate" ? (
        <>
          <path
            d="M84 96C88 88 96 88 100 96"
            stroke="var(--illust-0f172a)"
            strokeWidth="6.5"
            strokeLinecap="round"
          />
          <path
            d="M120 96C124 88 132 88 136 96"
            stroke="var(--illust-0f172a)"
            strokeWidth="6.5"
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <circle cx="92" cy="96" r={mood === "alert" ? 8.5 : 7} fill="var(--illust-0f172a)" />
          <circle cx="128" cy="96" r={mood === "alert" ? 8.5 : 7} fill="var(--illust-0f172a)" />
          <circle cx="94" cy="93" r="2.5" fill="var(--illust-ffffff)" />
          <circle cx="130" cy="93" r="2.5" fill="var(--illust-ffffff)" />
        </>
      )}

      {/* Rosy cheeks */}
      <ellipse cx="77" cy="108" rx="7" ry="4.5" fill="var(--illust-dc6b74)" fillOpacity="0.35" />
      <ellipse cx="143" cy="108" rx="7" ry="4.5" fill="var(--illust-dc6b74)" fillOpacity="0.35" />

      {/* Mouth by mood */}
      {mood === "happy" && (
        <path
          d="M95 112C102 122 118 122 125 112"
          stroke="var(--illust-0f172a)"
          strokeWidth="6"
          strokeLinecap="round"
        />
      )}
      {mood === "celebrate" && (
        <path
          d="M92 108C98 126 122 126 128 108Z"
          fill="var(--illust-dc6b74)"
          stroke="var(--illust-0f172a)"
          strokeWidth="5.5"
          strokeLinejoin="round"
        />
      )}
      {mood === "alert" && (
        <ellipse
          cx="110"
          cy="116"
          rx="8"
          ry="10"
          fill="var(--illust-dc6b74)"
          stroke="var(--illust-0f172a)"
          strokeWidth="5.5"
        />
      )}
      {mood === "thinking" && (
        <path
          d="M100 116C106 112 114 114 120 112"
          stroke="var(--illust-0f172a)"
          strokeWidth="5.5"
          strokeLinecap="round"
        />
      )}

      {/* Expressive Arm / Prop */}
      {mood === "celebrate" && (
        <g>
          <path
            d="M150 158C174 148 184 128 182 108"
            stroke="var(--illust-0f172a)"
            strokeWidth="8"
            strokeLinecap="round"
          />
          <circle
            cx="182"
            cy="102"
            r="12"
            fill="var(--illust-ffd966)"
            stroke="var(--illust-0f172a)"
            strokeWidth="6.5"
          />
          <path
            d="M180 62L185 73L197 75L188 83L190 95L180 89L170 95L172 83L163 75L175 73Z"
            fill="var(--illust-dc6b74)"
            stroke="var(--illust-0f172a)"
            strokeWidth="4"
            strokeLinejoin="round"
          />
        </g>
      )}
      {mood === "thinking" && (
        <g>
          <circle cx="176" cy="52" r="14" fill="var(--illust-fff1f2)" stroke="var(--illust-dc6b74)" strokeWidth="4.5" />
          <text
            x="176"
            y="58"
            textAnchor="middle"
            fill="var(--illust-dc6b74)"
            fontSize="18"
            fontWeight="900"
          >
            ?
          </text>
        </g>
      )}
      {mood === "alert" && (
        <g>
          <circle cx="178" cy="52" r="14" fill="var(--illust-dc6b74)" stroke="var(--illust-0f172a)" strokeWidth="4.5" />
          <text
            x="178"
            y="58"
            textAnchor="middle"
            fill="var(--illust-ffffff)"
            fontSize="19"
            fontWeight="900"
          >
            !
          </text>
        </g>
      )}
    </svg>
  );
}
